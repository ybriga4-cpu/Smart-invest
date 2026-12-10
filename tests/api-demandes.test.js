/* Test de api/demandes.js : contrôle d'accès administrateur. Lancer : node tests/api-demandes.test.js (depuis la racine) */
const assert = require('assert'), Module = require('module');
let user = { id: 'u1', email: 'admin@x.ma' }, authOk = true;
const orig = Module._load;
Module._load = function (req, ...a) {
  if (req === './_lib/requireAuth') return { requireAuth: async (rq, rs) => { if (!authOk) { rs.status(401).json({ code: 'AUTH_REQUIRED' }); return null; } return { user, token: 't' }; } };
  if (req === './_lib/memory') return { getPool: () => ({ query: async (sql) => /group by statut/.test(sql) ? { rows: [] } : /count\(\*\)/.test(sql) ? { rows: [{ n: 0 }] } : { rows: [] } }) };
  return orig.call(this, req, ...a);
};
const h = require('../api/demandes.js');
const rs = () => { const r = { setHeader() {}, status(c) { r.code = c; return r; }, json(j) { r.out = j; return r; } }; return r; };
const rq = (m, query = {}, body) => ({ method: m, query, body, headers: {} });
(async () => {
  process.env.DATABASE_URL = 'x';
  delete process.env.ADMIN_EMAILS;
  let r = rs(); await h(rq('GET'), r); assert.strictEqual(r.code, 503); assert.strictEqual(r.out.code, 'ADMIN_NOT_CONFIGURED');
  process.env.ADMIN_EMAILS = 'admin@x.ma';
  user = { id: 'u2', email: 'intrus@x.ma' }; r = rs(); await h(rq('GET'), r); assert.strictEqual(r.code, 403);
  r = rs(); await h(rq('PATCH', { id: '11111111-1111-4111-8111-111111111111' }, { statut: 'livree' }), r); assert.strictEqual(r.code, 403);
  authOk = false; r = rs(); await h(rq('GET'), r); assert.strictEqual(r.code, 401); authOk = true;
  user = { id: 'u1', email: 'ADMIN@x.ma' }; r = rs(); await h(rq('GET'), r); assert.strictEqual(r.code, 200); assert.strictEqual(r.out.ok, true); assert.strictEqual(r.out.total, 0);
  r = rs(); await h(rq('GET', { id: 'pas-un-uuid' }), r); assert.strictEqual(r.code, 400);
  r = rs(); await h(rq('GET', { id: '11111111-1111-4111-8111-111111111111' }), r); assert.strictEqual(r.code, 404);
  r = rs(); await h(rq('DELETE'), r); assert.strictEqual(r.code, 405);
  console.log('api/demandes.js : contrôle d\'accès OK');
})().catch(e => { console.error('ÉCHEC', e.message); process.exit(1); });
