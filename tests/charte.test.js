// node --test tests/charte.test.js
const test = require('node:test');
const assert = require('node:assert');
const { evaluer } = require('../lib/charte.js');
const base = { apport: 20, ca: 'tpme', tourisme: false, territoire: 'aucune', prioritaire: 'non' };
const ev = o => evaluer({ ...base, ...o });

test('5 MDH et 10 emplois : éligible TPME (refusé par l\'ancien outil)', () => {
  const r = ev({ montant: 5e6, emplois: 10 });
  assert.equal(r.regime, 'tpme'); assert.equal(r.verdict, 'go'); assert.equal(r.totalMin, 5);
});
test('seuils de montant 1 et 50 MDH inclus', () => {
  assert.equal(ev({ montant: 999999, emplois: 5 }).verdict, 'stop');
  assert.equal(ev({ montant: 1e6, emplois: 2 }).regime, 'tpme');
  assert.equal(ev({ montant: 50e6, emplois: 49 }).regime, 'tpme');
  assert.equal(ev({ montant: 50e6, emplois: 50 }).regime, 'principal');
  assert.equal(ev({ montant: 50000001, emplois: 49 }).verdict, 'stop');
});
test('ratio 1,5 emploi par MDH, 1 pour le tourisme', () => {
  assert.equal(ev({ montant: 8e6, emplois: 11 }).verdict, 'conditionnel');
  assert.equal(ev({ montant: 8e6, emplois: 12 }).verdict, 'go');
  assert.equal(ev({ montant: 8e6, emplois: 8, tourisme: true }).verdict, 'go');
  assert.equal(ev({ montant: 8e6, emplois: 11 }).emploisRequis, 12);
});
test('fonds propres de 10 %', () => {
  assert.equal(ev({ montant: 5e6, emplois: 10, apport: 9 }).verdict, 'conditionnel');
  assert.equal(ev({ montant: 5e6, emplois: 10, apport: 10 }).verdict, 'go');
});
test('paliers de la prime emploi TPME', () => {
  const p = n => ev({ montant: 1e6, emplois: n }).primes.emploi[0];
  assert.deepEqual([2, 5, 6, 10, 11].map(p), [5, 5, 7, 7, 10]);
  assert.equal(ev({ montant: 4e6, emplois: 7 }).primes.emploi[0], 0); // 1,75 : éligible, sans prime emploi
});
test('paliers du dispositif principal et prime sectorielle à 5 %', () => {
  const p = n => ev({ montant: 100e6, emplois: n, prioritaire: 'oui' });
  assert.deepEqual([100, 150, 300, 301].map(n => p(n).primes.emploi[0]), [0, 5, 7, 10]);
  assert.equal(p(150).primes.secteur[0], 5);
});
test('150 emplois suffisent au dispositif principal', () => {
  assert.equal(ev({ montant: 10e6, emplois: 150 }).regime, 'principal');
});
test('plafond de 30 % et fourchette quand la réponse est inconnue', () => {
  assert.equal(ev({ montant: 1e6, emplois: 11, territoire: 'B', prioritaire: 'oui' }).totalMin, 30);
  const r = ev({ montant: 5e6, emplois: 10, territoire: 'inconnu', prioritaire: 'inconnu' });
  assert.deepEqual([r.totalMin, r.totalMax, r.montantMax], [5, 30, 1500000]);
});
test('chiffre d\'affaires hors bornes', () => {
  assert.equal(ev({ montant: 5e6, emplois: 10, ca: 'grande' }).verdict, 'stop');
  assert.equal(ev({ montant: 5e6, emplois: 10, ca: 'micro' }).verdict, 'stop');
  assert.equal(ev({ montant: 5e6, emplois: 10, ca: 'nouvelle' }).verdict, 'go');
});
test('entrées vides', () => assert.equal(ev({ montant: '', emplois: '' }).verdict, 'stop'));
