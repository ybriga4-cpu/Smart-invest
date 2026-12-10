/* Tests unitaires de api/_lib/demandes.js (faux pool, sans base). Lancer : node tests/demandes.test.js */
const assert = require('assert');
const D = require('../api/_lib/demandes');
const calls = [];
const row = { id: '11111111-1111-4111-8111-111111111111', statut: 'nouvelle', historique: [{ statut: 'nouvelle' }] };
const pool = { query: async (sql, p) => { calls.push({ sql, p }); if (/nextval/.test(sql)) return { rows: [{ n: 7 }] }; if (/^select \* /.test(sql)) return { rows: [row] }; if (/group by statut/.test(sql)) return { rows: [{ statut: 'nouvelle', n: 1 }] }; if (/count\(\*\)/.test(sql)) return { rows: [{ n: 1 }] }; return { rows: [{ ...row, reference: 'X' }] }; } };
(async () => {
  assert.strictEqual(await D.nextReference(pool, new Date('2026-12-10')), 'SI-2026-00007');
  // diagnostic : liste blanche + bornes
  const sd = D.sanitizeDiagnostic({ score: 999, pack_recommande: 'hack', reponses: { m1: 3, m2: 9, evil: 1 }, points_faibles: ['a', 'b', 'c', 'd', 'e', 'f', 'g'], extra: '<script>' });
  assert.strictEqual(sd.score, 100); assert.strictEqual(sd.pack_recommande, null); assert.deepStrictEqual(sd.reponses, { m1: 3 }); assert.strictEqual(sd.points_faibles.length, 6); assert.ok(!('extra' in sd));
  assert.strictEqual(D.sanitizeDiagnostic('x'), null); assert.strictEqual(D.sanitizeDiagnostic([1]), null);
  // insertion : paramètres, e-mail en minuscules, source/pack invalides neutralisés
  await D.insertDemande(pool, { source: 'zzz', pack: 'zzz', nom: 'A\nB', email: 'Foo@Bar.COM', message: 'x', consentement: true });
  const ins = calls.find(c => /insert into/.test(c.sql)); assert.strictEqual(ins.p[1], 'prestations'); assert.strictEqual(ins.p[2], null); assert.strictEqual(ins.p[6], 'A B'); assert.strictEqual(ins.p[7], 'foo@bar.com'); assert.ok(ins.p[15]);
  assert.ok(!/Foo|zzz/.test(ins.sql), 'aucune valeur dans le SQL');
  // liste : filtres paramétrés, jamais interpolés
  calls.length = 0; await D.listDemandes(pool, { statut: 'nouvelle', q: "x'; drop table demandes;--", limit: '9999', offset: '-5' });
  const l = calls[0]; assert.ok(!/drop table/.test(l.sql)); assert.ok(/limit 200 offset 0/.test(l.sql)); assert.strictEqual(l.p[0], 'nouvelle');
  const ls = await D.listDemandes(pool, { statut: 'pirate' }); assert.ok(!/statut = /.test(calls[calls.length - 3].sql));
  assert.strictEqual(ls.counts.nouvelle, 1); assert.strictEqual(ls.counts.livree, 0);
  // mise à jour : validations
  const id = row.id;
  assert.strictEqual((await D.updateDemande(pool, 'pas-un-uuid', {}, 'a@b')).error, 'id_invalide');
  assert.strictEqual((await D.updateDemande(pool, id, { statut: 'zzz' }, 'a@b')).error, 'statut_invalide');
  assert.strictEqual((await D.updateDemande(pool, id, { prix_mad: -5 }, 'a@b')).error, 'prix_invalide');
  assert.strictEqual((await D.updateDemande(pool, id, { prix_mad: 1.5 }, 'a@b')).error, 'prix_invalide');
  assert.strictEqual((await D.updateDemande(pool, id, { livre_le: '10/12/2026' }, 'a@b')).error, 'date_invalide');
  assert.ok((await D.updateDemande(pool, id, {}, 'a@b')).inchange);
  calls.length = 0; await D.updateDemande(pool, id, { statut: 'devis_envoye', prix_mad: 7500 }, 'admin@x.ma');
  const up = calls.find(c => /^update/.test(c.sql)); const hist = JSON.parse(up.p[1]); assert.strictEqual(hist[hist.length - 1].statut, 'devis_envoye'); assert.strictEqual(hist[hist.length - 1].par, 'admin@x.ma'); assert.strictEqual(hist.length, 2);
  // administrateurs : liste vide = personne
  delete process.env.ADMIN_EMAILS; assert.strictEqual(D.isAdmin({ email: 'a@b.c' }), false);
  process.env.ADMIN_EMAILS = ' Admin@X.ma , autre@y.ma '; assert.strictEqual(D.isAdmin({ email: 'admin@x.ma' }), true); assert.strictEqual(D.isAdmin({ email: 'intrus@x.ma' }), false); assert.strictEqual(D.isAdmin(null), false);
  console.log('demandes.js : tous les tests passent');
})().catch(e => { console.error('ÉCHEC', e.message); process.exit(1); });
