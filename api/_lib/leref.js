// api/_lib/leref.js
// ─────────────────────────────────────────────────────────────────────────────
// Recherche dans la base de connaissance LeRef (projet Supabase Pro partagé,
// ~21 600 extraits juridiques tous domaines : investissement, fiscalité,
// change, sociétés, bancaire, douane…). Utilisée par api/assistant.js et
// api/cgi/search.js EN PLUS de chunks_juridiques (base locale, en renfort).
//
// SERVEUR UNIQUEMENT : LEREF_SECRET_KEY donne un accès complet à LeRef et ne
// doit jamais être exposée au navigateur.
//
// Variables Vercel : LEREF_URL, LEREF_SECRET_KEY
// Fonction appelée (LeRef, lecture seule, réservée à la clé secrète) :
//   public.leref_recherche(query_embedding, query_text, match_count,
//     match_threshold, fiscal_only, chemin_filtre, inclure_historique)
//   → recherche HYBRIDE : sens (vecteurs) + expressions de la question
//     (« revenu global », « déclaration mensuelle »…). Renvoie similarity
//     (cosinus réel, comparable à la base locale), text_rank, score, et pour
//     chaque extrait : statut du texte (en_vigueur / historique / abroge),
//     officiel (false = synthèse non officielle, presse « à confirmer ») et
//     edition (ex. « 2026 »).
//
// VERSIONS (ex. CGI 2027) : dans LeRef, chaque document a un statut
// (metadata.statut). Les textes « historique » et « abroge » sont EXCLUS par
// défaut ; ils ne sont inclus que si la question est explicitement
// historique (voir isHistoricalQuestion). Bascule annuelle du CGI : voir le
// commentaire de public.leref_recherche dans LeRef — aucune modification de
// code n'est nécessaire ici.
// Modèle d'embedding : text-embedding-3-small 1536 dim — le même que
// chunks_juridiques (vérifié le 16/11/2026) : l'embedding de la question déjà
// calculé est réutilisé tel quel, sans appel OpenAI supplémentaire.
//
// Ne lève jamais d'erreur : en cas d'absence de config, de panne ou de
// lenteur de LeRef, renvoie [] et l'appelant continue avec sa base locale.
// ─────────────────────────────────────────────────────────────────────────────

const { createClient } = require('@supabase/supabase-js')

const DEFAULT_TIMEOUT_MS = 6000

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

// ── Impôts du CGI : filtre par partie du code + expansion des sigles ────────
const IMPOTS = {
  IS: {
    chemin: '%IMPOT SUR LES SOCIETES%',
    libelle: 'impôt sur les sociétés',
    detect: /\bIS\b|imp[oô]t sur les soci[ée]t[ée]s/i,
  },
  IR: {
    chemin: '%IMPOT SUR LE REVENU%',
    libelle: 'impôt sur le revenu',
    detect: /\bIR\b|imp[oô]t sur le revenu/i,
  },
  TVA: {
    chemin: '%TAXE SUR LA VALEUR AJOUTEE%',
    libelle: 'taxe sur la valeur ajoutée',
    detect: /\bTVA\b|taxe sur la valeur ajout[ée]e/i,
  },
  DE: {
    chemin: '%DROITS D%ENREGISTREMENT%',
    libelle: "droits d'enregistrement",
    detect: /\bDE\b(?=\s|$|[,.;?])|droits? d.enregistrement/,
  },
  TSAV: {
    chemin: '%TAXE SPECIALE ANNUELLE SUR LES VEHICULES%',
    libelle: 'taxe spéciale annuelle sur les véhicules',
    detect: /\bTSAV\b|taxe sp[ée]ciale annuelle sur les v[ée]hicules/i,
  },
}

/** Impôts du CGI cités dans la question (ex. ['IS', 'IR', 'TVA']). */
function detectImpots(question) {
  const q = String(question || '')
  return Object.keys(IMPOTS).filter((k) => IMPOTS[k].detect.test(q))
}

/** Ajoute le libellé complet des sigles cités (IS → impôt sur les sociétés…)
 *  pour que la recherche par mots-clés trouve les textes qui ne les abrègent pas. */
function expandQuery(question, impots = detectImpots(question)) {
  const extra = impots.map((k) => IMPOTS[k].libelle).join(' ; ')
  return extra ? `${question} (${extra})` : String(question || '')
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

const isCgiTitle = (t) => /^Code Général des Impôts/i.test(t || '')
// Édition du CGI en vigueur sur Smart-Invest (chunks_juridiques). Un extrait du CGI d'une édition antérieure,
// encore présent dans LeRef, est signalé comme version historique : il ne vaut que pour les années passées.
const CGI_EN_VIGUEUR = '2027'
function versionCgi(r) {
  const edition = r.edition || (String(r.titre || '').match(/\b20\d\d\b/) || [])[0] || (isCgiTitle(r.titre) ? '2026' : null)
  return { edition, ancien: isCgiTitle(r.titre) && String(edition) < CGI_EN_VIGUEUR }
}

// ── Appel RPC avec délai maximal ; ne lève jamais d'erreur (renvoie []) ─────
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

/** Recherche hybride brute dans LeRef (lignes renvoyées par la fonction SQL). */
async function hybrid(embedding, queryText, opts = {}) {
  const db = getClient()
  if (!db) return []
  return callRpc(db, 'leref_recherche', {
    query_embedding: embedding,
    query_text: queryText || '',
    match_count: Math.min(Math.max(opts.count || 8, 1), 30),
    match_threshold: typeof opts.threshold === 'number' ? opts.threshold : 0.2,
    fiscal_only: Boolean(opts.fiscalOnly),
    chemin_filtre: opts.chemin || null,
    inclure_historique: Boolean(opts.historique),
  }, opts.timeoutMs)
}

/**
 * Question portant explicitement sur une période passée ou une ancienne
 * version (« en 2025 », « ancien régime », « avant la LF 2027 »…) → les
 * textes historiques et abrogés sont inclus (et signalés comme tels).
 * Une année antérieure à l'année en cours suffit.
 */
function isHistoricalQuestion(question) {
  const q = String(question || '')
  if (/\bhistorique|\bancien(?:ne)?s?\s+(?:r[ée]gime|version|texte|dispositif|cgi|code|loi|bar[èe]me|taux)|\bavant\s+la\s+(?:lf|loi\s+de\s+finances)|\bpr[ée]c[ée]dent(?:e)?\s+(?:r[ée]gime|version|[ée]dition|loi)|\b[àa]\s+l.[ée]poque|\babrog[ée]/i.test(q)) return true
  const current = new Date().getFullYear()
  const years = (q.match(/\b(19|20)\d{2}\b/g) || []).map(Number)
  return years.some((y) => y < current)
}

// ── Format « extrait » utilisé par api/assistant.js ────────────────────────
function toChunk(r, extra = {}) {
  const meta = r.metadata || {}
  return {
    id: r.id,
    contenu: r.contenu,
    // « Article 20 » en tête d'extrait : le modèle cite ainsi le bon numéro
    chapitre: meta.article ? `Article ${meta.article}` : null,
    sous_rubrique: meta.chemin || null,
    source_titre: r.titre,
    type_document: r.type || null,
    url_source: null,
    vec_score: typeof r.similarity === 'number' ? r.similarity : null,
    score: typeof r.score === 'number' ? r.score : (typeof r.similarity === 'number' ? r.similarity : 0),
    statut: versionCgi(r).ancien ? 'historique' : (r.statut || 'en_vigueur'),
    ancienCgi: versionCgi(r).ancien,
    officiel: r.officiel !== false,
    edition: versionCgi(r).edition,
    origine: 'leref',
    ...extra,
  }
}

/**
 * Recherche pour l'assistant.
 * - Toujours : une recherche hybride sur toute la base LeRef.
 * - Si la question cite PLUSIEURS impôts (ex. « délais IS, IR et TVA ») :
 *   en plus, une recherche par impôt limitée à sa partie du CGI, pour que
 *   chaque impôt ait ses propres extraits (marqués `impot`).
 * Renvoie des extraits au format de api/assistant.js, avec `score`.
 */
async function searchLeRef(embedding, question, opts = {}) {
  const impots = detectImpots(question)
  const text = expandQuery(question, impots)
  const perImpot = impots.length >= 2
  const historique = isHistoricalQuestion(question)

  const [general, ...parImpot] = await Promise.all([
    hybrid(embedding, text, { count: opts.count || 14, timeoutMs: opts.timeoutMs, historique }),
    ...(perImpot
      ? impots.map((k) =>
          hybrid(embedding, `${question} (${IMPOTS[k].libelle})`, {
            count: opts.perImpotCount || 4,
            fiscalOnly: true,
            chemin: IMPOTS[k].chemin,
            timeoutMs: opts.timeoutMs,
            historique,
          }))
      : []),
  ])

  const out = general.map((r) => toChunk(r))
  parImpot.forEach((rows, i) => rows.forEach((r) => out.push(toChunk(r, { impot: impots[i] }))))
  return out
}

// ── Format « article » utilisé par public/tools/cgi-search.html ────────────
function toArticle(r) {
  const meta = r.metadata || {}
  const chemin = meta.chemin ? String(meta.chemin).split(' > ').map((s) => s.trim()) : []
  const isCgi = isCgiTitle(r.titre)
  // Libellé lisible du type de document (« arrete_ministeriel » → « Arrêté ministériel »)
  const typeLabel = r.type
    ? String(r.type).replace(/_/g, ' ').replace(/\barrete\b/i, 'arrêté').replace(/\bdecret\b/i, 'décret')
        .replace(/^./, (ch) => ch.toUpperCase())
    : 'Extrait'
  return {
    id: r.id,
    article_number: meta.article
      ? `Art. ${meta.article}`
      : (chemin[chemin.length - 1] || typeLabel),
    titre: r.titre,
    corps_clean: r.contenu,
    hierarchy: isCgi
      ? { livre: chemin[0] || r.titre, partie: chemin[1] || null, chapitre: chemin.slice(2, -1).join(' > ') || null }
      : { livre: r.titre, partie: chemin.join(' > ') || null, chapitre: null },
    impot: isCgi ? impotFromChemin(meta.chemin) : null,
    type_disposition: r.type || null,
    vec_score: typeof r.similarity === 'number' ? r.similarity : undefined,
    score: typeof r.score === 'number' ? r.score : 0,
    page_pdf: meta.page_debut || null,
    taux_et_seuils: [],
    references_croisees: { sortantes: [] },
    source_url: null,
    source_statut: versionCgi(r).ancien ? 'historique' : r.statut && r.statut !== 'en_vigueur' ? r.statut : (r.officiel === false ? 'non_officiel' : null),
    statut: versionCgi(r).ancien ? 'historique' : (r.statut || 'en_vigueur'),
    ancienCgi: versionCgi(r).ancien,
    officiel: r.officiel !== false,
    edition: versionCgi(r).edition,
    origine: 'leref',
  }
}

/**
 * Recherche pour la page « Recherche juridique et fiscale ».
 * - Sans filtre d'impôt : toute la base LeRef (tous domaines).
 * - Avec un filtre IS/IR/TVA/DE/TSAV : uniquement la partie correspondante
 *   du CGI de LeRef (édition 2026 tant que LeRef n'a pas l'édition 2027).
 */
async function searchLeRefArticles(embedding, question, opts = {}) {
  const impot = opts.impot && IMPOTS[opts.impot] ? opts.impot : null
  const historique = isHistoricalQuestion(question)
  const rows = impot
    ? await hybrid(embedding, `${question} (${IMPOTS[impot].libelle})`, {
        count: opts.count, fiscalOnly: true, chemin: IMPOTS[impot].chemin, timeoutMs: opts.timeoutMs, historique,
      })
    : await hybrid(embedding, expandQuery(question), { count: opts.count, timeoutMs: opts.timeoutMs, historique })
  return rows.map(toArticle)
}

module.exports = { searchLeRef, searchLeRefArticles, detectImpots, expandQuery, isHistoricalQuestion }
