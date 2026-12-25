// node --test tests/zones-primes.test.js
// La page Zones et le Guide de l'investisseur étranger suivent lib/charte.js : pas de seuil ni de taux recopiés.
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path')
const lire = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8')
const zones = lire('zones_economiques.html'), guide = lire('guide_des_investissements.html'), C = require('../lib/charte.js')

test('les deux simulateurs appellent les règles communes', () => {
  for (const s of [zones, guide]) { assert.match(s, /<script src="lib\/charte\.js"><\/script>/); assert.match(s, /SICharte\.evaluer\(/); assert.doesNotMatch(s, />=\s*50000000/) }
})
test('zones : la catégorie territoriale suit la province', () => {
  const PROVINCE = { 'zai-tanger': 'Fahs-Anjra', 'zai-kenitra': 'Kénitra', 'zai-bouknadel': 'Salé', 'zai-nouaceur': 'Nouaceur', 'zai-casa': 'Nouaceur', 'zai-settat': 'Settat', 'zai-agadir': 'Inezgane-Aït Melloul', 'pole-dakhla': 'Oued Ed-Dahab' }
  for (const [id, p] of Object.entries(PROVINCE)) {
    const m = zones.match(new RegExp("'?" + id + "'?:\\s*\\{nom:[^\\n]*terr:\\[([^\\]]+)\\]"))
    assert.ok(m, id); assert.equal(m[1].replace(/'/g, ''), C.territoireDe(p), id + ' / ' + p)
  }
})
