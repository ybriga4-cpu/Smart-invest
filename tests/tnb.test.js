// node tests/tnb.test.js — taxe sur les terrains urbains non bâtis (loi n° 47-06, art. 39 à 48 et 147)
const assert = require('node:assert'), T = require('../lib/tnb.js');
const c = o => T.calculer({ superficie: 1000, zone: 'forte', annees: 1, ...o });
assert.deepStrictEqual(c({}).annuel, [15000, 30000]);
assert.deepStrictEqual(c({ zone: 'moyenne' }).annuel, [5000, 15000]);
assert.deepStrictEqual(c({ zone: 'faible' }).annuel, [500, 2000]);
// tarif de la commune : utilisé s'il est dans la fourchette légale, bornes comprises
assert.deepStrictEqual(c({ tarif: 30 }).annuel, [30000, 30000]); assert.deepStrictEqual(c({ tarif: 15 }).annuel, [15000, 15000]);
assert.strictEqual(c({ tarif: 31 }).horsFourchette, true); assert.deepStrictEqual(c({ tarif: 31 }).annuel, [15000, 30000]);
assert.strictEqual(c({ zone: 'faible', tarif: 3 }).horsFourchette, true);
// moins de 200 DH : rien à payer
assert.deepStrictEqual(c({ zone: 'faible', superficie: 399 }).annuel, [0, 798]); assert.deepStrictEqual(c({ zone: 'faible', superficie: 400 }).annuel, [200, 800]);
// permis de construire : trois ans
let r = c({ situation: 'permis', tarif: 20, annees: 5 });
assert.deepStrictEqual([r.premiere, r.total, r.enJeu, r.anneesExonerees], [[0, 0], [40000, 40000], [60000, 60000], 3]);
assert.deepStrictEqual(c({ situation: 'permis', annees: 2 }).total, [0, 0]);
// autorisation de lotir : durée selon la superficie en hectares
assert.deepStrictEqual([20, 20.1, 100, 101, 250, 251, 400, 401].map(h => T.dureeLotir(h * 10000)), [3, 5, 5, 7, 7, 10, 10, 15]);
// exploitation : cinq fois la surface exploitée
assert.strictEqual(c({ superficie: 10000, situation: 'exploitation', exploitee: 1000 }).taxable, 5000);
assert.deepStrictEqual(c({ situation: 'exploitation', exploitee: 200 }).annuel, [0, 0]);
assert.deepStrictEqual(c({ situation: 'exploitation' }).annuel, [15000, 30000]);
// interdiction de construire ou réseaux difficiles
for (const situation of ['inconstructible', 'reseaux']) { r = c({ situation, annees: 10 }); assert.deepStrictEqual([r.total, r.enJeu], [[0, 0], [0, 0]]); }
// saisies vides ou négatives
assert.deepStrictEqual(T.calculer({}).annuel, [0, 0]); assert.deepStrictEqual(c({ superficie: -5, tarif: 'x' }).annuel, [0, 0]);
// retard de paiement
assert.strictEqual(T.retard(10000, 0), 0); assert.strictEqual(T.retard(10000, 1), 1500); assert.strictEqual(Math.round(T.retard(10000, 3)), 1600);
console.log('tnb : ok');
