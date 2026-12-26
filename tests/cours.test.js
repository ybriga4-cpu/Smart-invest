/* Cours de change du bandeau. Lancer : node tests/cours.test.js */
const assert = require('assert'), handler = require('../api/cours');
const t = Date.parse('2026-12-26T15:00:00Z'), L = (d, r, b = 'EUR') => ({ date: d, base: b, quote: 'MAD', rate: r });
const reel = [L('2026-12-23', 10.9962), L('2026-12-24', 11.0105)];
assert.deepStrictEqual(handler.lire(reel, 'EUR', t), { devise: 'EUR', cours: 11.0105, date: '2026-12-24', variation: 0.13 });
assert.deepStrictEqual(handler.lire([...reel].reverse(), 'EUR', t).date, '2026-12-24');
assert.strictEqual(handler.lire([L('2026-12-10', 11)], 'EUR', t), null);            // trop ancien
assert.strictEqual(handler.lire([L('2026-12-24', 0.09)], 'EUR', t), null);           // cours inversé
assert.strictEqual(handler.lire([L('2026-12-24', '<b>')], 'EUR', t), null);
assert.strictEqual(handler.lire({ message: 'x' }, 'EUR', t), null);
const rs = () => ({ h: {}, setHeader(k, v) { this.h[k] = v }, status(c) { this.code = c; return this }, json(b) { this.b = b; return this } });
(async () => {
  const auj = n => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10), vrai = global.fetch, err = console.error; console.error = () => {};
  global.fetch = async u => { const b = /base=(\w+)/.exec(u)[1]; assert.ok(/providers=bam/.test(u)); return { ok: true, json: async () => [L(auj(3), 10, b), L(auj(2), 10.1, b)] } };
  let r = rs(); await handler({ method: 'GET' }, r); assert.strictEqual(r.code, 200); assert.strictEqual(r.b.cours.length, 2); assert.strictEqual(r.b.cours[1].variation, 1); assert.ok(/s-maxage=10800/.test(r.h['Cache-Control']));
  global.fetch = async () => { throw new Error('coupure') }; r = rs(); await handler({ method: 'GET' }, r); assert.strictEqual(r.code, 503); assert.ok(!r.b.cours);
  r = rs(); await handler({ method: 'POST' }, r); assert.strictEqual(r.code, 405);
  global.fetch = vrai; console.error = err; console.log('cours.js : tous les tests passent');
})();
