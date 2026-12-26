/* Commande d'étude hôtelière : scénario joint à l'e-mail. Lancer : node tests/etude-hotel.test.js */
const assert = require('assert'), fs = require('fs'), path = require('path');
const { scenarioHotel } = require('../api/_lib/etudeHotel');
const [s] = scenarioHotel({ ch: '120', st: '5', pers: 2.4, piscine: true, bar: false, sport: true, banquet: true, budget: '60000000', mode: 'gamme', exo: true, cap: { PL_SALLE: '180' },
  suites: [{ name: 'Royale', n: 4, nch: 2, pers: 4, salon: true }, { name: 'vide', n: 0 }] }, 'Hôtel Test');
assert.strictEqual(s.st, '5'); assert.strictEqual(s.v.ch, '120'); assert.strictEqual(s.v.budget, '60000000'); assert.strictEqual(s.v.mode, 'gamme'); assert.strictEqual(s.v.exo, true);
assert.strictEqual(s.v.pisc, true); assert.strictEqual(s.v.spa, false); assert.strictEqual(s.ov.surf.S_BAR, 0); assert.ok(!('S_FIT' in s.ov.surf)); assert.strictEqual(s.ov.cap.PL_SALLE, 180);
assert.strictEqual(s.sprog.on, true); assert.strictEqual(s.sprog.rows.length, 1); assert.ok(s.sprog.rows[0].salon > 0); assert.strictEqual(s.sprog.rows[0].boud, 0);
// contenu hostile : jamais de balise ni de clé inconnue
const x = scenarioHotel({ ch: 50, st: '<b>', pers: '<img>', surf: { S_CH: '"><script>', '<i>': 4 }, cap: { PL_BAR: {} }, suites: [{ name: '"><img src=x onerror=1>', n: '3', pers: 'x' }], mode: 'hack' }, '<script>');
assert.ok(!/[<>]/.test(JSON.stringify(x))); assert.strictEqual(x[0].st, '4'); assert.deepStrictEqual(Object.keys(x[0].ov.surf), []); assert.strictEqual(x[0].v.mode, 'mixte');
assert.strictEqual(scenarioHotel(null), null); assert.strictEqual(scenarioHotel({ ch: 'abc' }), null); assert.strictEqual(scenarioHotel([1]), null);
// la page publique ne contient ni prix, ni ratio, ni moteur de calcul
const page = fs.readFileSync(path.join(__dirname, '..', 'etude-equipement-hotelier.html'), 'utf8');
assert.ok(!/PRICE|APRICE|CAT0|par chambre \(MAD\)|coût estimé/i.test(page));
console.log('etudeHotel.js : tous les tests passent');
