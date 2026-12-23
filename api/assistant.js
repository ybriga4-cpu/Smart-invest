// api/assistant.js
// ─────────────────────────────────────────────────────────────────────────────
// Route : POST /api/assistant
//
// C'est le pendant, pour Smart-Invest·agency, de pages/api/chat-homepage.ts sur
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
//        - le system prompt (docs/investmaroc_system_prompt.md)
//          si aucun `system` n'est fourni dans la requête, sinon celui fourni
//          par l'appelant (permet à agent_ia_conseil.html de garder ses
//          personas AGENT_SYSTEM / VEILLE_SYSTEM / BIZPLAN_SYSTEM tout en
//          bénéficiant du même enrichissement documentaire)
//        - le contexte documentaire injecté à la suite
//   5. Renvoi de { answer, action, conversationId, restant, niveau }
//
// ── MODE CHAT (octobre 2026) ───────────────────────────────────────────────
// Pour les widgets de conversation (landing.html, assistant-ia.js), la réponse est ciblée sur 200 mots et se termine par
// UNE action : lien vers une page du site OU invitation à contacter l'équipe
// (voir api/_lib/chatRules.js, sitePages.js, responseLength.js). Réponse :
// { answer, action: { type, label, url }, conversationId, restant, niveau }.
//
// Le mode chat est actif quand l'appelant n'envoie pas de `system` (widgets)
// ou envoie explicitement `format: 'chat'`. Les analyses longues qui
// fournissent leur propre `system` (code_des_impots.html,
// agent_ia_conseil.html) gardent leur comportement inchangé.
//
// ── VARIABLES D'ENVIRONNEMENT REQUISES (Vercel → Environment Variables) ────
//   ANTHROPIC_API_KEY, OPENAI_API_KEY, DATABASE_URL   (identiques aux autres
//   fonctions déjà livrées — une seule config à faire)
//   LEREF_URL, LEREF_SECRET_KEY   (base de connaissance partagée LeRef — voir
//   api/_lib/leref.js ; si absentes, l'assistant fonctionne sans LeRef)
// ─────────────────────────────────────────────────────────────────────────────

const { Pool } = require('pg')
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const quota = require('./_lib/assistantQuota')
const { extractMemoryFromMessage, generateMemoryKey } = require('./_lib/memoryTriggers')
const { RESPOND_TOOL_NAME, buildRespondTool, buildChatRules } = require('./_lib/chatRules')
const { limitsForPlan, enforceLength } = require('./_lib/responseLength')
const { pagesForPlan, findPage, contactAction, linkAction } = require('./_lib/sitePages')
const { searchLeRef } = require('./_lib/leref')
const { SOURCES_ECARTEES } = require('./_lib/sourcesEcartees')
const { PROVINCES } = require('../lib/charte')
const { blocCalcul } = require('./_lib/calculPrimes')

// ~200 mots FR ≈ 300 tokens ; marge pour le JSON de l'outil et le plafond
// de 300 mots, afin de ne jamais couper la sortie structurée.
const CHAT_MAX_TOKENS = 900

const MEMORY_MATCH_THRESHOLD = 0.75
const MEMORY_MATCH_COUNT = 3

const MODEL = 'claude-sonnet-4-6'
const MAX_TOKENS_CEILING = 1800
const MATCH_COUNT = 6
// Base partagée LeRef (principale) + chunks_juridiques (renfort) : chaque
// base fournit ses meilleurs extraits, puis on garde les MAX_CONTEXT_CHUNKS
// meilleurs au total (même modèle d'embedding → scores comparables).
// (novembre 2026) 8 → 12 extraits : une question qui couvre plusieurs impôts
// ou dispositifs a besoin d'un extrait par point traité. LeRef est interrogé
// avec une marge (14) pour compenser le filtrage des textes douaniers.
const LEREF_MATCH_COUNT = 14
const MAX_CONTEXT_CHUNKS = 12

// LeRef couvre aussi la douane (circulaires ADII…). Pour Smart-Invest, ces
// textes ne sont retenus que si la question touche au commerce extérieur ;
// sinon ils polluent les réponses fiscales (ex. « délai de dépôt de la
// déclaration » → arrêté sur les déclarations en douane).
const CUSTOMS_QUESTION = /douan|dédouan|import|export|\bADII\b|marchandise|transit|admission temporaire|zone franche|\bZAI\b|tarif douanier|droit d'importation|origine des/i
const CUSTOMS_SOURCE = /\bADII\b|douan|dédouan|bureau de douane/i

// Sources affichées sous la réponse : au plus MAX_SOURCES documents, dont le
// meilleur extrait atteint au moins 90 % du score du meilleur extrait.
const SOURCE_RELATIVE_MIN = 0.9
const MAX_SOURCES = 4

// Question citant plusieurs impôts (ex. « délais IS, IR et TVA ») : chaque
// impôt garde au moins PER_IMPOT_SLOTS extraits issus de sa partie du CGI.
const PER_IMPOT_SLOTS = 3

// Ancrage documentaire : ajouté à TOUS les appels (mode chat et analyses
// longues avec `system` personnalisé), après le contexte documentaire.
const GROUNDING_INSTRUCTION = `

RÈGLE D'ANCRAGE DOCUMENTAIRE — IMPÉRATIVE, PRIORITAIRE SUR TOUTE AUTRE CONSIGNE :
- Les délais, dates limites, taux, montants, seuils et numéros d'article que tu donnes doivent figurer dans les extraits du CONTEXTE DOCUMENTAIRE ci-dessus.
- Cite le numéro d'article exactement tel qu'il apparaît dans l'en-tête ou le texte de l'extrait d'où provient l'information (ex. « Article 20 » → [Art. 20 CGI]). N'attribue jamais une règle à un autre article.
- Si un point de la question n'est pas couvert par les extraits, ne le complète pas de mémoire : dis qu'il n'est pas précisé dans les textes consultés. Une réponse partielle exacte vaut mieux qu'une réponse complète inexacte.
- Tes connaissances générales peuvent être périmées : en cas de différence, les extraits prévalent.
- EXCEPTION : si tes consignes contiennent des « REPÈRES VÉRIFIÉS », ils prévalent sur tout extrait qui les contredit. Un tel extrait est périmé : ne le cite pas et ne présente pas ses chiffres. Seul un texte officiel d'une édition postérieure à 2026 peut l'emporter sur un repère.
- Quand une règle comporte plusieurs cas (selon le régime, le type de revenu, le mode de dépôt…), indique les cas présents dans l'extrait plutôt qu'un seul.
- VERSIONS : un extrait marqué [VERSION HISTORIQUE] ou [TEXTE ABROGÉ] ne décrit PAS le droit en vigueur. Ne l'utilise que si la question porte sur une période passée ou une ancienne version, et dis alors explicitement de quelle version ou édition il s'agit. Sans cette mention, l'extrait est présumé en vigueur.
- FIABILITÉ : préfère toujours un texte officiel (loi, décret, code, circulaire, guide administratif) à un extrait marqué [SOURCE NON OFFICIELLE]. Si une information ne figure que dans une source non officielle, signale-le (« selon une source non officielle, à confirmer »).`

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
    cachedDefaultSystem = fs.readFileSync(filePath, 'utf-8') +
      // Mêmes listes que le test d'éligibilité (lib/charte.js) : une seule source à mettre à jour.
      `\n\n## PRIME TERRITORIALE — LISTES (REPÈRES VÉRIFIÉS)\n\nCatégorie A, 10 % : ${PROVINCES.A.join(', ')}.\nCatégorie B, 15 % : ${PROVINCES.B.join(', ')}.\nSans prime territoriale : ${PROVINCES.aucune.join(', ')}.\n`
  } catch (err) {
    console.error('Impossible de lire docs/investmaroc_system_prompt.md, repli sur un prompt minimal:', err.message)
    cachedDefaultSystem = 'Tu es l’assistant de Smart-Invest·agency, spécialisé en investissement et fiscalité au Maroc. Réponds en français, uniquement à partir des extraits fournis.'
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
      CASE WHEN s.statut = 'synthese_non_officielle' THEN false ELSE true END AS officiel,
      1 - (c.embedding <=> $1::vector) AS vec_score,
      COALESCE(ts_rank(c.fts, plainto_tsquery('french', $2)), 0) AS fts_score
    FROM chunks_juridiques c
    JOIN sources_juridiques s ON s.id = c.source_id
    WHERE s.titre <> ALL($4::text[]) AND s.statut IS DISTINCT FROM 'a_valider'
    ORDER BY
      (0.65 * (1 - (c.embedding <=> $1::vector))
       + 0.35 * COALESCE(ts_rank(c.fts, plainto_tsquery('french', $2)), 0)) DESC
    LIMIT $3
  `
  const { rows } = await getPool().query(sql, [vectorLiteral, queryText, MATCH_COUNT, SOURCES_ECARTEES])
  // Score sur la même échelle que LeRef : 0.7 × similarité + 0.3 × texte
  // (pertinence plein texte normalisée sur les résultats).
  const maxFts = Math.max(0, ...rows.map((r) => Number(r.fts_score) || 0))
  return rows.map((r) => ({
    ...r,
    score: 0.7 * (Number(r.vec_score) || 0) + 0.3 * (maxFts > 0 ? (Number(r.fts_score) || 0) / maxFts : 0),
    origine: 'smart-invest',
  }))
}

// Recherche dans les deux bases en parallèle. Aucune des deux n'est
// bloquante : si l'une échoue, l'assistant répond avec l'autre.
async function searchAllSources(embedding, queryText) {
  const [localAll, lerefAll] = await Promise.all([
    searchChunks(embedding, queryText).catch((err) => {
      console.error('Recherche chunks_juridiques échouée (non bloquante):', err.message)
      return []
    }),
    searchLeRef(embedding, queryText, { count: LEREF_MATCH_COUNT }),
  ])

  const keepCustoms = CUSTOMS_QUESTION.test(queryText)
  const notCustoms = (c) => keepCustoms || !CUSTOMS_SOURCE.test(String(c.source_titre || ''))
  const leref = lerefAll.filter(notCustoms)
  const local = localAll.filter(notCustoms)

  const byScore = (a, b) => Number(b.score || 0) - Number(a.score || 0)
  const seen = new Set()
  const take = (c) => {
    const key = String(c.contenu || '').replace(/\s+/g, ' ').trim().slice(0, 200).toLowerCase()
    if (!key || seen.has(key)) return false
    seen.add(key)
    return true
  }

  // 1) Places garanties pour chaque impôt cité (recherche par partie du CGI).
  const merged = []
  const impots = [...new Set(leref.filter((c) => c.impot).map((c) => c.impot))]
  for (const imp of impots) {
    leref.filter((c) => c.impot === imp).sort(byScore).slice(0, PER_IMPOT_SLOTS)
      .forEach((c) => { if (take(c)) merged.push(c) })
  }
  // 2) Complément par score combiné (sens + mots-clés, même échelle dans
  //    les deux bases), dédoublonné, jusqu'à MAX_CONTEXT_CHUNKS.
  for (const c of [...leref, ...local].sort(byScore)) {
    if (merged.length >= MAX_CONTEXT_CHUNKS) break
    if (take(c)) merged.push(c)
  }
  merged.sort(byScore)

  console.log('[assistant] rag leref=%d/%d local=%d/%d retenus=%d (dont leref=%d) impots=%s douane=%s',
    leref.length, lerefAll.length, local.length, localAll.length, merged.length,
    merged.filter((c) => c.origine === 'leref').length, impots.join('+') || '-', keepCustoms ? 'oui' : 'filtree')
  // Détail des extraits envoyés au modèle (titre court, article, score) :
  // permet de vérifier dans les logs Vercel d'où vient chaque information.
  console.log('[assistant] extraits: %s', merged.map((c) =>
    `${String(c.source_titre || '').slice(0, 28)}${c.chapitre ? ' / ' + String(c.chapitre).slice(0, 20) : ''} (${Number(c.score || 0).toFixed(2)})`
  ).join(' | '))
  return merged
}

function buildContext(chunks) {
  if (!chunks.length) {
    return 'Aucun document pertinent trouvé dans la base de connaissances pour cette question.'
  }
  return chunks
    .map((c, i) => {
      const loc = [c.chapitre, c.sous_rubrique].filter(Boolean).join(' — ')
      // Mentions de statut (LeRef) : version historique, texte abrogé,
      // source non officielle — voir la RÈGLE D'ANCRAGE.
      const flags = []
      if (c.statut === 'historique') flags.push(`VERSION HISTORIQUE${c.edition ? ' — édition ' + c.edition : ''}`)
      if (c.statut === 'abroge') flags.push('TEXTE ABROGÉ')
      if (c.officiel === false) flags.push('SOURCE NON OFFICIELLE — à confirmer')
      const tag = flags.length ? `[${flags.join(' · ')}] ` : ''
      return `[Extrait ${i + 1} — ${tag}${c.source_titre}${loc ? ' — ' + loc : ''}]\n${c.contenu}`
    })
    .join('\n\n---\n\n')
}

function extractSources(chunks) {
  const seen = new Set()
  const sources = []
  // Seuil relatif : un document n'est affiché que si son meilleur extrait
  // atteint au moins SOURCE_RELATIVE_MIN × le score du meilleur extrait ;
  // au plus MAX_SOURCES documents.
  const scoreOf = (c) => Number(c.score ?? c.vec_score) || 0
  const top = Math.max(0, ...chunks.map(scoreOf))
  const min = top * SOURCE_RELATIVE_MIN
  for (const c of [...chunks].sort((a, b) => scoreOf(b) - scoreOf(a))) {
    if (sources.length >= MAX_SOURCES) break
    if (top > 0 && scoreOf(c) < min) continue
    const key = c.source_titre
    if (seen.has(key)) continue
    seen.add(key)
    sources.push({ titre: c.source_titre, type: c.type_document, url: c.url_source || null })
  }
  return sources
}

// ── Mémoire active par utilisateur ──────────────────────────────────────
// Toute cette section est non-bloquante : une erreur ici est journalisée
// mais ne doit jamais empêcher le chat de répondre (même logique que
// l'intégration livrée sur Import-IA pages/api/chat-homepage.ts).

// NB : conversations/messages existaient déjà en base avant cette
// intégration (schéma vérifié le 2026-10-01, non géré par ce dépôt — voir
// supabase/migrations/0001_user_memory_system.sql) : conversations a
// user_id/session_id/titre/langue, messages a conversation_id/role/contenu/
// sources_utilisees/query_embedding/modele_reponse/latence_ms, SANS user_id
// propre (l'appartenance passe par conversation_id → conversations.user_id,
// déjà la logique des policies RLS "acces_ses_conversations"/"acces_ses_messages").

async function resolveConversation(userId, conversationId, moduleTag, firstMessage) {
  const pool = getPool()
  if (conversationId) {
    const { rows } = await pool.query(
      `select id from public.conversations where id = $1 and user_id = $2`,
      [conversationId, userId]
    )
    if (rows[0]) return rows[0].id
  }
  const titre = (firstMessage || '').trim().slice(0, 80) || null
  // L'identifiant vient de l'appel : les questions suivantes retrouvent la même conversation.
  const { rows } = await pool.query(
    `insert into public.conversations (id, user_id, titre, langue, module) values ($1, $2, $3, 'fr', $4)
     on conflict (id) do nothing returning id`,
    [conversationId, userId, titre, moduleTag || null]
  )
  return rows[0] ? rows[0].id : null
}

async function saveMessage(conversationId, role, contenu, extra = {}) {
  const { sourcesUtilisees = null, queryEmbedding = null, modeleReponse = null, latenceMs = null } = extra
  const pool = getPool()
  const queryEmbeddingLiteral = queryEmbedding ? `[${queryEmbedding.join(',')}]` : null
  await pool.query(
    `insert into public.messages
       (conversation_id, role, contenu, sources_utilisees, query_embedding, modele_reponse, latence_ms)
     values ($1, $2, $3, $4::jsonb, $5::vector, $6, $7)`,
    [
      conversationId,
      role,
      contenu,
      JSON.stringify(sourcesUtilisees || []), // colonne obligatoire : une valeur vide faisait échouer l'enregistrement des questions
      queryEmbeddingLiteral,
      modeleReponse,
      latenceMs,
    ]
  )
  await pool.query(
    `update public.conversations set updated_at = now() where id = $1`,
    [conversationId]
  )
}

async function recallMemories(userId, embedding, moduleTag) {
  const vectorLiteral = `[${embedding.join(',')}]`
  const pool = getPool()
  const { rows } = await pool.query(
    `select content, module from public.match_user_memories($1, $2::vector, $3, $4, $5)`,
    [userId, vectorLiteral, MEMORY_MATCH_THRESHOLD, MEMORY_MATCH_COUNT, moduleTag || null]
  )
  return rows
}

function buildMemoryBlock(memories) {
  if (!memories.length) return ''
  const lines = memories.map((m) => `- ${m.content}`).join('\n')
  return `\n\n[CONTEXTE CLIENT — informations que cet utilisateur a explicitement demandé de retenir lors d'échanges précédents, à utiliser si pertinent pour cette question, sans jamais les réciter telles quelles]\n${lines}`
}

async function captureMemoryIfRequested(userId, userMessage, moduleTag) {
  const content = extractMemoryFromMessage(userMessage)
  if (!content) return
  const embedding = await embedQuery(content)
  const vectorLiteral = `[${embedding.join(',')}]`
  const key = generateMemoryKey(content)
  const pool = getPool()
  await pool.query(
    `insert into public.user_memories (user_id, module, key, contenu, embedding)
     values ($1, $2, $3, $4, $5::vector)
     on conflict (user_id, key) do update set contenu = excluded.contenu, embedding = excluded.embedding`,
    [userId, moduleTag || null, key, content, vectorLiteral]
  )
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Méthode non autorisée' })
  }

  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown'
  if (isRateLimited(ip)) {
    return res.status(429).json({ error: 'Trop de requêtes, réessayez dans une minute.' })
  }

  const { system, module: moduleTag, format, email, consentement } = req.body || {}
  const message = typeof (req.body || {}).message === 'string' ? req.body.message.trim() : ''
  const hasCustomSystem = Boolean(system && String(system).trim())
  const chatMode = !hasCustomSystem || format === 'chat'
  if (!message) return res.status(400).json({ error: 'message requis' })
  res.setHeader('Cache-Control', 'no-store')
  if (!process.env.ANTHROPIC_API_KEY || !process.env.OPENAI_API_KEY) {
    console.error('Clé(s) API manquante(s) dans les variables d\'environnement Vercel')
    return res.status(500).json({ error: 'Configuration serveur incomplète' })
  }

  // ACCÈS (décembre 2026) : ouvert sans compte, avec une limite par personne et un plafond
  // par jour — voir api/_lib/assistantQuota.js.
  let pool, qui, reservation, conversationId = quota.UUID.test(String((req.body || {}).conversationId || '')) ? req.body.conversationId : null
  try {
    pool = getPool()
    qui = await quota.identifier(req, res, pool, { ip, email, consentement })
    // Les consignes personnalisées (analyses du code des impôts, rapports) restent réservées aux
    // comptes : sinon n'importe qui pourrait détourner la clé du site.
    if (hasCustomSystem && !qui.user) return res.status(401).json({ error: 'Connexion requise.', code: 'AUTH_REQUIRED' })
    if (message.length > (hasCustomSystem ? 20000 : 1500)) return res.status(400).json({ error: 'Votre question est trop longue. Limitez-la à 1 500 caractères.', code: 'TROP_LONG' })
    reservation = await quota.reserver(pool, qui, {
      question: message.slice(0, 1500),
      conversation: conversationId || (conversationId = crypto.randomUUID()),
      page: String(req.headers.referer || '').replace(/^https?:\/\/[^/]+/, '').split('?')[0].slice(0, 120) || null,
    })
  } catch (err) {
    console.error('[assistant] contrôle des limites impossible:', err.message)
    const absente = err.code === quota.TABLE_ABSENTE
    return res.status(503).json({ error: 'L’assistant est indisponible pour le moment. Écrivez-nous, nous vous répondrons.', code: absente ? 'TABLE_ABSENTE' : 'INDISPONIBLE' })
  }
  if (!reservation.ok) {
    return res.status(429).json({ error: reservation.error, code: reservation.code, inscription: reservation.inscription, action: contactAction() })
  }

  try {
    // Suite d'une conversation : « et pour Fès ? » n'a de sens qu'avec la question précédente.
    const echanges = chatMode ? await quota.historique(pool, qui, conversationId).catch(() => []) : []
    // Une question longue se suffit à elle-même : on ne mélange alors pas les deux sujets.
    const precedente = echanges.length && message.length < 90 ? echanges[echanges.length - 1].question + '\n' : ''

    // 1) Analyse — embedding de la question
    const embedding = await embedQuery(precedente + message)

    // 2) Recherche RAG — LeRef (base partagée) + chunks_juridiques (renfort)
    const chunks = await searchAllSources(embedding, precedente + message)

    // 3) Contexte
    const context = buildContext(chunks)
    const baseSystem = (system && String(system).trim()) || getDefaultSystemPrompt()
    const FORMAT_INSTRUCTION = "\n\nCONSIGNE DE FORMAT IMPÉRATIVE : ta réponse s'affiche dans une page web qui ne rend PAS le Markdown — n'utilise donc JAMAIS de dièses (#), d'astérisques (** ou *), de tableaux avec des barres verticales (|), ni de tirets de séparation (---). Structure ta réponse avec des phrases et des paragraphes normaux, des sauts de ligne, et des tirets simples (-) en début de ligne pour les listes si besoin. Pour présenter des données chiffrées ou des critères, utilise des phrases complètes (\"Critère X : condition Y, taux Z\") plutôt qu'un tableau."

    // 3bis) Mémoire active — rappel des infos que cet utilisateur a demandé
    // de retenir précédemment (non-bloquant : une erreur ici ne doit jamais
    // casser la réponse de l'assistant).
    let memoryBlock = ''
    let conversationIdResolved = null
    if (qui.user) try {
      const memories = await recallMemories(qui.user.id, embedding, moduleTag)
      memoryBlock = buildMemoryBlock(memories)
    } catch (memErr) {
      console.error('Rappel mémoire échoué (non bloquant):', memErr.message)
    }
    if (qui.user) try {
      conversationIdResolved = await resolveConversation(qui.user.id, conversationId, moduleTag, message)
      // query_embedding réutilise l'embedding déjà calculé à l'étape 1 — pas
      // d'appel OpenAI supplémentaire pour ce message utilisateur.
      if (conversationIdResolved) await saveMessage(conversationIdResolved, 'user', message, { queryEmbedding: embedding })
    } catch (convErr) {
      console.error('Persistance conversation échouée (non bloquante):', convErr.message)
    }

    // Mode chat : catalogue des pages accessibles à ce palier + règles prioritaires.
    const allowedPages = chatMode ? pagesForPlan(qui.plan) : []
    const limits = limitsForPlan(qui.plan)
    const chatRules = chatMode ? buildChatRules(limits.target, allowedPages) : ''

    // Le calcul des primes est fait par le programme du test d'éligibilité, jamais par le modèle.
    const calcul = chatMode ? blocCalcul(message, echanges.map((e) => e.question)) : ''

    const fullSystem = `${baseSystem}\n\nCONTEXTE DOCUMENTAIRE (base de connaissances Smart-Invest·agency) :\n${context}${GROUNDING_INSTRUCTION}${memoryBlock}${FORMAT_INSTRUCTION}${chatRules}${calcul}`

    // 4) Réponse
    const anthropicStart = Date.now()
    const anthropicRes = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify(
        chatMode
          ? {
              model: MODEL,
              max_tokens: CHAT_MAX_TOKENS,
              system: fullSystem,
              tools: [buildRespondTool(allowedPages)],
              tool_choice: { type: 'tool', name: RESPOND_TOOL_NAME },
              messages: echanges
                .flatMap((e) => [{ role: 'user', content: e.question }, { role: 'assistant', content: e.reponse }])
                .concat({ role: 'user', content: message }),
            }
          : {
              model: MODEL,
              max_tokens: MAX_TOKENS_CEILING,
              system: fullSystem,
              messages: [{ role: 'user', content: message.trim() }],
            }
      ),
    })

    const data = await anthropicRes.json()
    if (!anthropicRes.ok) {
      console.error('Erreur Anthropic:', data)
      await quota.annuler(pool, reservation.id)
      return res.status(502).json({ error: 'L’assistant n’a pas pu répondre. Réessayez dans un instant.' })
    }

    // Mode chat : sortie structurée de l'outil `repondre` (repli sur un
    // éventuel bloc texte si le modèle n'a pas appelé l'outil).
    const toolOutput = chatMode
      ? data.content?.find((b) => b.type === 'tool_use' && b.name === RESPOND_TOOL_NAME)?.input || {}
      : {}
    const rawAnswer =
      (chatMode && typeof toolOutput.reponse === 'string' && toolOutput.reponse.trim()) ||
      data.content?.find((b) => b.type === 'text')?.text ||
      ''
    // Filet de sécurité : nettoie les résidus de Markdown si le modèle en
    // laisse échapper malgré la consigne de format ci-dessus.
    const cleaned = rawAnswer
      .replace(/^#{1,6}\s*/gm, '')      // ## Titres
      .replace(/\*\*(.+?)\*\*/g, '$1')  // **gras**
      .replace(/(?<!\d)\*(?!\d)/g, '')  // * isolés (listes, italique)
      .replace(/^-{3,}\s*$/gm, '')      // --- séparateurs
      .replace(/\|/g, ' ')              // barres de tableau

    // Mode chat : contrôle serveur — aucun lien/coordonnée écrit par le
    // modèle, longueur (200 mots, phrase en cours complétée, plafond 250/300),
    // puis action (page du catalogue accessible à ce palier, sinon contact).
    let answer = cleaned
    let action = null
    if (chatMode) {
      const sanitized = cleaned
        .replace(/https?:\/\/\S+/g, '')
        .replace(/\bwww\.\S+/g, '')
        .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '')
        .replace(/[ \t]{2,}/g, ' ')
        .replace(/[ \t]+\n/g, '\n')
        .trim()
      const lengthCheck = enforceLength(sanitized, limits)
      answer = lengthCheck.text || 'Réponse indisponible pour le moment.'
      const page = toolOutput.action === 'lien' ? findPage(toolOutput.page_slug, allowedPages) : null
      action = page ? linkAction(page) : contactAction()
      console.log(
        '[assistant] chat action=%s slug=%s mots=%d coupe=%s plan=%s',
        action.type,
        page ? page.slug : '-',
        lengthCheck.words,
        lengthCheck.wasCut,
        qui.plan
      )
    }

    // 5bis) Mémoire active — persistance de la réponse + capture d'une
    // éventuelle demande explicite de mémorisation. Non-bloquant.
    if (conversationIdResolved) {
      try {
        // l'historique conserve l'action sous forme lisible
        const stored = action ? `${answer}\n\n→ ${action.label} : ${action.url}` : answer
        await saveMessage(conversationIdResolved, 'assistant', stored, {
          sourcesUtilisees: extractSources(chunks),
          modeleReponse: MODEL,
          latenceMs: Date.now() - anthropicStart,
        })
      } catch (saveErr) {
        console.error('Sauvegarde réponse échouée (non bloquante):', saveErr.message)
      }
    }
    if (qui.user) try {
      await captureMemoryIfRequested(qui.user.id, message.trim(), moduleTag)
    } catch (captureErr) {
      console.error('Capture mémoire échouée (non bloquante):', captureErr.message)
    }

    await quota.terminer(pool, reservation.id, { reponse: answer, action: action ? action.url : null, usage: data.usage })
      .catch((e) => console.error('[assistant] réponse non enregistrée:', e.message))

    return res.status(200).json({
      answer,
      ...(action ? { action } : {}),
      conversationId,
      restant: reservation.restant,
      niveau: qui.niveau,
    })
  } catch (err) {
    console.error('Erreur /api/assistant:', err)
    await quota.annuler(pool, reservation.id)
    return res.status(500).json({ error: 'Erreur serveur lors de la génération' })
  }
}
