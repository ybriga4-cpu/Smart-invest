/* Vercel Cron, chaque jour, deux tâches :
   1. importer dans Supabase les textes de data/ listés dans FICHIERS, seulement si la base n'a pas déjà cette version ;
   2. calculer les vecteurs de recherche qui manquent dans chunks_juridiques.
   La seconde sert aussi après un import par l'éditeur SQL de Supabase (scripts/import-loi-finances.mjs --sql), qui met un vecteur provisoire [1,0,0,…].
   Sans rien à faire, la fonction s'arrête aussitôt, sans appeler OpenAI. L'import ne touche qu'à la source du fichier, jamais aux autres textes.
   Variables Vercel : CRON_SECRET, DATABASE_URL, OPENAI_API_KEY. */
const { Pool } = require('pg')
const MODELE = 'text-embedding-3-small', DIM = 1536, PAR_LOT = 50, MAX = 1500, DUREE = 40000
const FICHIERS = [require('../data/cgi2027_supabase.json')]
const PROVISOIRE = '[1' + ',0'.repeat(DIM - 1) + ']'

async function vecteurs(textes) {
  const r = await fetch('https://api.openai.com/v1/embeddings', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: MODELE, input: textes.map((t) => t.slice(0, 8000)) }),
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok || !Array.isArray(j.data) || j.data.length !== textes.length) throw new Error('OpenAI ' + r.status)
  const v = [...j.data].sort((a, b) => a.index - b.index).map((d) => d.embedding)
  if (v.some((x) => !Array.isArray(x) || x.length !== DIM)) throw new Error('Vecteur de taille inattendue')
  return v
}

// Tout ou rien : en cas d'erreur, la base reste comme avant. Relancer ne crée pas de doublon.
async function importer(pool, { source: s, chunks }) {
  const db = await pool.connect()
  try {
    const deja = await db.query('select id from sources_juridiques where titre = $1 and editeur = $2 and date_publication = $3 and metadata->>\'empreinte\' = $4', [s.titre, s.editeur, s.date_publication, s.metadata.empreinte])
    if (deja.rows.length) return 0
    await db.query('begin')
    const { rows: [{ id }] } = await db.query(`insert into sources_juridiques (titre, editeur, type_document, domaine, date_publication, langue, version, statut, url_source, nb_pages, hash_fichier, metadata)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
      on conflict (titre, editeur, date_publication) do update set version = excluded.version, statut = excluded.statut, nb_pages = excluded.nb_pages, hash_fichier = excluded.hash_fichier, metadata = excluded.metadata, updated_at = now()
      returning id`, [s.titre, s.editeur, s.type_document, s.domaine, s.date_publication, s.langue, s.version, s.statut, s.url_source, s.nb_pages, s.hash_fichier, JSON.stringify(s.metadata)])
    await db.query('delete from chunks_juridiques where source_id = $1 and hash_contenu <> all($2::text[])', [id, chunks.map((c) => c.hash_contenu)])
    await db.query(`insert into chunks_juridiques (source_id, source_document, source_editeur, source_type, date_publication, langue, chapitre, sous_rubrique, page_pdf, contenu, nb_caracteres, nb_mots, hash_contenu, tags, embedding)
      select $1::uuid, x->>'source_document', x->>'source_editeur', x->>'source_type', (x->>'date_publication')::date, x->>'langue', x->>'chapitre', x->>'sous_rubrique', (x->>'page_pdf')::int, x->>'contenu', (x->>'nb_caracteres')::int, (x->>'nb_mots')::int, x->>'hash_contenu', array(select jsonb_array_elements_text(x->'tags')), $3::vector
      from jsonb_array_elements($2::jsonb) x on conflict (source_id, hash_contenu) do nothing`, [id, JSON.stringify(chunks), PROVISOIRE])
    const { rows: [{ n }] } = await db.query('select count(*)::int n from chunks_juridiques where source_id = $1', [id])
    if (n !== chunks.length) throw new Error(`Import incomplet : ${n}/${chunks.length}`)
    await db.query('commit')
    return n
  } catch (e) { await db.query('rollback').catch(() => {}); throw e } finally { db.release() }
}

async function completer(db, limite = Infinity) {
  const { rows } = await db.query('select id, contenu from chunks_juridiques where embedding is null or embedding = $1::vector order by id limit $2', [PROVISOIRE, MAX])
  let faits = 0
  for (let i = 0; i < rows.length && Date.now() < limite; i += PAR_LOT) {
    const lot = rows.slice(i, i + PAR_LOT), v = await vecteurs(lot.map((r) => r.contenu))
    await db.query('update chunks_juridiques c set embedding = d.v::vector from unnest($1::uuid[], $2::text[]) as d(id, v) where c.id = d.id', [lot.map((r) => r.id), v.map((x) => '[' + x.join(',') + ']')])
    faits += lot.length
  }
  return faits
}

module.exports = async function handler(req, res) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) return res.status(401).json({ error: 'Non autorisé' })
  if (!process.env.DATABASE_URL || !process.env.OPENAI_API_KEY) return res.status(500).json({ error: 'Configuration incomplète' })
  const debut = Date.now(), pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false }, max: 1 })
  try {
    let extraits = 0
    for (const f of FICHIERS) extraits += await importer(pool, f)
    return res.status(200).json({ ok: true, extraits, vecteurs: await completer(pool, debut + DUREE) })
  } catch (e) {
    console.error('[cron-vecteurs]', e.message)
    return res.status(500).json({ error: 'Calcul interrompu, reprise au prochain passage' })
  } finally { await pool.end().catch(() => {}) }
}
module.exports.importer = importer
module.exports.completer = completer
module.exports.PROVISOIRE = PROVISOIRE
