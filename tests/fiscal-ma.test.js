/* Barèmes communs. Lancer : node tests/fiscal-ma.test.js */
const assert = require('assert'), fs = require('fs'), path = require('path'), F = require('../lib/fiscal-ma.js');
const eq = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} ≠ ${b}`);
// 2026 et 2027 : bornes de chaque tranche, et accord avec la méthode rapide (revenu × taux − somme à déduire)
[[40000, 0], [60000, 2000], [80000, 6000], [100000, 12000], [180000, 39200], [300000, 83600]].forEach(([r, i]) => eq(F.ir(r, 2026).total, i));
[[60000, 0], [80000, 2000], [100000, 6000], [180000, 33200], [300000, 77600]].forEach(([r, i]) => eq(F.ir(r, 2027).total, i));
assert.deepStrictEqual(F.tranches(2027).map(t => t.deduire), [0, 6000, 14000, 28000, 33400]);
assert.deepStrictEqual(F.tranches(2026).map(t => t.deduire), [0, 4000, 10000, 18000, 22000, 27400]);
for (const a of [2026, 2027, 2028, 2029, 2030, 2031]) for (let r = 0; r < 400000; r += 1234.5) { const t = F.tranches(a).find(x => r <= x.max); eq(F.ir(r, a).total, Math.max(0, r * t.taux / 100 - t.deduire)); }
// charges de famille : retirées de l'impôt, plafonnées, jamais négatives
assert.strictEqual(F.famille(2, 2026), 1200); assert.strictEqual(F.famille(9, 2026), 3600); assert.strictEqual(F.famille(9, 2027), 4200);
eq(F.irDu(180000, 2, 2026), 38000); assert.strictEqual(F.irDu(41000, 6, 2026), 0);
// frais professionnels
eq(F.fraisPro(78000, 2026), 27300); eq(F.fraisPro(96000, 2026), 24000); eq(F.fraisPro(300000, 2026), 35000); eq(F.fraisPro(60000, 2027), 27000); eq(F.fraisPro(96000, 2027), 35000);
// impôt sur les sociétés
eq(F.is(3e6), 600000); eq(F.is(99999999), 19999999.8); eq(F.is(1e8), 35e6); assert.strictEqual(F.is(-5), 0);
// CNSS : 6,74 % et 21,09 % sous le plafond ; seule une partie est plafonnée au-dessus
eq(F.cnss(5000).salarie.total, 337); eq(F.cnss(5000).patronal.total, 1054.5); eq(F.cnss(10000).salarie.total, 494.8); eq(F.cnss(10000).patronal.total, 1749.8);
assert.strictEqual(F.anneeValide(2024), 2026); assert.strictEqual(F.anneeValide(2035), 2031);
// aucune page ne garde les anciens calculs
const lire = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
for (const f of ['simulateur_fiscal.html', 'simulateur_charges_sociales.html', 'business_plans_et_bilans.html', 'couts_installation.html']) assert.ok(lire(f).includes('lib/fiscal-ma.js'), f);
assert.ok(!/300000 ?\* ?0\.10/.test(lire('business_plans_et_bilans.html'))); assert.ok(!/0\.38|24400|psl_sal/.test(lire('simulateur_charges_sociales.html')));
assert.ok(!/taux: 0\.31|14\.81/.test(lire('lib/rag_data.js')));
console.log('fiscal-ma.js : tous les tests passent');
// Barèmes 2028 à 2031 : art. 247-XXXXVII et 73-I du CGI, loi de finances 2027
[[2028, 300000, 66000], [2029, 300000, 56000], [2030, 300000, 49000], [2031, 300000, 39000], [2031, 600000, 109000]].forEach(([a, r, i]) => eq(F.ir(r, a).total, i));
// Taux d'impôt sur les sociétés à 40 % : ciment sans seuil, hydrocarbures dès 100 M MAD
eq(F.is(1e6, 'ciment'), 400000); eq(F.is(99e6, 'hydrocarbures'), 19.8e6); eq(F.is(100e6, 'hydrocarbures'), 40e6); eq(F.is(100e6), 35e6);
