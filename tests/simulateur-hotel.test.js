// node --test tests/simulateur-hotel.test.js
// Exécute le moteur de simulateur_equipement_hotelier.html (données + calcul), sans navigateur.
const test = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm')
const html = fs.readFileSync(path.join(__dirname, '..', 'simulateur_equipement_hotelier.html'), 'utf8')
const js = html.match(/<script>\n([\s\S]*?)\n<\/script>/)[1]
const code = js.slice(0, js.indexOf('// ====================== RENDU ZONE')).replace(/^[\s\S]*?(?=const STD = )/, '') +
  js.slice(js.indexOf('const clone = o =>'), js.indexOf('// évaluation d')) + js.slice(js.indexOf('// ====================== CONTRÔLE'), js.indexOf('function renderNorm'))
const lit = {}
vm.runInNewContext(code + `;Object.assign(sortie,{STD,ITEMS,CAT0,LOTS,NORMES,PRICE,APRICE,TECH,inpFrom,bases,costs,plan,cleanSnap,setGlobals,controles,COMPL,LOTK,OV,setST:v=>{ST=v},setSP:v=>{SPROG=v}})`, { sortie: lit, document: {}, console })
const { STD, ITEMS, CAT0, LOTS, inpFrom, bases, costs, plan, cleanSnap, setGlobals, controles, COMPL, LOTK } = lit

const form = (st, plus) => Object.assign({ ch: 150, pers: 2.5, occ: STD[st].occ, par: STD[st].par, lits: STD[st].lits, banq: STD[st].banq, suites: STD[st].suites, emp: STD[st].emp, budget: '', fx: 9.8, fxe: 10.8, hon: 3,
  mode: 'mixte', niv: 3, jst: 60, occp: 95, cext: 0, evtp: 50, pisc: true, spa: true, kids: true, provIn: true, impOn: true, poseOn: true, exo: false, pk: true, norm: true },
  Object.fromEntries(COMPL.concat(LOTK).map(k => [k, true])), plus)
const proche = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m || ''} ${a} au lieu de ${b}`)

test('référentiel : identifiants uniques, prix, lot et paramètres d’import pour chaque article', () => {
  assert.equal(new Set(ITEMS.map(i => i.id)).size, ITEMS.length)
  for (const i of ITEMS) {
    assert.ok(LOTS[i.lot], i.id + ' sans lot'); assert.ok(CAT0[i.cat], i.id + ' sans paramètres d’import')
    assert.ok(i.p4 > 0 || /surfaces\)$/.test(i.art), i.id + ' sans prix')
    if (lit.APRICE[i.art]) assert.equal(lit.APRICE[i.art].length, i.det.length, i.id)
  }
})
test('un scénario v3.1 garde son coût, hors double compte des rideaux corrigé en v3.2', () => {
  // formulaire tel que la v3.1 l'enregistrait : aucune des options de la v3.2. Référence mesurée sur la v3.1 : 62 278 085 MAD
  const v = { ch: '150', pers: '2.5', occ: '70', par: '4', lits: '1.3', banq: '0.6', suites: '7', budget: '', fx: '9.80', fxe: '10.80', hon: '3', mode: 'mixte', pisc: true, spa: true, kids: true, provIn: true, impOn: true, poseOn: true, exo: false }
  const s = cleanSnap({ st: '4', v, sprog: { on: false, rows: [{}] } }); setGlobals(s)
  const c = costs(inpFrom(s.v), '4'), t = c.rows.find(x => /^Tissus/.test(x.it.art))
  proche(c.tot - t.c, 62278085 - 505785, 5)
})
test('les saisies repérées par rang (v3 et v3.1) retrouvent leur article', () => {
  const v = form('4'), rang = (sprog, id) => Object.keys(cleanSnap({ st: '4', v, sprog, ov: { ratio: { [id]: 9 } } }).ov.ratio)[0]
  assert.equal(rang({ rows: [{}] }, 40), 'A2:Mobilier de salon de suite'); assert.equal(rang(undefined, 40), 'B:Moquettes et tapis de couloirs')
  assert.equal(rang({ rows: [{}] }, 174), 'G:Outillage de maintenance'); assert.equal(rang(undefined, 153), 'G:Outillage de maintenance')
})
test('la somme des lots cochés donne le total, et chaque lot se retire', () => {
  for (const st of ['3', '4', '5']) {
    const tout = costs(inpFrom(form(st)), st).tot, seul = LOTK.map(k => costs(inpFrom(form(st, Object.fromEntries(LOTK.map(x => [x, x === k])))), st).tot)
    proche(seul.reduce((a, b) => a + b, 0), tout, 1, st); assert.ok(seul.every(x => x > 0))
  }
  assert.equal(costs(inpFrom(form('4', Object.fromEntries(LOTK.map(x => [x, false])))), '4').tot, 0)
})
test('décomposition : fourniture + import + pose + honoraires = coût rendu', () => {
  const c = costs(inpFrom(form('4', { fx: 10.2, fxe: 11.3 })), '4'), k = c.comp
  proche(k.four + k.fret + k.di + k.tr + k.pose + k.hon, c.tot, 1)
})
test('chaque poste complémentaire ajoute un coût', () => {
  const t = costs(inpFrom(form('4')), '4').tot
  for (const k of COMPL) assert.ok(costs(inpFrom(form('4', { [k]: false })), '4').tot < t, k)
})
test('jour de pointe : plus de repas que sur l’occupation moyenne', () => {
  const m = bases(inpFrom(form('4', { pk: false })), '4').B, p = bases(inpFrom(form('4')), '4').B, e = bases(inpFrom(form('4', { cext: 100 })), '4').B
  assert.ok(p.REPAS > m.REPAS); proche(e.REPAS - p.REPAS, 100, 0.01)
})
test('minimums obligatoires atteints quand l’option est cochée, signalés sinon', () => {
  for (const st of ['3', '4', '5']) for (const ch of [11, 30, 150, 400]) { lit.setST(st)
    const I = inpFrom(form(st, { ch })), ko = controles(plan(I, st), I).filter(c => !c.info && !c.ok && !c.pts)
    assert.deepEqual(ko.map(c => c.l), [], st + ' étoiles, ' + ch + ' chambres') }
  lit.setST('4'); const I = inpFrom(form('4', { ch: 20, norm: false, asc: false }))
  assert.ok(controles(plan(I, '4'), I).some(c => !c.ok && c.l === 'Accueil')); assert.ok(controles(plan(I, '4'), I).some(c => !c.ok && /^Ascenseur/.test(c.l)))
})
test('ajustement au budget : la prévision respecte le montant disponible', () => {
  for (const mode of ['mixte', 'gamme']) for (const f of [0.7, 0.9, 1.1]) { const b = 80e6 * f, P = plan(inpFrom(form('4', { budget: b, mode })), '4')
    assert.ok(P.adj.tot <= P.info.avail * 1.01, `${mode} ${f} : ${P.adj.tot} > ${P.info.avail}`) }
})
test('fichier de scénarios : contenu inconnu ou dangereux écarté', () => {
  const s = cleanSnap({ st: '4', v: { ch: '"><img src=x>', mode: 'x', zz: 1 }, ov: { ratio: { '__proto__x': 5, 0: '<b>' }, surf: { '<i>': 3 } }, risks: [{ l: 'ok', s: 'XX' }, { l: 'a', s: 'TOT', p: '<img>', i: '"' }], catp: { zz: {} }, sprog: { on: 1, rows: [{ n: '"><script>' }] } })
  assert.equal(s.v.ch, ''); assert.equal(s.v.mode, 'mixte'); assert.equal(s.v.zz, undefined); assert.deepEqual(Object.keys(s.ov.ratio), []); assert.deepEqual(Object.keys(s.ov.surf), [])
  assert.equal(s.risks.length, 1); assert.equal(s.risks[0].p, 1); assert.equal(s.risks[0].i, 0); assert.equal(s.sprog.rows[0].n, 0)
  assert.equal(cleanSnap({ st: '9', v: {} }), null)
})
