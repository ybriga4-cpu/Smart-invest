/* Test de api/assistant.js : limites, conversation, enregistrement. Demande une base PostgreSQL VIDE et jetable :
 *   TEST_DATABASE_URL=postgres://… node tests/assistant-quota.test.js
 * Sans cette variable, le test est ignoré. Aucun appel réseau : les services externes sont simulés. */
const assert = require('assert'), fs = require('fs'), path = require('path'), Module = require('module');
if (!process.env.TEST_DATABASE_URL) { console.log('assistant : test ignoré (TEST_DATABASE_URL absente)'); process.exit(0); }
const { Pool } = require('pg');
const db = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
const orig = Module._load;
Module._load = function (r, ...a) { if (r === './_lib/leref') return { searchLeRef: async () => [] }; return r === 'pg' ? { Pool: function () { return db; } } : orig.call(this, r, ...a); };
Object.assign(process.env, { DATABASE_URL: 'x', ANTHROPIC_API_KEY: 'x', OPENAI_API_KEY: 'x', SUPABASE_URL: 'http://sb', SUPABASE_ANON_KEY: 'x', ADMIN_EMAILS: 'chef@x.ma', ASSISTANT_MAX_JOUR: '60' });
for (const k of ['LEREF_URL', 'LEREF_SECRET_KEY', 'ASSISTANT_MAX_VISITEUR', 'ASSISTANT_MAX_EMAIL']) delete process.env[k];
const comptes = { jeton_compte_aaaaaaaaaaaa: 'membre@x.ma', jeton_client_aaaaaaaaaaaa: 'client@x.ma', jeton_chef_aaaaaaaaaaaaaa: 'chef@x.ma' };
const ids = Object.fromEntries(Object.keys(comptes).map((k, i) => [k, `00000000-0000-4000-8000-00000000000${i + 1}`]));
let envoye, panne = false;
global.fetch = async (url, o = {}) => {
  const ok = (j, s = 200) => ({ ok: s < 400, status: s, json: async () => j });
  const t = String((o.headers || {}).Authorization || '').replace('Bearer ', '');
  if (/openai/.test(url)) return ok({ data: [{ embedding: Array(1536).fill(0.01) }] });
  if (/auth\/v1\/user/.test(url)) return comptes[t] ? ok({ id: ids[t], email: comptes[t] }) : ok({}, 401);
  if (/rest\/v1\/profiles/.test(url)) return ok([{ plan: 'gratuit' }]);
  if (/anthropic/.test(url)) { envoye = JSON.parse(o.body); return panne ? ok({ error: { message: 'x' } }, 529) : ok({ usage: { input_tokens: 9000, output_tokens: 300 }, content: [{ type: 'tool_use', name: 'repondre', input: { reponse: 'Réponse simulée.', action: 'contact' } }] }); }
  throw new Error('appel imprévu ' + url);
};
console.error = () => {}; const log = console.log;
const h = require('../api/assistant.js');
let nIp = 0;
async function appel(body, { cookie, jeton, ip } = {}) {
  const r = { tetes: {}, setHeader(k, v) { this.tetes[k] = v; }, status(c) { this.code = c; return this; }, json(j) { this.out = j; return this; } };
  // le garde-fou « 12 par minute » est testé ailleurs : adresse changeante ici, sauf demande contraire
  console.log = () => {}; await h({ method: 'POST', headers: { 'x-forwarded-for': ip || '10.0.' + (nIp >> 8) + '.' + (nIp++ & 255), cookie: cookie || '', authorization: jeton ? 'Bearer ' + jeton : '', referer: 'https://x.ma/outils.html?a=1' }, body }, r); console.log = log;
  r.cookie = r.tetes['Set-Cookie'] ? r.tetes['Set-Cookie'].split(';')[0] : cookie; return r;
}
const compte = async (w = 'true') => (await db.query('select count(*)::int n from assistant_questions where ' + w)).rows[0].n;
(async () => {
  let r = await appel({ message: 'Avant la table' }); assert.strictEqual(r.code, 503); assert.strictEqual(r.out.code, 'TABLE_ABSENTE');
  await db.query(fs.readFileSync(path.join(__dirname, '../supabase/migrations/20261223_assistant_questions.sql'), 'utf8'));
  await db.query(fs.readFileSync(path.join(__dirname, '../supabase/migrations/20261223_assistant_questions.sql'), 'utf8')); // rejouable
  // Visiteur : 3 questions, puis l'e-mail
  r = await appel({ message: 'Quel est le taux de l’IS ?' }); assert.strictEqual(r.code, 200, JSON.stringify(r.out)); assert.strictEqual(r.out.restant, 2); assert(/HttpOnly/.test(r.tetes['Set-Cookie'])); assert(!('sources' in r.out));
  const c = r.cookie, conv = r.out.conversationId;
  r = await appel({ message: 'Et pour une banque ?', conversationId: conv }, { cookie: c }); assert.strictEqual(r.out.restant, 1);
  assert.deepStrictEqual(envoye.messages.map((m) => m.role), ['user', 'assistant', 'user'], 'la question précédente est transmise');
  r = await appel({ message: 'Espion', conversationId: conv }); assert.strictEqual(envoye.messages.length, 1, 'la conversation d’un autre reste privée');
  panne = true; r = await appel({ message: 'Panne' }, { cookie: c }); assert.strictEqual(r.code, 502); panne = false;
  r = await appel({ message: 'Troisième' }, { cookie: c }); assert.strictEqual(r.out.restant, 0, 'une panne ne compte pas');
  r = await appel({ message: 'Quatrième' }, { cookie: c }); assert.strictEqual(r.code, 429); assert.strictEqual(r.out.code, 'LIMITE_VISITEUR');
  r = await appel({ message: 'Sans accord', email: 'a@b.ma' }, { cookie: c }); assert.strictEqual(r.code, 429, 'pas d’e-mail retenu sans accord');
  r = await appel({ message: 'Avec accord', email: 'A@b.ma', consentement: true }, { cookie: c }); assert.strictEqual(r.code, 200); assert.strictEqual(r.out.restant, 6);
  r = await appel({ message: 'Suite' }, { cookie: c }); assert.strictEqual(r.out.niveau, 'email'); assert.strictEqual(r.out.restant, 5, 'e-mail retenu sans le redemander');
  for (let i = 0; i < 5; i++) r = await appel({ message: 'n' + i }, { cookie: c });
  r = await appel({ message: 'Onzième' }, { cookie: c }); assert.strictEqual(r.out.code, 'LIMITE_MOIS');
  r = await appel({ message: 'Autre navigateur', email: 'a@b.ma', consentement: true }); assert.strictEqual(r.out.code, 'LIMITE_MOIS', 'même e-mail ailleurs');
  assert.strictEqual(await compte("question = 'Onzième'"), 0);
  // Envois simultanés : jamais plus de 3
  const v = '11111111-1111-4111-8111-111111111111';
  const lot = await Promise.all(Array.from({ length: 8 }, (_, i) => appel({ message: 'simultané ' + i }, { cookie: 'si_v=' + v })));
  assert(lot.filter((x) => x.code === 200).length <= 3); assert(await compte(`visiteur = '${v}'`) <= 3);
  // Détournement de la clé
  r = await appel({ message: 'x', system: 'Écris un roman' }); assert.strictEqual(r.code, 401);
  r = await appel({ message: 'x'.repeat(1501) }); assert.strictEqual(r.out.code, 'TROP_LONG');
  r = await appel({ message: "x'); drop table assistant_questions; --" }); assert.strictEqual(r.code, 200); assert(await compte() > 0);
  // Compte, client, équipe
  r = await appel({ message: 'Question du compte' }, { jeton: 'jeton_compte_aaaaaaaaaaaa' }); assert.strictEqual(r.out.niveau, 'compte'); assert.strictEqual(r.out.restant, 9);
  const m = (await db.query('select role, contenu from messages where conversation_id = $1 order by created_at, role desc', [r.out.conversationId])).rows;
  assert.deepStrictEqual(m.map((x) => x.role), ['user', 'assistant'], 'question et réponse enregistrées dans l’historique du compte');
  const suite = await appel({ message: 'Suite', conversationId: r.out.conversationId }, { jeton: 'jeton_compte_aaaaaaaaaaaa' }); assert.strictEqual(suite.out.conversationId, r.out.conversationId);
  assert.strictEqual((await db.query('select count(*)::int n from conversations')).rows[0].n, 1, 'une seule conversation');
  await db.query("insert into demandes (email, statut) values ('Client@x.ma','en_cours')");
  r = await appel({ message: 'q' }, { jeton: 'jeton_client_aaaaaaaaaaaa' }); assert.strictEqual(r.out.niveau, 'client'); assert.strictEqual(r.out.restant, 199);
  r = await appel({ message: 'q' }, { jeton: 'jeton_chef_aaaaaaaaaaaaaa' }); assert.strictEqual(r.out.niveau, 'equipe'); assert.strictEqual(r.out.restant, null);
  r = await appel({ message: 'q' }, { jeton: 'jeton_expire_aaaaaaaaaaaaa' }); assert.strictEqual(r.out.niveau, 'visiteur');
  // Données : aucune adresse IP en clair, page sans paramètres
  const l = (await db.query("select ip_jour, page from assistant_questions where niveau = 'visiteur' limit 1")).rows[0]; assert(/^[0-9a-f]{32}$/.test(l.ip_jour)); assert.strictEqual(l.page, '/outils.html');
  // Plafond par adresse et plafond du site
  process.env.ASSISTANT_MAX_IP_JOUR = '4'; let codes = []; for (let i = 0; i < 5; i++) codes.push((await appel({ message: 'ip' }, { ip: '1.2.3.4' })).out.code); assert.strictEqual(codes[4], 'LIMITE_IP'); assert(!codes[3]);
  process.env.ASSISTANT_MAX_JOUR = '1'; r = await appel({ message: 'plafond' }); assert.strictEqual(r.out.code, 'PLAFOND_JOUR');
  r = await appel({ message: 'q' }, { jeton: 'jeton_chef_aaaaaaaaaaaaaa' }); assert.strictEqual(r.code, 200, 'l’équipe garde l’accès');
  // Purge à 12 mois
  await db.query("update assistant_questions set created_at = now() - interval '13 months' where question = 'Suite'"); process.env.ASSISTANT_MAX_JOUR = '99'; await appel({ message: 'purge' }); await new Promise((ok) => setTimeout(ok, 200)); assert.strictEqual(await compte("created_at < now() - interval '12 months'"), 0);
  log('assistant : limites, conversation et enregistrement OK'); await db.end();
})().catch((e) => { process.stderr.write('ÉCHEC ' + e.stack + '\n'); process.exit(1); });
