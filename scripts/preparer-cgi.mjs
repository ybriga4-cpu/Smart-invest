/* Prépare le Code général des impôts pour le site et pour Supabase, à partir du fichier JSON du code.

   node scripts/preparer-cgi.mjs chemin/vers/cgi-2027.json

   Écrit :  lib/cgi2027.js              texte complet des articles, pour code_des_impots.html
            data/cgi2027_supabase.json  extraits pour l'assistant, importés dans Supabase par api/cron-vecteurs.js

   Le texte des articles n'est jamais réécrit : il est seulement découpé. */
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

const { document: doc, articles, annexes } = JSON.parse(readFileSync(process.argv[2], 'utf-8'))
const ED = doc.edition, TITRE = `Code général des impôts ${ED}`, MAX = 2600
const sha = (t) => createHash('sha256').update(t, 'utf-8').digest('hex')
const racine = new URL('../', import.meta.url)

// ── Impôt, livre et thèmes, d'après la place de l'article dans le code ──
const RUBRIQUES = [
  [/TROISIEME PARTIE . SANCTIONS/, 'Sanctions', null], [/REGLES DE RECOUVREMENT/, 'Recouvrement', null], [/TITRE V . DISPOSITIONS COMMUNES/, 'Dispositions communes', null],
  [/IMPOT SUR LES SOCIETES/, 'Impôt sur les sociétés (IS)', 'IS'], [/IMPOT SUR LE REVENU/, 'Impôt sur le revenu (IR)', 'IR'],
  [/TAXE SUR LA VALEUR AJOUTEE/, 'Taxe sur la valeur ajoutée (TVA)', 'TVA'], [/DROITS D.ENREGISTREMENT/, "Droits d'enregistrement (DE)", 'DE'],
  [/PROCEDURES FISCALES/, 'Contrôle et contentieux', null], [/DROITS DE TIMBRE/, 'Droits de timbre', null], [/TAXE SPECIALE ANNUELLE SUR LES VEHICULES/, 'Taxe annuelle sur les véhicules (TSAV)', 'TSAV'],
  [/CONTRATS D.ASSURANCES/, "Taxe sur les contrats d'assurances", null], [/TAXE AERIENNE/, 'Taxe aérienne', null], [/TAXE SPECIALE SUR LE CIMENT/, 'Taxe spéciale sur le ciment', null], [/CONTRIBUTION SOCIALE/, 'Contributions sociales', null],
]
const sansAccent = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
function rubrique(chemin) {
  const c = sansAccent(chemin.join(' > ')), r = RUBRIQUES.find(([re]) => re.test(c))
  if (!r) throw new Error('Rubrique inconnue : ' + c)
  return { nom: r[1], sigles: RUBRIQUES.filter(([re, , s]) => s && re.test(c)).map((x) => x[2]) }
}
const livre = (c) => (/^LIVRE PREMIER/.test(c) ? 'I' : /^LIVRE III/.test(c) ? 'III' : 'II')
const THEMES = { 'Barème': /barème/i, 'Exonération': /exonér/i, 'Retenue à la source': /retenue à la source|retenu à la source/i, 'Déclaration': /déclaration/i, 'Déductions': /déductible|droit à déduction/i, 'Export': /exportation/i, 'Zones d’accélération': /accélération industrielle/i, 'Casablanca Finance City': /Casablanca Finance/i, 'Remboursement': /remboursement|restitution/i, 'Plus-values': /plus-value/i, 'Immobilier': /immeuble|foncier/i, 'Prix de transfert': /prix de transfert/i, 'Auto-entrepreneur': /auto-entrepreneur/i, 'Pénalités': /pénalité|majoration|amende/i }

// ── 1. Fichier du site ──
const site = articles.map((a) => {
  const r = rubrique(a.chemin)
  const o = { n: a.numero, t: a.abroge ? 'Article abrogé' : a.titre, i: r.nom, l: livre(a.chemin[0]), s: a.chemin.slice(1).join(' › '), p: a.page_debut, c: a.texte,
    tags: [...(a.modifie_par_lf_2027 || a.nouveau_lf_2027 ? ['LF 2027'] : []), ...Object.keys(THEMES).filter((k) => THEMES[k].test(a.titre + ' ' + a.texte.slice(0, 1500)))] }
  if (r.sigles.length) o.k = r.sigles
  if (a.abroge) o.x = 1
  if (a.nouveau_lf_2027) o.neuf = 1
  if (a.date_effet_lf_2027) o.e = a.date_effet_lf_2027
  return o
})
const meta = { titre: TITRE, edition: ED, loi_finances: doc.loi_finances, bulletin_officiel: doc.bulletin_officiel, applicable: doc.applicable_a_compter_du, total: articles.length }
writeFileSync(new URL(`lib/cgi${ED}.js`, racine), `/* ${TITRE} : texte complet des ${articles.length} articles. Fichier généré par scripts/preparer-cgi.mjs, ne pas modifier à la main.
   Source : ${doc.source}, loi de finances ${doc.loi_finances}, Bulletin officiel ${doc.bulletin_officiel}.
   n = article, t = titre, i = rubrique, k = impôts, l = livre, s = place dans le code, p = page du code, c = texte, x = abrogé, neuf = ajouté, e = date d'effet de la loi de finances. */
(function (g) {
  g.CGI_DB = ${JSON.stringify({ metadata: meta, tags: [...new Set(site.flatMap((a) => a.tags))], articles: site })};
  if (typeof module !== "undefined" && module.exports) module.exports = g.CGI_DB;
})(typeof window !== "undefined" ? window : globalThis);
`)

// ── 2. Extraits pour Supabase ──
// Découpe entre deux lignes, sans dépasser MAX ; un tableau répète son en-tête quand il est coupé.
function decouper(texte) {
  const parts = []; let lot = [], n = 0, titre = '', sous = '', entete = null, dans = false, ctx = ''
  const fermer = () => { if (lot.length) parts.push({ texte: lot.join('\n'), ctx }); lot = []; n = 0 }
  const lignes = texte.split('\n').flatMap((l) => { const m = []; while (l.length > MAX) { const c = l.lastIndexOf(' ', MAX); m.push(l.slice(0, c)); l = l.slice(c + 1) } return [...m, l] })
  for (const l of lignes) {
    const tab = l.startsWith('| ')
    if (tab && !dans) entete = l
    dans = tab
    if (n + l.length > MAX && lot.length) { fermer(); ctx = [titre, sous].filter(Boolean).join(' / '); if (tab && entete !== l) { lot.push(entete); n += entete.length } }
    if (/^[IVX]+ ?(bis|ter)?[ .\-–]/.test(l)) { titre = l.slice(0, 160); sous = '' } else if (/^[A-H] ?[.\-–)]/.test(l)) sous = l.slice(0, 160)
    lot.push(l); n += l.length + 1
  }
  fermer(); return parts
}
const base = { source_document: TITRE, source_editeur: 'Direction générale des impôts (DGI)', source_type: 'code', date_publication: '2027-01-01', langue: 'fr' }
const extrait = (chapitre, sous_rubrique, page_pdf, contenu, tags) => ({ ...base, chapitre, sous_rubrique, page_pdf, contenu, nb_caracteres: contenu.length, nb_mots: contenu.trim().split(/\s+/).length, hash_contenu: sha(contenu), tags: [`CGI ${ED}`, ...tags.filter(Boolean)] })
const chunks = []
for (const a of articles) {
  const r = rubrique(a.chemin), tags = [...r.sigles, r.sigles.length ? null : r.nom, a.modifie_par_lf_2027 || a.nouveau_lf_2027 ? 'LF 2027' : null]
  const tete = `${TITRE}, article ${a.numero}`
  if (a.abroge) { chunks.push(extrait(`Article ${a.numero}`, `${r.nom} — Article abrogé`, a.page_debut, `${tete} : article abrogé. Il ne s'applique plus.`, tags)); continue }
  const parts = decouper(a.texte), e = a.date_effet_lf_2027
  parts.forEach((p, i) => {
    const page = Math.min(a.page_fin, a.page_debut + Math.floor((i / parts.length) * (a.page_fin - a.page_debut + 1)))
    const effet = e ? `\nDate d’effet des changements de la loi de finances 2027 : ${i === 0 || e.length < 260 ? e : 'voir la première partie de cet article'}.` : ''
    const suite = p.ctx ? `\nSuite de : ${p.ctx}` : ''
    chunks.push(extrait(`Article ${a.numero}`, `${r.nom} — ${a.titre}`, page, `${tete}${parts.length > 1 ? `, partie ${i + 1} sur ${parts.length}` : ''} (${a.titre}). ${r.nom}.${effet}${suite}\n${p.texte}`, tags))
  })
}
// Annexes : dispositions des lois de finances depuis 2008, décrets et arrêtés, taux de change et d'intérêt.
// Le tableau des coefficients de réévaluation foncière est laissé de côté : le fichier source a perdu la colonne des années.
const EXCLUS = /coefficients de réévaluation/i
const propre = (t) => t.replace(/ ?-{4,}[- ]*/g, ' : ').replace(/^-(?=\d|Euro)/, '').trim()
for (const [cle, nom] of [['dispositions_lois_de_finances_2008_2027', 'Dispositions des lois de finances'], ['textes_reglementaires', 'Texte réglementaire'], ['tableaux', 'Tableau annexe']]) {
  for (const x of annexes[cle]) {
    if (EXCLUS.test(x.intitule)) continue
    const lignes = []; let annee = ''
    for (const b of x.contenu) {
      if (b.type === 'tableau') for (const l of b.lignes) { if (cle === 'tableaux' && l[0]) annee = l[0]; lignes.push('| ' + (cle === 'tableaux' ? [annee, ...l.slice(1)] : l).map(propre).join(' | ') + ' |') }
      else if (!/^(CODE G[ÉE]N[ÉE]RAL DES IMP[ÔO]TS|\d{1,3})$/.test(b.texte.trim())) lignes.push(b.texte)
    }
    const parts = decouper([...new Set(cle === 'tableaux' ? lignes : [])].join('\n') || lignes.join('\n')), titre = x.intitule.replace(/\s+/g, ' ').trim()
    parts.forEach((p, i) => chunks.push(extrait(nom, titre.slice(0, 300), x.contenu.find((b) => p.texte.includes(b.texte || '\u0000'))?.page || x.page_debut, `${TITRE}, annexe${parts.length > 1 ? `, partie ${i + 1} sur ${parts.length}` : ''} : ${titre}.\n${p.texte}`, ['Annexe', nom])))
  }
}
if (new Set(chunks.map((c) => c.hash_contenu)).size !== chunks.length) throw new Error('Extraits en double')
const source = { titre: TITRE, editeur: base.source_editeur, type_document: 'code', domaine: ['fiscal'], date_publication: base.date_publication, langue: 'fr', version: `Édition ${ED}`, statut: 'en_vigueur', url_source: null, nb_pages: Math.max(...annexes.tableaux.map((t) => t.page_debut)), hash_fichier: doc.sha256_source,
  metadata: { edition: ED, entree_en_vigueur: doc.applicable_a_compter_du, loi_finances: doc.loi_finances, bulletin_officiel: doc.bulletin_officiel, empreinte: sha(chunks.map((c) => c.hash_contenu).join('')), note: 'Texte établi d’après la source officielle. Seule la publication originale fait foi. Tableau des coefficients de réévaluation foncière non repris.' } }
writeFileSync(new URL(`data/cgi${ED}_supabase.json`, racine), JSON.stringify({ source, chunks }, null, 1))
console.log(`${articles.length} articles, ${chunks.length} extraits, le plus long : ${Math.max(...chunks.map((c) => c.contenu.length))} caractères.`)
