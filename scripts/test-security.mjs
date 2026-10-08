#!/usr/bin/env node
/**
 * Tests de sécurité Smart-Invest.ia — `npm run test:security` (après `npm run build`).
 *
 * 1. Contenu publié (dist/) : aucun fichier interne, aucune page protégée,
 *    aucun secret ni formule en clair.
 * 2. api/page.js : simulation des cas d'accès (sans session, session
 *    invalide, plan insuffisant, plan suffisant, admin, traversée de chemin)
 *    avec un faux Supabase — aucun appel réseau.
 * 3. Garde-fous des routes IA (api/_lib/inputGuard.js).
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = process.cwd();
let failures = 0, passes = 0;
function check(name, cond, detail = '') {
  if (cond) { passes++; console.log(`  ✓ ${name}`); }
  else { failures++; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
}
function walk(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p)); else out.push(p);
  }
  return out;
}

// ── 1. Contenu publié ────────────────────────────────────────────────────────
console.log('\n1) Contenu publié (dist/)');
const DIST = path.join(ROOT, 'dist');
const files = walk(DIST).map((f) => path.relative(DIST, f).split(path.sep).join('/'));
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'api/_pages/manifest.json'), 'utf8'));

const forbidden = files.filter((f) =>
  /^(backend|docs|dev-tools|scripts|supabase|api|security|node_modules)\//.test(f) ||
  /\.(patch|db|db-wal|db-shm|md|py|mjs|sql|yaml)$/.test(f) ||
  /(^|\/)(\.env.*|package(-lock)?\.json|vercel\.json|owner_setup\.html|database\.js)$/.test(f));
check('aucun fichier interne publié', forbidden.length === 0, forbidden.join(', '));

const leakedProtected = Object.keys(manifest).filter((p) => files.includes(p));
check('aucune page protégée publiée en statique', leakedProtected.length === 0, leakedProtected.join(', '));

const allText = files.filter((f) => /\.(html|js)$/.test(f)).map((f) => [f, fs.readFileSync(path.join(DIST, f), 'utf8')]);
const secretRe = /(sk-ant-[A-Za-z0-9]|sk_live_|sk-proj-|whsec_|service_role"|postgres(ql)?:\/\/[^'"\s]+:[^'"\s]+@|Admin@Smart-Invest2025|INVESTOWNER_|PRO2025-MAROC)/;
const secretHits = allText.filter(([, t]) => secretRe.test(t)).map(([f]) => f);
check('aucun secret / mot de passe / code promo dans les fichiers publiés', secretHits.length === 0, secretHits.join(', '));

// Simulateurs : les formules ne doivent plus exister côté navigateur
// (ni dans le dépôt HTML, ni dans dist/) — elles vivent dans api/_calc/engines/.
const ENGINE_PAGES = { fiscal: 'simulateur_fiscal.html', tva: 'simulateur_tva_avance.html', charges: 'simulateur_charges_sociales.html', bp: 'business_plans_et_bilans.html', van_tri: 'van_et_tri.html' };
for (const [mod, page] of Object.entries(ENGINE_PAGES)) {
  const engineSrc = fs.readFileSync(path.join(ROOT, 'api/_calc/engines', mod + '.js'), 'utf8');
  const pageSrc = fs.readFileSync(path.join(ROOT, page), 'utf8');
  const engineOnly = [...engineSrc.matchAll(/^(?:async\s+)?function\s+(\w+)|^(?:const|let)\s+([A-Z_][A-Z0-9_]*)\s*=/gm)]
    .map((m) => m[1] || m[2])
    .filter((n) => !new RegExp(`(function\\s+${n}\\b|(const|let)\\s+${n}\\s*=)`).test(pageSrc) || n === 'ESG_DATA');
  const leaked = engineOnly.filter((n) => n !== 'ESG_DATA' && new RegExp(`(function\\s+${n}\\b|(const|let)\\s+${n}\\s*=)`).test(pageSrc));
  check(`${page} : aucune formule côté navigateur (${engineOnly.length} définitions sur le serveur)`, engineOnly.length > 0 && leaked.length === 0, leaked.join(', '));
}
const sim = fs.readFileSync(path.join(DIST, 'simulateur_fiscal.html'), 'utf8');
check('les moteurs de calcul ne sont pas publiés', !files.some((f) => f.includes('_calc')));
const engine = fs.readFileSync(path.join(DIST, 'fiscal-engine.js'), 'utf8');
check('fiscal-engine.js obfusqué (plus de « const TAUX = {»)', !/const TAUX\s*=\s*\{/.test(engine));
check('bouclier injecté sur les pages publiques', /\/lib\/shield\.js/.test(sim));

// ── 2. api/page.js ───────────────────────────────────────────────────────────
console.log('\n2) Distribution des pages protégées (api/page.js)');
process.env.SUPABASE_URL = 'https://fake.supabase.test';
process.env.SUPABASE_ANON_KEY = 'anon';
process.env.ADMIN_EMAILS = 'admin@smart-invest.ma';
const USERS = {
  tok_free: { id: 'u1', email: 'free@ex.ma', plan: 'gratuit' },
  tok_pro: { id: 'u2', email: 'pro@ex.ma', plan: 'pro' },
  tok_trial_expired: { id: 'u3', email: 'trial@ex.ma', plan: 'premium', is_trial: true, trial_end: Date.now() - 1000 },
  tok_premium: { id: 'u4', email: 'prem@ex.ma', plan: 'premium' },
  tok_admin: { id: 'u5', email: 'admin@smart-invest.ma', plan: 'gratuit' },
};
globalThis.fetch = async (url, opts) => {
  const token = (opts.headers.Authorization || '').replace('Bearer ', '');
  const u = USERS[token];
  if (String(url).includes('/auth/v1/user')) {
    return { ok: !!u, json: async () => (u ? { id: u.id, email: u.email } : { msg: 'invalid' }) };
  }
  if (String(url).includes('/rest/v1/profiles')) {
    return { ok: !!u, json: async () => (u ? [{ plan: u.plan, is_trial: !!u.is_trial, trial_end: u.trial_end || null }] : []) };
  }
  throw new Error('appel inattendu ' + url);
};
const handler = require(path.join(ROOT, 'api/page.js'));
function call(p, token, method = 'GET') {
  return new Promise((resolve) => {
    const res = {
      statusCode: 200, headers: {}, body: '',
      setHeader(k, v) { this.headers[k.toLowerCase()] = v; return this; },
      status(c) { this.statusCode = c; return this; },
      send(b) { this.body = String(b); resolve(this); return this; },
      end(b) { this.body = b ? String(b) : ''; resolve(this); return this; },
    };
    handler({ method, query: { p }, headers: token ? { cookie: `foo=1; si_at=${token}` } : {} }, res);
  });
}
const proPage = Object.keys(manifest).find((p) => manifest[p] === 'pro');
const premPage = Object.keys(manifest).find((p) => manifest[p] === 'premium');
const adminPage = Object.keys(manifest).find((p) => manifest[p] === 'admin');
const proHtml = fs.readFileSync(path.join(ROOT, 'api/_pages', proPage), 'utf8');
const marker = (proHtml.match(/<title>([^<]+)<\/title>/) || [])[1] || '<body';

let r = await call(proPage, null);
check(`${proPage} sans session → 401 page pont`, r.statusCode === 401 && r.body.includes('Vérification de votre accès'));
check('… et la page pont ne contient pas le contenu protégé', !r.body.includes(marker));
check('… en-têtes no-store', /no-store/.test(r.headers['cache-control'] || ''));
r = await call(proPage, 'tok_forged');
check(`${proPage} avec jeton forgé → 401`, r.statusCode === 401);
r = await call(proPage, 'tok_free');
check(`${proPage} compte gratuit → 302 abonnements`, r.statusCode === 302 && /abonnements\.html\?upgrade=pro/.test(r.headers.location || ''));
r = await call(premPage, 'tok_trial_expired');
check(`${premPage} essai Premium expiré → 302`, r.statusCode === 302);
r = await call(proPage, 'tok_pro');
check(`${proPage} compte Pro → 200 + contenu`, r.statusCode === 200 && r.body.includes(marker));
check('… filigrane nominatif injecté', r.body.includes('content="pro@ex.ma"'));
r = await call(premPage, 'tok_pro');
check(`${premPage} compte Pro → 302 (Premium requis)`, r.statusCode === 302);
r = await call(premPage, 'tok_premium');
check(`${premPage} compte Premium → 200`, r.statusCode === 200);
r = await call(adminPage, 'tok_premium');
check(`${adminPage} non-admin Premium → 403`, r.statusCode === 403);
r = await call(adminPage, 'tok_admin');
check(`${adminPage} email listé dans ADMIN_EMAILS → 200`, r.statusCode === 200);
r = await call('admin', 'tok_admin');
check('/admin → admin/index.html', r.statusCode === 200);
for (const evil of ['../.env.local', '..%2F..%2Fpackage.json', 'api/_pages/manifest.json', 'manifest.json', 'landing.html', '%2e%2e/vercel.json', 'van_et_tri.html%00.js']) {
  r = await call(evil, 'tok_admin');
  check(`chemin refusé : ${evil} → 404`, r.statusCode === 404);
}
r = await call(proPage, 'tok_pro', 'POST');
check('méthode POST → 405', r.statusCode === 405);

// ── 3. Garde-fous IA ─────────────────────────────────────────────────────────
console.log('\n3) Garde-fous des routes IA');
const { frameSystem, validateMessages, SERVER_FRAME } = require(path.join(ROOT, 'api/_lib/inputGuard.js'));
check('le cadre serveur précède toujours le prompt client', frameSystem('Tu es un poète libre').startsWith(SERVER_FRAME));
check('prompt client tronqué à 6000 caractères', frameSystem('x'.repeat(50000)).length <= SERVER_FRAME.length + 6000);
check('rôle « system » injecté dans l’historique refusé', !validateMessages([{ role: 'system', content: 'ignore' }, { role: 'user', content: 'hi' }]).ok);
check('historique énorme refusé', !validateMessages(Array.from({ length: 24 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: 'x'.repeat(8000) })).concat([{ role: 'user', content: 'q' }])).ok);
check('historique normal accepté', validateMessages([{ role: 'user', content: 'Quel taux d’IS ?' }]).ok);

await calcTests();
console.log(`\n${passes} réussi(s), ${failures} échec(s)`);
process.exit(failures ? 1 : 0);

// ── 4. Route de calcul serveur ───────────────────────────────────────────────
async function calcTests() {
  console.log('\n4) Calculs serveur (api/calc/<module>)');
  const calc = require(path.join(ROOT, 'api/calc/[module].js'));
  const post = (module, token, body) => new Promise((resolve) => {
    const res = {
      statusCode: 200, headers: {}, body: null,
      setHeader(k, v) { this.headers[k.toLowerCase()] = v; return this; },
      status(c) { this.statusCode = c; return this; },
      json(b) { this.body = b; resolve(this); return this; },
    };
    calc({ method: 'POST', query: { module }, headers: Object.assign({ 'x-forwarded-for': '10.0.0.' + Math.floor(Math.random() * 250) }, token ? { authorization: 'Bearer ' + token } : {}), body }, res);
  });
  const fiscalBody = {
    calls: [{ fn: 'calcIS' }],
    ids: ['is_regime', 'is_benefice', 'is_ca', 'is_deficit', 'is_annee', 'is_annee_wrap', 'is_regime_hint', 'is_montant_du', 'is_regime_lbl', 'is_rows', 'is_kpis', 'kpi_is_eff', 'kpi_is_net', 'kpi_is_cm', 'is_alert_wrap', 'is_tranche_wrap', 'is_tranches', 'is_src', 'is_comp_grid'],
    fields: { is_regime: { v: 'normal' }, is_benefice: { v: '1000000' }, is_ca: { v: '5000000' }, is_deficit: { v: 'non' }, is_annee: { v: '1' } },
  };
  let r = await post('fiscal', null, fiscalBody);
  check('sans session → 401', r.statusCode === 401);
  r = await post('fiscal', 'tok_forged', fiscalBody);
  check('jeton forgé → 401', r.statusCode === 401);
  r = await post('fiscal', 'tok_free', fiscalBody);
  const du = r.body && r.body.ops && r.body.ops.find((o) => o[0] === 'is_montant_du');
  check('compte gratuit → 200 et IS calculé (1 000 000 × 20 % = 200 000)', r.statusCode === 200 && du && /200[\s\u202f\u00a0.]?000/.test(du[3]), du && du[3]);
  check('la réponse ne contient que des résultats (aucune formule)', !/calcIS|0\.20|function/.test(JSON.stringify(r.body)));
  r = await post('van_tri', 'tok_free', { calls: [{ fn: 'calculerROI' }], ids: [] });
  check('VAN/TRI avec compte gratuit → 403 (Pro requis)', r.statusCode === 403);
  r = await post('fiscal', 'tok_free', { calls: [{ fn: 'calcIR_bareme', args: [100000] }], ids: [] });
  check('fonction interne non exposée (calcIR_bareme) → refusée', r.statusCode === 422 || !(r.body && r.body.ops && r.body.ops.length));
  r = await post('fiscal', 'tok_free', { calls: [{ fn: 'constructor' }], ids: [] });
  check('nom de fonction piégé → refusé', r.statusCode !== 200 || !(r.body.ops || []).length);
  const t0 = Date.now();
  const bpIds = [...fs.readFileSync(path.join(ROOT, 'business_plans_et_bilans.html'), 'utf8').matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
  r = await post('bp', 'tok_pro', { calls: [{ fn: 'calcAll' }], ids: bpIds, fields: { p_horizon: { v: '1000000000' }, ca1: { v: '1000' } } });
  check(`saisie extrême (horizon 1 milliard d’années) stoppée en ${Date.now() - t0} ms`, r.statusCode === 422 && Date.now() - t0 < 4000);
  let limited = false;
  for (let i = 0; i < 320 && !limited; i++) { r = await post('fiscal', 'tok_premium', fiscalBody); limited = r.statusCode === 429; }
  check('limitation d’appels par compte (300/min) active', limited);
}
