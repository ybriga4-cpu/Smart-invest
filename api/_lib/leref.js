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
// Fonctions appelées (LeRef, lecture seule, réservées à la clé secrète) :
//   public.match_documents         — toute la base (assistant)
//   public.match_documents_fiscal  — textes fiscaux seulement, filtre par
//                                    impôt (recherche CGI)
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

  const rows = await callRpc(db, 'match_documents', {
    query_embedding: embedding,
    match_count: Math.min(Math.max(opts.count || 6, 1), 20),
    match_threshold: typeof opts.threshold === 'number' ? opts.threshold : 0.3,
  }, opts.timeoutMs)

  return rows.map((r) => {
    const meta = r.metadata || {}
    return {
      contenu: r.contenu,
      // « Article 20 » en tête d'extrait : le modèle cite ainsi le bon numéro
      chapitre: meta.article ? `Article ${meta.article}` : null,
      sous_rubrique: meta.chemin || null,
      source_titre: r.titre,
      type_document: null,
      url_source: null,
      vec_score: typeof r.similarity === 'number' ? r.similarity : null,
      origine: 'leref',
    }
  })
}

// Correspondance filtre « impôt » de public/tools/cgi-search.html → partie du
// CGI 2026 dans LeRef (metadata.chemin des extraits du CGI).
const IMPOT_CHEMIN = {
  IS: '%IMPOT SUR LES SOCIETES%',
  IR: '%IMPOT SUR LE REVENU%',
  TVA: '%TAXE SUR LA VALEUR AJOUTEE%',
  DE: '%DROITS D%ENREGISTREMENT%',
  TSAV: '%TAXE SPECIALE ANNUELLE SUR LES VEHICULES%',
}

function impotFromChemin(chemin) {
  const c = String(chemin || '').toUpperCase()
  if (c.includes('IMPOT SUR LES SOCIETES')) return 'IS'
  if (c.includes('IMPOT SUR LE REVENU')) return 'IR'
  if (c.includes('TAXE SUR LA VALEUR AJOUTEE')) return 'TVA'
  if (/DROITS D.ENREGISTREMENT/.test(c)) return 'DE'
  if (c.includes('TAXE SPECIALE ANNUELLE SUR LES VEHICULES')) return 'TSAV'
  return null
}

/**
 * Recherche limitée aux textes fiscaux de LeRef (CGI 2026, fiscalité locale,
 * notes circulaires DGI, guides fiscaux) via public.match_documents_fiscal.
 * Renvoie des objets au format attendu par public/tools/cgi-search.html.
 * Avec un filtre `impot` (IS/IR/TVA/DE/TSAV), seuls les articles du CGI de
 * la partie correspondante sont renvoyés.
 */
async function searchLeRefFiscal(embedding, opts = {}) {
  const db = getClient()
  if (!db) return []

  const impot = opts.impot && IMPOT_CHEMIN[opts.impot] ? opts.impot : null
  const rows = await callRpc(db, 'match_documents_fiscal', {
    query_embedding: embedding,
    match_count: Math.min(Math.max(opts.count || 6, 1), 20),
    match_threshold: typeof opts.threshold === 'number' ? opts.threshold : 0.3,
    chemin_filtre: impot ? IMPOT_CHEMIN[impot] : null,
  }, opts.timeoutMs)

  return rows.map((r) => {
    const meta = r.metadata || {}
    const chemin = meta.chemin ? String(meta.chemin).split(' > ').map((s) => s.trim()) : []
    const isCgi = /^Code Général des Impôts/i.test(r.titre || '')
    return {
      id: r.id,
      article_number: meta.article ? `Art. ${meta.article}` : (chemin[chemin.length - 1] || null),
      titre: r.titre,
      corps_clean: r.contenu,
      hierarchy: isCgi
        ? {
            livre: chemin[0] || r.titre,
            partie: chemin[1] || null,
            chapitre: chemin.slice(2, -1).join(' > ') || null,
          }
        : {
            livre: r.titre,
            partie: chemin.join(' > ') || null,
            chapitre: null,
          },
      impot: isCgi ? impotFromChemin(meta.chemin) : null,
      type_disposition: r.type || null,
      vec_score: typeof r.similarity === 'number' ? r.similarity : undefined,
      page_pdf: meta.page_debut || null,
      taux_et_seuils: [],
      references_croisees: { sortantes: [] },
      source_url: null,
      source_statut: null,
      origine: 'leref',
    }
  })
}

// Appel RPC avec délai maximal ; ne lève jamais d'erreur (renvoie []).
async function callRpc(db, fn, args, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const work = (async () => {
    const { data, error } = await db.rpc(fn, args)
    if (error) {
      console.error(`[leref] ${fn} :`, error.message)
      return []
    }
    return data || []
  })()

  let timer
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => {
      console.warn(`[leref] ${fn} : délai de ${timeoutMs} ms dépassé — réponse sans LeRef`)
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

module.exports = { searchLeRef, searchLeRefFiscal }
