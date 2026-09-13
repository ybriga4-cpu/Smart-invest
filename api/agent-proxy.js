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
// TODO (à faire avant mise en prod) : ce endpoint ne vérifie pas encore que
// l'appelant a bien un abonnement "premium" — lib/auth.js et lib/guard.js
// sont actuellement des fichiers vides côté front, donc rien n'empêche
// aujourd'hui un visiteur non abonné d'appeler direct /api/agent-proxy et de
// consommer votre crédit Anthropic. Tant que l'auth Supabase n'est pas
// branchée, ajoutez au minimum une vérification de cookie de session ici
// (voir bloc "TODO AUTH" plus bas) ou un rate-limit par IP.
// ─────────────────────────────────────────────────────────────────────────────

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

  // ── TODO AUTH ──────────────────────────────────────────────────────────────
  // const session = verifySessionCookie(req.cookies)
  // if (!session || session.plan !== 'premium') {
  //   return res.status(403).json({ error: 'Fonctionnalité réservée aux abonnés premium.' })
  // }
  // ─────────────────────────────────────────────────────────────────────────

  const { system, messages, max_tokens } = req.body || {}

  if (!messages || !Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: 'messages requis (tableau non vide)' })
  }

  if (!process.env.ANTHROPIC_API_KEY) {
    console.error('ANTHROPIC_API_KEY manquante dans les variables d\'environnement Vercel')
    return res.status(500).json({ error: 'Configuration serveur incomplète' })
  }

  try {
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
        system: system || '',
        messages,
      }),
    })

    const data = await anthropicRes.json()

    if (!anthropicRes.ok) {
      console.error('Erreur Anthropic:', data)
      return res.status(anthropicRes.status).json({ error: data.error?.message || 'Erreur API modèle' })
    }

    return res.status(200).json(data)
  } catch (err) {
    console.error('Erreur agent-proxy:', err)
    return res.status(500).json({ error: 'Erreur serveur lors de la génération' })
  }
}
