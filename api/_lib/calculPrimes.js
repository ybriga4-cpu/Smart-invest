// api/_lib/calculPrimes.js
// Le modèle se trompe dans les seuils et les divisions (constaté le 23/12/2026 : prime à l'emploi
// de 7 % au lieu de 5 %, projet refusé présenté comme admis). Le calcul est donc fait ici, avec les
// mêmes règles que le test d'éligibilité (lib/charte.js), puis donné au modèle qui n'a qu'à l'expliquer.
const { evaluer, territoireDe, PROVINCES } = require('../../lib/charte')

const MDH = 1e6
const plat = (s) => String(s || '').toLowerCase().replace(/œ/g, 'oe').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[’'`\-‐‑–]/g, ' ').replace(/[\u00a0\u202f\s]+/g, ' ')
const nombre = (s) => {
  const t = s.replace(/ /g, '')
  // 5.000.000 ou 5,000,000 : séparateurs de milliers ; 2,5 : décimale.
  return Number(/^\d{1,3}([.,]\d{3})+$/.test(t) ? t.replace(/[.,]/g, '') : t.replace(',', '.'))
}
const NOMBRE = '(\\d{1,3}(?:[ .,]\\d{3})+|\\d+(?:[.,]\\d+)?)'

const SUJET = /\bprimes?\b|charte de l investissement|subvention|eligib|\btpme\b|aides? (de l etat|a l investissement|publique)/
// Un montant précédé de ces mots n'est pas celui de l'investissement.
const AUTRE_MONTANT = /(chiffre d affaires?|\bca\b|fonds propres|apport|credit|emprunt|pret|benefice|capital|salaire|loyer|terrain)[^.;,]{0,25}$/

const RACCOURCIS = {
  oujda: 'Oujda-Angad', agadir: 'Agadir Ida-Ou-Tanane', tanger: 'Tanger-Assilah', temara: 'Skhirate-Témara',
  skhirate: 'Skhirate-Témara', dakhla: 'Oued Ed-Dahab', smara: 'Es-Semara', fnideq: "M'diq-Fnideq", 'm diq': "M'diq-Fnideq",
  inezgane: 'Inezgane-Aït Melloul', 'ait melloul': 'Inezgane-Aït Melloul', 'fahs anjra': 'Fahs-Anjra', 'ben guerir': 'Rehamna', benguerir: 'Rehamna',
}
const NOMS = [...PROVINCES.A, ...PROVINCES.B, ...PROVINCES.aucune].map((p) => [plat(p), p]).concat(Object.entries(RACCOURCIS))

function provinces(t) {
  const vues = new Set()
  // Les noms longs d'abord, puis effacés : « Oujda-Angad » ne compte qu'une fois.
  for (const [cle, nom] of [...NOMS].sort((a, b) => b[0].length - a[0].length)) {
    const re = new RegExp(`(^|[^a-z])${cle}(?![a-z])`, 'g')
    if (re.test(t)) { vues.add(nom); t = t.replace(re, ' ') }
  }
  return [...vues]
}

/** Ce que la personne a écrit. Une information citée deux fois avec des valeurs différentes est ambiguë. */
function lire(texte) {
  const t = plat(texte)
  const montants = new Set(), emplois = new Set()
  const reM = new RegExp(`${NOMBRE} ?(milliards?|millions?|mdhs?|mmad|m(?= ?(?:mad|dhs?|dirhams?))|mad|dhs?|dirhams?)(?![a-z])`, 'g')
  for (const m of t.matchAll(reM)) {
    if (AUTRE_MONTANT.test(t.slice(Math.max(0, m.index - 50), m.index))) continue
    const u = m[2]
    montants.add(nombre(m[1]) * (/^milliard/.test(u) ? 1e9 : /^(million|mdh|mmad|m$)/.test(u) ? MDH : 1))
  }
  const reE = new RegExp(`${NOMBRE} (?:nouveaux |futurs )?(?:emplois?|postes?|salaries?|employes?|embauches?|recrutements?)(?![a-z])`, 'g')
  for (const m of t.matchAll(reE)) emplois.add(nombre(m[1]))
  const p = provinces(t)
  return {
    montant: montants.size === 1 ? [...montants][0] : montants.size ? NaN : undefined,
    emplois: emplois.size === 1 ? [...emplois][0] : emplois.size ? NaN : undefined,
    province: p.length === 1 ? p[0] : p.length ? NaN : undefined,
    tourisme: /touris|hotel|\briads?\b|maison d hotes|auberge/.test(t) || undefined,
    primes: SUJET.test(t),
  }
}

// Libellé des paliers de primeEmploi (lib/charte.js) : sans lui, le modèle en invente un.
const PALIERS = {
  tpme: { 5: 'de 2 à 5 emplois stables par million', 7: 'plus de 5 et jusqu’à 10 emplois stables par million', 10: 'plus de 10 emplois stables par million' },
  principal: { 5: 'plus de 1 et jusqu’à 1,5 emploi stable par million', 7: 'plus de 1,5 et jusqu’à 3 emplois stables par million', 10: 'plus de 3 emplois stables par million' },
}

const mad = (n) => Math.round(n).toString().replace(/\B(?=(\d{3})+$)/g, ' ') + ' MAD'
const dec = (n) => String(Math.round(n * 100) / 100).replace('.', ',')

/**
 * message : question en cours ; precedentes : questions antérieures, de la plus ancienne à la plus récente.
 * Renvoie le bloc à ajouter aux consignes, ou '' si la question ne porte pas sur les primes.
 */
function blocCalcul(message, precedentes = []) {
  const suite = message.length < 160 ? [...precedentes].reverse().map(lire) : []
  const lus = [lire(message), ...suite]
  const f = {}
  for (const k of ['montant', 'emplois', 'province', 'tourisme']) f[k] = lus.map((x) => x[k]).find((v) => v !== undefined)
  // Une question de suite n'est concernée que si elle parle de primes ou change une donnée du projet.
  const change = ['montant', 'emplois', 'province'].some((k) => lus[0][k] !== undefined)
  if (!lus[0].primes && !(change && suite.some((x) => x.primes))) return ''

  const manque = []
  if (!(f.montant > 0)) manque.push('le montant total de l’investissement')
  if (!(f.emplois >= 0)) manque.push('le nombre d’emplois stables créés')
  if (manque.length) {
    return `\n\nCALCUL DES PRIMES : non fait. Il manque, ou il y a plusieurs valeurs possibles pour : ${manque.join(' ; ')}. N'annonce aucun total. Explique les règles et invite à faire le test d'éligibilité (page eligibilite).`
  }

  const province = typeof f.province === 'string' ? f.province : null
  const terr = province ? territoireDe(province) : 'inconnu'
  const r = evaluer({ montant: f.montant, emplois: f.emplois, apport: 10, ca: 'tpme', tourisme: !!f.tourisme, territoire: terr, prioritaire: 'inconnu' })
  const l = [`Projet : ${mad(f.montant)}, ${f.emplois} emplois stables, soit ${dec(r.ratio)} emploi(s) par million investi${province ? `, province : ${province}` : ', province non précisée'}.`]
  if (!r.regime) {
    l.push(`Résultat : PAS DE PRIME POSSIBLE EN L'ÉTAT. ${r.motifs.join(' ')}`)
  } else {
    l.push(`Dispositif : ${r.regime === 'tpme' ? 'TPME [décret n° 2-25-342]' : 'principal [décret n° 2-23-1]'}.`)
    if (r.manques.length) {
      l.push(`Résultat : PROJET NON ADMIS EN L'ÉTAT, donc AUCUNE prime, ni pour le territoire ni pour l'activité. ${r.manques.join(' ')}`)
      if (r.regime === 'tpme' && !f.tourisme && r.ratio >= 1) l.push('Seule exception : une activité touristique, pour laquelle 1 emploi par million suffit.')
      const c = evaluer({ montant: f.montant, emplois: r.emploisRequis, apport: 10, ca: 'tpme', tourisme: !!f.tourisme, territoire: terr, prioritaire: 'inconnu' })
      l.push(`Avec ${r.emploisRequis} emplois stables, le total irait de ${c.totalMin} % à ${c.totalMax} %, soit de ${mad(c.montantMin)} à ${mad(c.montantMax)}.`)
    } else {
      const [t0, t1] = r.primes.territoire
      l.push(`Prime à l'emploi : ${r.primes.emploi[0]} %${r.primes.emploi[0] ? ` (palier : ${PALIERS[r.regime][r.primes.emploi[0]]})` : ' (le projet n’atteint pas le premier palier)'}.`)
      l.push(`Prime territoriale : ${t0 === t1 ? t0 + ' %' : `${t0}, 10 ou ${t1} % selon la province`}.`)
      l.push(`Prime d'activité prioritaire : ${r.primes.secteur[1]} % si l'activité figure sur la liste de la région, sinon 0 %.`)
      l.push(`Total : de ${r.totalMin} % à ${r.totalMax} % (plafond 30 % compris), soit de ${mad(r.montantMin)} à ${mad(r.montantMax)} si tout le montant est retenu.`)
    }
    if (r.regime === 'tpme') l.push("Hypothèses à rappeler : 10 % de fonds propres au moins, chiffre d'affaires de 1 à 200 millions MAD (sauf entreprise de moins de trois ans), activité admise dans la région.")
  }
  return `\n\nCALCUL DES PRIMES — VÉRIFIÉ, fait par le même programme que le test d'éligibilité. Reprends ces résultats et ces chiffres tels quels, sans recalculer ni ajouter d'autre taux ; ils prévalent sur tout le reste, y compris sur tes réponses précédentes :\n- ${l.join('\n- ')}\n- Le CRI confirme l'éligibilité. Renvoie vers la page eligibilite.`
}

module.exports = { blocCalcul, lire }
