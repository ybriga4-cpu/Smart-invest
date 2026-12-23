// node --test tests/calcul-primes.test.js
const test = require('node:test')
const assert = require('node:assert')
const { blocCalcul, lire } = require('../api/_lib/calculPrimes')
const Q1 = "Mon entreprise investit 5 millions MAD à Fès et crée 12 emplois : quelles primes de la Charte de l'investissement puis-je viser ?"

test('lecture des montants, emplois et provinces', () => {
  const m = (s) => lire(s).montant
  assert.equal(m('5 millions MAD'), 5e6); assert.equal(m('2,5 MDH'), 2.5e6); assert.equal(m('5 000 000 DH'), 5e6)
  assert.equal(m('5.000.000 dirhams'), 5e6); assert.equal(m('8M MAD'), 8e6); assert.equal(m('1,2 milliard de dirhams'), 1.2e9)
  assert.equal(m('je crée 12 emplois'), undefined)
  assert.equal(m("j'investis 5 MDH avec un chiffre d'affaires de 30 MDH"), 5e6)
  assert.ok(Number.isNaN(m('5 MDH ou 8 MDH')))
  assert.equal(lire('15 nouveaux postes').emplois, 15)
  assert.equal(lire('à Oujda').province, 'Oujda-Angad'); assert.equal(lire('à Oujda-Angad').province, 'Oujda-Angad')
  assert.equal(lire('usine à Salé').province, 'Salé'); assert.equal(lire('les salaires').province, undefined)
  assert.ok(Number.isNaN(lire('Fès ou Meknès').province))
})
test('5 MDH, 12 emplois, Fès : 5 + 10 + 0 à 10 %', () => {
  const b = blocCalcul(Q1)
  assert.match(b, /emploi : 5 % \(palier : de 2 à 5/); assert.match(b, /de 15 % à 25 %/); assert.match(b, /750 000 MAD à 1 250 000 MAD/)
})
test('20 MDH, 20 emplois, Oujda : non admis, 30 emplois demandés', () => {
  const b = blocCalcul('Et pour 20 millions MAD et 20 emplois à Oujda ?', [Q1])
  assert.match(b, /NON ADMIS/); assert.match(b, /30 au minimum/); assert.doesNotMatch(b, /Prime à l'emploi/)
})
test('question de suite : garde les données précédentes', () => {
  assert.match(blocCalcul('Et avec 30 emplois ?', [Q1]), /5 000 000 MAD, 30 emplois.*Fès/)
  assert.match(blocCalcul('Et à Casablanca ?', [Q1]), /territoriale : 0 %/)
})
test('données manquantes ou autre sujet', () => {
  assert.match(blocCalcul('Quelles primes pour 5 MDH ?'), /non fait/)
  assert.equal(blocCalcul('Quel est le taux de TVA ?', [Q1]), '')
  assert.equal(blocCalcul("Quel est l'IS pour un bénéfice de 850 000 MAD ?"), '')
})
test('60 MDH et 20 emplois : aucun dispositif ; 60 MDH et 100 emplois : principal', () => {
  assert.match(blocCalcul('Primes pour 60 MDH et 20 emplois ?'), /PAS DE PRIME/)
  assert.match(blocCalcul('Primes pour 60 MDH et 100 emplois ?'), /principal/)
})
