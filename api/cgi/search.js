// api/cgi/search.js
// ─────────────────────────────────────────────────────────────────────────────
// Route : POST /api/cgi/search
// Utilisée par public/tools/cgi-search.html.
//
// ── SCHÉMA RÉEL (Supabase, audité le 11/09/2026) ────────────────────────────
// Il n'existe PAS de table `cgi_articles` structurée par article (contrairement
// à ce que suggérait scripts/ingest-cgi.mjs, jamais réellement utilisé). Le
// RAG en place repose sur deux tables génériques :
//
//   sources_juridiques (13 lignes)  — un document source = une loi/circulaire/
//     guide entier (titre, editeur, type_document, statut, url_source...)
//   chunks_juridiques (563 lignes)  — des morceaux de texte découpés dans ces
//     documents, chacun avec son embedding (vector) ET un tsvector `fts` pour
//     la recherche lexicale française — donc une vraie recherche hybride est
//     possible nativement, sans bricolage ILIKE.
//
// ── MISMATCH AVEC L'UI — À SAVOIR ───────────────────────────────────────────
// public/tools/cgi-search.html a été copié depuis trans-txp et affiche des
// champs qui n'existent pas dans ce schéma générique : article_number, impot,
// type_disposition, taux_et_seuils, references_croisees. Ces chunks ne sont
// pas découpés par article CGI mais par chapitre/sous-rubrique de document
// juridique quelconque (CGI, mais aussi guides AMDIE, Charte investissement,
// etc. selon ce qui a été ingéré). Le mapping ci-dessous fait du mieux qu'il
// peut (chapitre → pseudo-numéro d'article, type_document → type_disposition,
// premier tag → badge impôt) mais le résultat sera moins riche que ce que
// l'UI a été conçue pour afficher. Si vous voulez la vraie expérience
// "article CGI structuré", il faudrait soit ingérer une table dédiée, soit
// remplacer cette page par une interface de type question-réponse (comme
// van_et_tri.html) mieux adaptée à des chunks génériques.
//
// Le filtre "impot" (IS/IR/TVA/DE/TSAV) du menu déroulant est mappé sur la
// colonne `tags` (text[]) — ça ne fonctionnera que si l'ingestion a
// effectivement posé ces tags-là sur les chunks concernés. À vérifier.
//
// ── VARIABLES D'ENVIRONNEMENT REQUISES (Vercel → Environment Variables) ────
//   DATABASE_URL    = chaîne de connexion Postgres Supabase (mode "connection
//                     pooling" recommandé pour du serverless — port 6543)
//   OPENAI_API_KEY  = sk-...  (embeddings text-embedding-3-small, 1536 dim,
//                     doit matcher la dimension de chunks_juridiques.embedding)
// ─────────────────────────────────────────────────────────────────────────────

const { Pool } = require('pg')
const { requireAuth } = require('../_lib/requireAuth')
const { searchLeRefArticles, isHistoricalQuestion } = require('../_lib/leref')

// ── LEREF (novembre 2026) — page « Recherche juridique et fiscale » ────────
// En plus de chunks_juridiques, la recherche interroge la base partagée
// LeRef par recherche HYBRIDE (sens + expressions de la question) :
//   - sans filtre d'impôt : TOUS les textes juridiques et fiscaux de LeRef
//     (CGI 2026 pour les questions sur 2026 ou avant, Charte de l'investissement, sociétés, change, bancaire…) ;
//   - avec un filtre IS/IR/TVA/DE/TSAV : uniquement la partie correspondante
//     du CGI, découpé par article (numéro, chemin, page, impôt).
// Fusion avec la base locale par score combiné (même échelle), dédoublonnage.
// Non bloquant : si LeRef est indisponible, seuls les résultats locaux sont
// renvoyés. (Les notes ci-dessus sur le schéma local restent valables pour
// les résultats de chunks_juridiques.)

// AUTH + RATE-LIMIT (2026-10-01) : cette route n'avait jusqu'ici NI
// vérification de session NI rate-limit (contrairement aux 3 autres routes
// de api/) — n'importe qui pouvait l'appeler en boucle, consommant le
// crédit OpenAI (embeddings) à volonté. Compte requis désormais, même
// niveau que api/assistant.js.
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

async function embedQuery(text) {
  const res = await fetch('https://api.openai.com/v1/embeddings', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'text-embedding-3-small',
      input: text.slice(0, 8000),
    }),
  })
  const json = await res.json()
  if (!json.data?.[0]?.embedding) {
    throw new Error('Échec embedding OpenAI: ' + JSON.stringify(json.error || json))
  }
  return json.data[0].embedding
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Méthode non autorisée' })
  }

  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown'
  if (isRateLimited(ip)) {
    return res.status(429).json({ error: 'Trop de requêtes, réessayez dans une minute.' })
  }

  const auth = await requireAuth(req, res, {})
  if (!auth) return

  const { query, impot, limit } = req.body || {}
  if (!query || typeof query !== 'string' || !query.trim()) {
    return res.status(400).json({ error: 'query requis' })
  }

  const safeLimit = Math.min(Math.max(Number(limit) || 6, 1), 20)

  if (!process.env.OPENAI_API_KEY) {
    return res.status(500).json({ error: 'OPENAI_API_KEY manquante côté serveur' })
  }

  try {
    const embedding = await embedQuery(query.trim())
    const vectorLiteral = `[${embedding.join(',')}]`
    const tagFilter = impot && typeof impot === 'string' ? impot : null

    // Recherche hybride réelle : 65% similarité vectorielle (cosinus, via
    // pgvector) + 35% pertinence lexicale française (ts_rank sur la colonne
    // `fts` déjà indexée). Le filtre par tag est optionnel.
    const sql = `
      SELECT
        c.id,
        c.chapitre,
        c.sous_rubrique,
        c.page_pdf,
        c.contenu,
        c.tags,
        s.titre        AS source_titre,
        s.editeur      AS source_editeur,
        s.type_document,
        s.date_publication,
        s.statut       AS source_statut,
        s.url_source,
        s.metadata->>'edition' AS edition,
        1 - (c.embedding <=> $1::vector) AS vec_score,
        ts_rank(c.fts, plainto_tsquery('french', $2)) AS fts_score
      FROM chunks_juridiques c
      JOIN sources_juridiques s ON s.id = c.source_id
      WHERE c.embedding IS NOT NULL
        AND ($3::text IS NULL OR $3 = ANY(c.tags))
      ORDER BY
        (0.65 * (1 - (c.embedding <=> $1::vector))
         + 0.35 * COALESCE(ts_rank(c.fts, plainto_tsquery('french', $2)), 0)) DESC
      LIMIT $4
    `
    const [localRows, lerefArticles] = await Promise.all([
      getPool()
        .query(sql, [vectorLiteral, query.trim(), tagFilter, safeLimit])
        .then((r) => r.rows)
        .catch((err) => {
          console.error('Recherche chunks_juridiques échouée (non bloquante):', err.message)
          return []
        }),
      searchLeRefArticles(embedding, query.trim(), { count: safeLimit, impot: tagFilter }),
    ])

    const maxFts = Math.max(0, ...localRows.map((r) => Number(r.fts_score) || 0))
    const localArticles = localRows.map((r) => ({
      // même échelle que LeRef : 0.7 × similarité + 0.3 × texte normalisé
      score: 0.7 * (Number(r.vec_score) || 0) + 0.3 * (maxFts > 0 ? (Number(r.fts_score) || 0) / maxFts : 0),
      // Pas de vrai numéro d'article dans ce schéma — repli sur la structure
      // du document (voir note en tête de fichier).
      article_number: r.chapitre || r.sous_rubrique || null,
      titre: r.source_titre,
      corps_clean: r.contenu,
      hierarchy: {
        livre: r.source_titre,
        partie: r.chapitre,
        chapitre: r.sous_rubrique,
      },
      impot: Array.isArray(r.tags) && r.tags.length ? r.tags[0] : null,
      type_disposition: r.type_document,
      vec_score: r.vec_score != null ? Number(r.vec_score) : undefined,
      page_pdf: r.page_pdf,
      taux_et_seuils: [],               // non disponible dans ce schéma
      references_croisees: { sortantes: [] }, // non disponible dans ce schéma
      source_url: r.url_source,         // champ additionnel, pas utilisé par l'UI actuelle
      source_statut: r.source_statut,   // idem
      origine: 'smart-invest',
    }))

    // Fusion : tri par score combiné (sens + mots-clés, même échelle dans les
    // deux bases), dédoublonnage sur le début du texte, `limit` au total.
    // Dès que le CGI 2027 est dans la base, l'édition 2026 de LeRef ne sert plus qu'aux questions sur 2026 ou avant.
    const garderAncien = !localRows.some((r) => r.type_document === 'code' && r.edition === '2027') || isHistoricalQuestion(query) || /\b2026\b/.test(query)
    const seen = new Set()
    const articles = [...lerefArticles.filter((a) => garderAncien || !a.ancienCgi), ...localArticles]
      .sort((a, b) => Number(b.score || 0) - Number(a.score || 0))
      .filter((a) => {
        const key = String(a.corps_clean || '').replace(/\s+/g, ' ').trim().slice(0, 200).toLowerCase()
        if (!key || seen.has(key)) return false
        seen.add(key)
        return true
      })
      .slice(0, safeLimit)

    console.log('[cgi/search] leref=%d local=%d renvoyes=%d impot=%s',
      lerefArticles.length, localArticles.length, articles.length, tagFilter || '-')

    return res.status(200).json({ articles, linked: [] })
  } catch (err) {
    console.error('Erreur /api/cgi/search:', err)
    return res.status(500).json({ error: 'Erreur lors de la recherche' })
  }
}
