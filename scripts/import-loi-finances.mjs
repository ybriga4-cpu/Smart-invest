/* Importe data/lf2027_supabase.json dans Supabase (tables sources_juridiques et chunks_juridiques).

   Vérifier sans rien écrire :   node scripts/import-loi-finances.mjs
   Importer :                    DATABASE_URL=… OPENAI_API_KEY=… node scripts/import-loi-finances.mjs --ecrire

   Les deux clés sont celles des variables d'environnement Vercel. Ne jamais les écrire dans ce dépôt, qui est public.
   Les vecteurs sont calculés AVANT toute écriture, puis tout passe en une seule transaction : en cas d'erreur, rien n'est enregistré.
   Relancer le script ne crée pas de doublon : il remplace les extraits de cette loi. */
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

const ecrire = process.argv.includes('--ecrire')
const fichier = process.argv.slice(2).find((a) => !a.startsWith('--')) || new URL('../data/lf2027_supabase.json', import.meta.url)
const MODELE = 'text-embedding-3-small', DIM = 1536
const { source, chunks } = JSON.parse(readFileSync(fichier, 'utf-8'))

// 1. Contrôle du fichier
const vus = new Set()
for (const c of chunks) {
  const h = createHash('sha256').update(c.contenu, 'utf-8').digest('hex')
  if (h !== c.hash_contenu) throw new Error('Texte modifié depuis la préparation : ' + c.sous_rubrique)
  if (vus.has(h)) throw new Error('Doublon : ' + c.sous_rubrique)
  vus.add(h)
}
console.log(`${source.titre} : ${chunks.length} extraits, contrôle réussi.`)
if (!ecrire) { console.log('Rien n’a été écrit. Ajouter --ecrire pour importer.'); process.exit(0) }
for (const k of ['DATABASE_URL', 'OPENAI_API_KEY']) if (!process.env[k]) { console.error(k + ' manque.'); process.exit(1) }

// 2. Vecteurs, par lots de 50
const vecteurs = []
for (let i = 0; i < chunks.length; i += 50) {
  const res = await fetch((process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1') + '/embeddings', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + process.env.OPENAI_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: MODELE, input: chunks.slice(i, i + 50).map((c) => c.contenu.slice(0, 8000)) }),
  })
  const json = await res.json()
  if (!res.ok || !Array.isArray(json.data)) throw new Error('OpenAI : ' + JSON.stringify(json.error || json).slice(0, 300))
  json.data.sort((a, b) => a.index - b.index).forEach((d) => vecteurs.push(d.embedding))
  console.log(`Vecteurs : ${vecteurs.length}/${chunks.length}`)
}
if (vecteurs.length !== chunks.length || vecteurs.some((v) => v.length !== DIM)) throw new Error('Vecteurs incomplets.')

// 3. Écriture en une transaction
const { default: pg } = await import('pg')
const db = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: process.env.PGSSL === 'non' ? false : { rejectUnauthorized: false } })
await db.connect()
try {
  await db.query('begin')
  const s = source
  const existe = await db.query('select id from sources_juridiques where titre = $1 and editeur = $2 and date_publication = $3', [s.titre, s.editeur, s.date_publication])
  let id = existe.rows[0]?.id
  const champs = [s.type_document, s.domaine, s.langue, s.version, s.statut, s.url_source, s.nb_pages, s.hash_fichier, JSON.stringify(s.metadata)]
  if (id) {
    await db.query('update sources_juridiques set type_document=$2, domaine=$3, langue=$4, version=$5, statut=$6, url_source=$7, nb_pages=$8, hash_fichier=$9, metadata=$10, updated_at=now() where id=$1', [id, ...champs])
    await db.query('delete from chunks_juridiques where source_id = $1', [id])
  } else {
    id = (await db.query('insert into sources_juridiques (type_document, domaine, langue, version, statut, url_source, nb_pages, hash_fichier, metadata, titre, editeur, date_publication) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning id', [...champs, s.titre, s.editeur, s.date_publication])).rows[0].id
  }
  for (let i = 0; i < chunks.length; i++) {
    const c = chunks[i]
    await db.query('insert into chunks_juridiques (source_id, source_document, source_editeur, source_type, date_publication, langue, chapitre, sous_rubrique, page_pdf, contenu, nb_caracteres, nb_mots, hash_contenu, tags, embedding) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)',
      [id, c.source_document, c.source_editeur, c.source_type, c.date_publication, c.langue, c.chapitre, c.sous_rubrique, c.page_pdf, c.contenu, c.nb_caracteres, c.nb_mots, c.hash_contenu, c.tags, '[' + vecteurs[i].join(',') + ']'])
  }
  const n = (await db.query('select count(*)::int n, count(embedding)::int v from chunks_juridiques where source_id = $1', [id])).rows[0]
  if (n.n !== chunks.length || n.v !== chunks.length) throw new Error('Contrôle final : ' + JSON.stringify(n))
  await db.query('commit')
  console.log(`Import terminé : ${n.n} extraits, tous avec leur vecteur.`)
} catch (e) {
  await db.query('rollback'); console.error('Rien n’a été enregistré :', e.message); process.exitCode = 1
} finally { await db.end() }
