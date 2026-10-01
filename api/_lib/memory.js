// api/_lib/memory.js
// ─────────────────────────────────────────────────────────────────────────────
// Mémoire active par utilisateur, factorisée pour être réutilisée par toute
// route qui parle à Claude (actuellement api/assistant.js a sa propre copie
// inline, déjà en production et volontairement non touchée ici pour ne rien
// risquer sur une route qui fonctionne ; api/agent-proxy.js utilise CE
// module). Même schéma que décrit dans supabase/migrations/0001_user_memory_system.sql :
// conversations(user_id, titre, langue, module), messages(conversation_id,
// role, contenu, sources_utilisees, query_embedding, modele_reponse,
// latence_ms), user_memories(user_id, module, key, contenu, embedding).
//
// Toutes les fonctions sont pensées pour échouer silencieusement côté
// appelant (l'appelant les enrobe dans un try/catch et continue) : une panne
// mémoire ne doit jamais empêcher l'assistant de répondre.
// ─────────────────────────────────────────────────────────────────────────────

const { Pool } = require('pg')
const { extractMemoryFromMessage, generateMemoryKey } = require('./memoryTriggers')

const MEMORY_MATCH_COUNT = 3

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

async function embedText(text) {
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
  const { rows } = await pool.query(
    `insert into public.conversations (user_id, titre, langue, module) values ($1, $2, 'fr', $3) returning id`,
    [userId, titre, moduleTag || null]
  )
  return rows[0].id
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
      sourcesUtilisees ? JSON.stringify(sourcesUtilisees) : null,
      queryEmbeddingLiteral,
      modeleReponse,
      latenceMs,
    ]
  )
  await pool.query(`update public.conversations set updated_at = now() where id = $1`, [conversationId])
}

// Révisé (2026-10-01, voir match_user_memories côté base) : renvoie les N
// mémoires les plus récentes de l'utilisateur plutôt qu'un filtre par
// similarité sémantique stricte, plus fiable pour une poignée de faits
// explicitement demandés à retenir.
async function recallMemories(userId, embedding, moduleTag) {
  const vectorLiteral = `[${embedding.join(',')}]`
  const pool = getPool()
  const { rows } = await pool.query(
    `select content, module from public.match_user_memories($1, $2::vector, $3, $4, $5)`,
    [userId, vectorLiteral, 0, MEMORY_MATCH_COUNT, moduleTag || null]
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
  const embedding = await embedText(content)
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

module.exports = {
  getPool,
  embedText,
  resolveConversation,
  saveMessage,
  recallMemories,
  buildMemoryBlock,
  captureMemoryIfRequested,
}
