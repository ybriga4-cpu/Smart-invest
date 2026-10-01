// api/assistant.js
// ─────────────────────────────────────────────────────────────────────────────
// Route : POST /api/assistant
//
// C'est le pendant, pour Smart-Invest.ia, de pages/api/chat-homepage.ts sur
// trans-txp : ANALYSE de la question → RECHERCHE RAG → RÉPONSE sourcée.
// api/agent-proxy.js (livré précédemment) ne faisait que relayer la question
// telle quelle à Claude, sans jamais consulter la base documentaire — ce
// n'était qu'un tunnel sécurisé vers le modèle, pas un assistant RAG. Cette
// route-ci fait le travail complet :
//
//   1. Embedding de la question (OpenAI text-embedding-3-small)
//   2. Recherche hybride (vectorielle + lexicale) dans chunks_juridiques
//      (mêmes tables que api/cgi/search.js — voir ce fichier pour le détail
//      du schéma réel audité le 11/09/2026)
//   3. Construction du contexte documentaire à partir des chunks retenus
//   4. Appel à Claude avec :
//        - le system prompt InvestBot (docs/investmaroc_system_prompt.md)
//          si aucun `system` n'est fourni dans la requête, sinon celui fourni
//          par l'appelant (permet à agent_ia_conseil.html de garder ses
//          personas AGENT_SYSTEM / VEILLE_SYSTEM / BIZPLAN_SYSTEM tout en
//          bénéficiant du même enrichissement documentaire)
//        - le contexte documentaire injecté à la suite
//   5. Renvoi de { answer, sources }
//
// ── VARIABLES D'ENVIRONNEMENT REQUISES (Vercel → Environment Variables) ────
//   ANTHROPIC_API_KEY, OPENAI_API_KEY, DATABASE_URL   (identiques aux autres
//   fonctions déjà livrées — une seule config à faire)
// ─────────────────────────────────────────────────────────────────────────────

const { Pool } = require('pg')
const fs = require('fs')
const path = require('path')
const { requireAuth } = require('./_lib/requireAuth')

const MODEL = 'claude-sonnet-4-6'
const MAX_TOKENS_CEILING = 1800
const MATCH_COUNT = 6

let pool
function getPool() {
  if (!pool) {
    if (!process.env.DATABASE_URL) {
      throw new Error('DATABASE_URL manquante dans les variables d\'environnement Vercel')
    }
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: { rejectUnauthorized: false },
      max: 3,
    })
  }
  return pool
}

// Le system prompt par défaut est lu une seule fois puis mis en cache pour la
// durée de vie de l'instance serverless (évite une lecture disque à chaque appel).
let cachedDefaultSystem = null
function getDefaultSystemPrompt() {
  if (cachedDefaultSystem) return cachedDefaultSystem
  try {
    const filePath = path.join(process.cwd(), 'docs', 'investmaroc_system_prompt.md')
    cachedDefaultSystem = fs.readFileSync(filePath, 'utf-8')
  } catch (err) {
    console.error('Impossible de lire docs/investmaroc_system_prompt.md, repli sur un prompt minimal:', err.message)
    cachedDefaultSystem = 'Tu es InvestBot, assistant IA de Smart-Invest.ia spécialisé en investissement et fiscalité au Maroc. Réponds en français de façon précise et sourcée.'
  }
  return cachedDefaultSystem
}

// Rate limit mémoire simple, même logique que api/agent-proxy.js
const hits = new Map()
function isRateLimited(ip) {
  const now = Date.now()
  const windowMs = 60_000
  const max = 12
  const entry = hits.get(ip) || { count: 0, reset: now + windowMs }
  if (now > entry.reset) { entry.count = 0; entry.reset = now + windowMs }
  entry.count += 1
  hits.set(ip, entry)
  return entry.count > max
}

async function embedQuery(text) {
  const res = await fetch('https://api.openai.com/v1/embeddings', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ model: 'text-embedding-3-small', input: text.slice(0, 8000) }),
  })
  const json = await res.json()
  if (!json.data?.[0]?.embedding) {
    throw new Error('Échec embedding OpenAI: ' + JSON.stringify(json.error || json))
  }
  return json.data[0].embedding
}

async function searchChunks(embedding, queryText) {
  const vectorLiteral = `[${embedding.join(',')}]`
  const sql = `
    SELECT
      c.contenu,
      c.chapitre,
      c.sous_rubrique,
      s.titre AS source_titre,
      s.type_document,
      s.url_source,
      1 - (c.embedding <=> $1::vector) AS vec_score
    FROM chunks_juridiques c
    JOIN sources_juridiques s ON s.id = c.source_id
    ORDER BY
      (0.65 * (1 - (c.embedding <=> $1::vector))
       + 0.35 * COALESCE(ts_rank(c.fts, plainto_tsquery('french', $2)), 0)) DESC
    LIMIT $3
  `
  const { rows } = await getPool().query(sql, [vectorLiteral, queryText, MATCH_COUNT])
  return rows
}

function buildContext(chunks) {
  if (!chunks.length) {
    return 'Aucun document pertinent trouvé dans la base de connaissances pour cette question.'
  }
  return chunks
    .map((c, i) => {
      const loc = [c.chapitre, c.sous_rubrique].filter(Boolean).join(' — ')
      return `[Extrait ${i + 1} — ${c.source_titre}${loc ? ' — ' + loc : ''}]\n${c.contenu}`
    })
    .join('\n\n---\n\n')
}

function extractSources(chunks) {
  const seen = new Set()
  const sources = []
  for (const c of chunks) {
    const key = c.source_titre
    if (seen.has(key)) continue
    seen.add(key)
    sources.push({ titre: c.source_titre, type: c.type_document, url: c.url_source || null })
  }
  return sources
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Méthode non autorisée' })
  }

  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown'
  if (isRateLimited(ip)) {
    return res.status(429).json({ error: 'Trop de requêtes, réessayez dans une minute.' })
  }

  // AUTH (2026-10-01) : compte requis (plan gratuit suffit — cette route est
  // appelée depuis des pages publiques comme landing.html ET depuis des
  // pages réservées comme van_et_tri.html/agent_ia_conseil.html ; on exige
  // ici uniquement une session valide, pas un plan précis).
  const auth = await requireAuth(req, res, {})
  if (!auth) return

  const { message, system } = req.body || {}
  if (!message || typeof message !== 'string' || !message.trim()) {
    return res.status(400).json({ error: 'message requis' })
  }
  if (!process.env.ANTHROPIC_API_KEY || !process.env.OPENAI_API_KEY) {
    console.error('Clé(s) API manquante(s) dans les variables d\'environnement Vercel')
    return res.status(500).json({ error: 'Configuration serveur incomplète' })
  }

  try {
    // 1) Analyse — embedding de la question
    const embedding = await embedQuery(message.trim())

    // 2) Recherche RAG
    const chunks = await searchChunks(embedding, message.trim())

    // 3) Contexte
    const context = buildContext(chunks)
    const baseSystem = (system && String(system).trim()) || getDefaultSystemPrompt()
    const FORMAT_INSTRUCTION = "\n\nCONSIGNE DE FORMAT IMPÉRATIVE : ta réponse s'affiche dans une page web qui ne rend PAS le Markdown — n'utilise donc JAMAIS de dièses (#), d'astérisques (** ou *), de tableaux avec des barres verticales (|), ni de tirets de séparation (---). Structure ta réponse avec des phrases et des paragraphes normaux, des sauts de ligne, et des tirets simples (-) en début de ligne pour les listes si besoin. Pour présenter des données chiffrées ou des critères, utilise des phrases complètes (\"Critère X : condition Y, taux Z\") plutôt qu'un tableau."
    const fullSystem = `${baseSystem}\n\nCONTEXTE DOCUMENTAIRE (base de connaissances Smart-Invest.ia) :\n${context}${FORMAT_INSTRUCTION}`

    // 4) Réponse
    const anthropicRes = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: MAX_TOKENS_CEILING,
        system: fullSystem,
        messages: [{ role: 'user', content: message.trim() }],
      }),
    })

    const data = await anthropicRes.json()
    if (!anthropicRes.ok) {
      console.error('Erreur Anthropic:', data)
      return res.status(anthropicRes.status).json({ error: data.error?.message || 'Erreur API modèle' })
    }

    const rawAnswer = data.content?.find((b) => b.type === 'text')?.text || ''
    // Filet de sécurité : nettoie les résidus de Markdown si le modèle en
    // laisse échapper malgré la consigne de format ci-dessus.
    const answer = rawAnswer
      .replace(/^#{1,6}\s*/gm, '')      // ## Titres
      .replace(/\*\*(.+?)\*\*/g, '$1')  // **gras**
      .replace(/(?<!\d)\*(?!\d)/g, '')  // * isolés (listes, italique)
      .replace(/^-{3,}\s*$/gm, '')      // --- séparateurs
      .replace(/\|/g, ' ')              // barres de tableau

    return res.status(200).json({
      answer,
      sources: extractSources(chunks),
    })
  } catch (err) {
    console.error('Erreur /api/assistant:', err)
    return res.status(500).json({ error: 'Erreur serveur lors de la génération' })
  }
}
