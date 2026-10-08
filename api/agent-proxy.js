// api/agent-proxy.js
// ─────────────────────────────────────────────────────────────────────────────
// Proxy serveur Vercel — remplace /.netlify/functions/claude-proxy (mort depuis
// la migration vers Vercel) ET supprime le champ "collez votre clé API" côté
// client dans agent_ia_conseil.html.
//
// AVANT : le navigateur de chaque visiteur stockait une clé Anthropic perso
// dans localStorage et l'envoyait en clair au serveur (faille + modèle
// économique cassé : chaque client devait payer sa propre clé Anthropic).
//
// APRÈS : la clé vit uniquement ici, côté serveur, dans les variables
// d'environnement Vercel. Le front n'envoie plus jamais de clé.
//
// À CONFIGURER SUR VERCEL (Project Settings → Environment Variables) :
//   ANTHROPIC_API_KEY = sk-ant-...
//
// AUTH (2026-10-01) : vérification réelle ajoutée — l'ancien TODO ci-dessous
// est résolu. Seul agent_ia_conseil.html (plan premium, data-plan="premium"
// sur son script guard.js) appelle cette route ; on exige donc ici le même
// plan côté serveur, via api/_lib/requireAuth.js, pour que le guard côté
// page ne soit plus contournable par un appel direct à /api/agent-proxy.
// ─────────────────────────────────────────────────────────────────────────────

const { requireAuth } = require('./_lib/requireAuth')
const { frameSystem, validateMessages } = require('./_lib/inputGuard')
const {
  resolveConversation,
  saveMessage,
  recallMemories,
  buildMemoryBlock,
  captureMemoryIfRequested,
  embedText,
} = require('./_lib/memory')

const MODEL = 'claude-sonnet-4-6' // même modèle que trans-txp/Import-IA, pour cohérence
const MAX_TOKENS_CEILING = 1500   // garde-fou coût, quel que soit ce que demande le front

// Rate limit mémoire très simple (par instance serverless — ne survit pas aux
// redéploiements ni au multi-instance, mais évite l'abus le plus grossier en
// attendant un vrai rate-limit Supabase/Upstash).
const hits = new Map()
function isRateLimited(ip) {
  const now = Date.now()
  const windowMs = 60_000
  const max = 12
  const entry = hits.get(ip) || { count: 0, reset: now + windowMs }
  if (now > entry.reset) {
    entry.count = 0
    entry.reset = now + windowMs
  }
  entry.count += 1
  hits.set(ip, entry)
  return entry.count > max
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Méthode non autorisée' })
  }

  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown'
  if (isRateLimited(ip)) {
    return res.status(429).json({ error: 'Trop de requêtes, réessayez dans une minute.' })
  }

  const auth = await requireAuth(req, res, { minPlan: 'premium' })
  if (!auth) return // requireAuth a déjà envoyé la réponse 401/403

  const { system, messages: rawMessages, max_tokens, conversationId, module: moduleTag } = req.body || {}

  // Historique validé et plafonné (rôles, taille) — voir _lib/inputGuard.js.
  const checked = validateMessages(rawMessages)
  if (!checked.ok) return res.status(400).json({ error: checked.error })
  const messages = checked.messages

  if (!process.env.ANTHROPIC_API_KEY) {
    console.error('ANTHROPIC_API_KEY manquante dans les variables d\'environnement Vercel')
    return res.status(500).json({ error: 'Configuration serveur incomplète' })
  }

  // Dernier message utilisateur du tableau — c'est lui qui porte le contenu
  // propre à cet utilisateur (veille réglementaire : un texte fixe, peu
  // utile à mémoriser ; business plan : la description du projet, elle,
  // vaut la peine d'être rappelée plus tard).
  const lastUserMessage = [...messages].reverse().find((m) => m.role === 'user')
  const userText = lastUserMessage && typeof lastUserMessage.content === 'string' ? lastUserMessage.content.trim() : ''

  try {
    // Mémoire active — rappel + persistance, non-bloquant (même logique que
    // api/assistant.js). Sans embedding exploitable, on saute silencieusement.
    let memoryBlock = ''
    let conversationIdResolved = null
    let userEmbedding = null
    if (userText && process.env.OPENAI_API_KEY) {
      try {
        userEmbedding = await embedText(userText)
        const memories = await recallMemories(auth.user.id, userEmbedding, moduleTag)
        memoryBlock = buildMemoryBlock(memories)
      } catch (memErr) {
        console.error('Rappel mémoire échoué (non bloquant):', memErr.message)
      }
      try {
        conversationIdResolved = await resolveConversation(auth.user.id, conversationId, moduleTag, userText)
        await saveMessage(conversationIdResolved, 'user', userText, { queryEmbedding: userEmbedding })
      } catch (convErr) {
        console.error('Persistance conversation échouée (non bloquante):', convErr.message)
      }
    }

    const fullSystem = `${frameSystem(system)}${memoryBlock}`
    const anthropicStart = Date.now()
    const anthropicRes = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: Math.min(Number(max_tokens) || 1000, MAX_TOKENS_CEILING),
        system: fullSystem,
        messages,
      }),
    })

    const data = await anthropicRes.json()

    if (!anthropicRes.ok) {
      console.error('Erreur Anthropic:', data)
      return res.status(anthropicRes.status).json({ error: data.error?.message || 'Erreur API modèle' })
    }

    if (conversationIdResolved) {
      const answerText = data.content?.find((b) => b.type === 'text')?.text || ''
      try {
        await saveMessage(conversationIdResolved, 'assistant', answerText, {
          modeleReponse: MODEL,
          latenceMs: Date.now() - anthropicStart,
        })
      } catch (saveErr) {
        console.error('Sauvegarde réponse échouée (non bloquante):', saveErr.message)
      }
    }
    if (userText) {
      try {
        await captureMemoryIfRequested(auth.user.id, userText, moduleTag)
      } catch (captureErr) {
        console.error('Capture mémoire échouée (non bloquante):', captureErr.message)
      }
    }

    return res.status(200).json({ ...data, conversationId: conversationIdResolved })
  } catch (err) {
    console.error('Erreur agent-proxy:', err)
    return res.status(500).json({ error: 'Erreur serveur lors de la génération' })
  }
}
