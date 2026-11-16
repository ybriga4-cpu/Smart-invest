// api/_lib/leref.js
// ─────────────────────────────────────────────────────────────────────────────
// Recherche dans la base de connaissance LeRef (projet Supabase Pro partagé,
// ~21 600 extraits juridiques tous domaines : investissement, fiscalité,
// change, sociétés, bancaire, douane…). Utilisée par api/assistant.js EN PLUS
// de chunks_juridiques (base propre de Smart-Invest, gardée en renfort).
//
// SERVEUR UNIQUEMENT : LEREF_SECRET_KEY donne un accès complet à LeRef et ne
// doit jamais être exposée au navigateur.
//
// Variables Vercel : LEREF_URL, LEREF_SECRET_KEY
// Fonction appelée : public.match_documents (LeRef) — lecture seule, réservée
// à la clé secrète, sur llm.chunks (index HNSW).
// Modèle d'embedding : text-embedding-3-small 1536 dim — le même que
// chunks_juridiques (vérifié le 16/11/2026), donc l'embedding de la question
// déjà calculé est réutilisé tel quel et les scores sont comparables.
//
// Ne lève jamais d'erreur : en cas d'absence de config, de panne ou de
// lenteur de LeRef, renvoie [] et l'assistant continue avec sa base locale.
// ─────────────────────────────────────────────────────────────────────────────

const { createClient } = require('@supabase/supabase-js')

const DEFAULT_TIMEOUT_MS = 5000

let client = null
function getClient() {
  if (client) return client
  const url = process.env.LEREF_URL
  const key = process.env.LEREF_SECRET_KEY
  if (!url || !key) {
    console.warn('[leref] LEREF_URL ou LEREF_SECRET_KEY manquante — recherche LeRef désactivée')
    return null
  }
  client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  return client
}

/**
 * @param {number[]} embedding  embedding text-embedding-3-small de la question
 * @param {{ count?: number, threshold?: number, timeoutMs?: number }} opts
 * @returns {Promise<Array<{contenu, chapitre, sous_rubrique, source_titre,
 *           type_document, url_source, vec_score, origine}>>}
 *          même forme que les lignes de chunks_juridiques dans api/assistant.js
 */
async function searchLeRef(embedding, opts = {}) {
  const db = getClient()
  if (!db) return []

  const count = Math.min(Math.max(opts.count || 6, 1), 20)
  const threshold = typeof opts.threshold === 'number' ? opts.threshold : 0.3
  const timeoutMs = opts.timeoutMs || DEFAULT_TIMEOUT_MS

  const work = (async () => {
    const { data, error } = await db.rpc('match_documents', {
      query_embedding: embedding,
      match_count: count,
      match_threshold: threshold,
    })
    if (error) {
      console.error('[leref] match_documents :', error.message)
      return []
    }
    return (data || []).map((r) => {
      const meta = r.metadata || {}
      return {
        contenu: r.contenu,
        chapitre: meta.article || null,
        sous_rubrique: meta.chemin || null,
        source_titre: r.titre,
        type_document: null,
        url_source: null,
        vec_score: typeof r.similarity === 'number' ? r.similarity : null,
        origine: 'leref',
      }
    })
  })()

  let timer
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => {
      console.warn(`[leref] délai de ${timeoutMs} ms dépassé — réponse sans LeRef`)
      resolve([])
    }, timeoutMs)
  })

  try {
    return await Promise.race([work, timeout])
  } catch (err) {
    console.error('[leref] erreur :', err.message)
    return []
  } finally {
    clearTimeout(timer)
  }
}

module.exports = { searchLeRef }
