/* Test de api/contact.js avec faux nodemailer et faux pool. Lancer : node tests/contact.test.js (depuis la racine) */
const assert = require('assert'), Module = require('module');
const sent = [], inserts = [];
const orig = Module._load;
Module._load = function (req, ...a) {
  if (req === 'nodemailer') return { createTransport: (o) => ({ sendMail: async (m) => { sent.push({ o, m }); } }) };
  if (req === './_lib/memory') return { getPool: () => ({ query: async (sql, p) => { inserts.push({ sql, p }); return /nextval/.test(sql) ? { rows: [{ n: 12 }] } : { rows: [{ id: 'x', reference: p[0] }] }; } }) };
  return orig.call(this, req, ...a);
};
process.env.MAIL_TO = 'dest@x.ma'; // lu au chargement du module, comme sur Vercel
const handler = require('../api/contact.js');
const mk = (body, ip = '1.1.1.1') => ({ method: 'POST', body, headers: { 'x-forwarded-for': ip }, socket: {} });
const rs = () => { const r = { h: {}, setHeader(k, v) { r.h[k] = v; }, status(c) { r.code = c; return r; }, json(j) { r.out = j; return r; } }; return r; };
const base = { nom: 'Test Recette', email: 'a@b.co', objet: 'Demande de prestation — Pack Faisabilité', message: 'Projet de conserverie à Agadir', consentement: true, pack: 'faisabilite', secteur: 'Agroalimentaire', montant: '2 à 10 M MAD', diagnostic: { score: 42, etape: 'explorer', reponses: { m1: 3 } }, source: 'diagnostic' };
(async () => {
  // 1) sans aucune variable : 503, rien enregistré
  for (const k of ['SMTP_USER', 'SMTP_PASS', 'GMAIL_USER', 'GMAIL_APP_PASSWORD', 'DATABASE_URL']) delete process.env[k];
  let r = rs(); await handler(mk(base, '2.2.2.2'), r); assert.strictEqual(r.code, 503);
  // 2) variables Gmail (celles de Vercel) + base : enregistre, envoie, renvoie la référence
  process.env.GMAIL_USER = 'equipe@gmail.com'; process.env.GMAIL_APP_PASSWORD = 'pw'; process.env.DATABASE_URL = 'postgres://x'; process.env.MAIL_TO = 'dest@x.ma';
  r = rs(); await handler(mk(base, '3.3.3.3'), r);
  assert.strictEqual(r.code, 200); assert.strictEqual(r.out.reference, 'SI-' + new Date().getUTCFullYear() + '-00012');
  assert.strictEqual(sent.length, 1); assert.strictEqual(sent[0].o.auth.user, 'equipe@gmail.com'); assert.strictEqual(sent[0].m.to, 'dest@x.ma');
  assert.ok(/\[SI-/.test(sent[0].m.subject)); assert.ok(/42\/100/.test(sent[0].m.text)); assert.ok(/Pack : faisabilite/.test(sent[0].m.text));
  const ins = inserts.find(i => /insert into/.test(i.sql)); assert.strictEqual(ins.p[1], 'diagnostic'); assert.strictEqual(ins.p[2], 'faisabilite');
  // 3) contact simple (sans pack) : pas d'enregistrement, réponse inchangée {ok:true}
  inserts.length = 0; r = rs(); await handler(mk({ ...base, pack: '', diagnostic: null }, '4.4.4.4'), r);
  assert.strictEqual(r.code, 200); assert.deepStrictEqual(r.out, { ok: true }); assert.ok(!inserts.some(i => /insert into/.test(i.sql)));
  // 3 bis) commande d'étude hôtelière : scénario joint à l'e-mail et enregistré, rien de joint sinon
  assert.ok(!sent[sent.length - 1].m.attachments); inserts.length = 0; r = rs(); await handler(mk({ ...base, pack: '', diagnostic: null, suivi: true, hotel: { ch: 80, st: '5', piscine: true } }, '4.4.4.5'), r);
  assert.strictEqual(r.code, 200); const pj = sent[sent.length - 1].m.attachments; assert.strictEqual(pj.length, 1); assert.ok(/^etude-hotel-SI-.*\.json$/.test(pj[0].filename)); assert.strictEqual(JSON.parse(pj[0].content)[0].v.ch, '80');
  assert.strictEqual(JSON.parse(inserts.find(i => /insert into/.test(i.sql)).p[13]).type, 'etude-hotel');
  // 4) base en panne : l'e-mail part quand même
  Module._load = function (req, ...a) { if (req === 'nodemailer') return { createTransport: () => ({ sendMail: async (m) => { sent.push({ m }); } }) }; if (req === './_lib/memory') return { getPool: () => ({ query: async () => { throw new Error('db down'); } }) }; return orig.call(this, req, ...a); };
  delete require.cache[require.resolve('../api/contact.js')]; const h2 = require('../api/contact.js');
  r = rs(); const n = sent.length; await h2(mk(base, '5.5.5.5'), r); assert.strictEqual(r.code, 200); assert.deepStrictEqual(r.out, { ok: true }); assert.strictEqual(sent.length, n + 1);
  // 5) champ piège et validation
  r = rs(); await handler(mk({ ...base, website: 'bot' }, '6.6.6.6'), r); assert.strictEqual(r.code, 200); r = rs(); await handler(mk({ ...base, email: 'nope' }, '7.7.7.7'), r); assert.strictEqual(r.code, 400);
  console.log('contact.js : tous les tests passent');
})().catch(e => { console.error('ÉCHEC', e.stack.split('\n').slice(0, 6).join(' | ')); process.exit(1); });
