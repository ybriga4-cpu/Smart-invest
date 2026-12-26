/* Vercel Cron, chaque jour : calcule les vecteurs de recherche qui manquent dans chunks_juridiques.
   Sert après un import par l'éditeur SQL de Supabase (scripts/import-loi-finances.mjs --sql), qui met un vecteur provisoire [1,0,0,…].
   Sans extrait à traiter, la fonction s'arrête aussitôt, sans appeler OpenAI. Elle ne touche ni aux textes ni aux autres lignes.
   Variables Vercel : CRON_SECRET, DATABASE_URL, OPENAI_API_KEY. */
const { Pool } = require('pg')
const MODELE = 'text-embedding-3-small', DIM = 1536, PAR_LOT = 50, MAX = 400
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

async function completer(db) {
  const { rows } = await db.query('select id, contenu from chunks_juridiques where embedding is null or embedding = $1::vector order by id limit $2', [PROVISOIRE, MAX])
  let faits = 0
  for (let i = 0; i < rows.length; i += PAR_LOT) {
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
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false }, max: 1 })
  try {
    return res.status(200).json({ ok: true, vecteurs: await completer(pool) })
  } catch (e) {
    console.error('[cron-vecteurs]', e.message)
    return res.status(500).json({ error: 'Calcul interrompu, reprise au prochain passage' })
  } finally { await pool.end().catch(() => {}) }
}
module.exports.completer = completer
module.exports.PROVISOIRE = PROVISOIRE
