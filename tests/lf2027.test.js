// Loi de finances 2027 : fichier Supabase, fiches du code des impôts et calendrier des échéances
const assert = require('assert'), fs = require('fs'), path = require('path'), { createHash } = require('crypto');
const R = path.join(__dirname, '..'), lire = f => fs.readFileSync(path.join(R, f), 'utf8');
const { source, chunks } = JSON.parse(lire('data/lf2027_supabase.json')), L = require('../lib/lf2027.js'), F = require('../lib/fiscal-ma.js');

// Fichier à importer : empreintes justes, aucun doublon, colonnes obligatoires remplies
assert.strictEqual(source.date_publication, '2026-12-11'); assert.strictEqual(source.statut, 'en_vigueur');
assert.strictEqual(new Set(chunks.map(c => c.hash_contenu)).size, chunks.length);
for (const c of chunks) {
  assert.strictEqual(createHash('sha256').update(c.contenu).digest('hex'), c.hash_contenu, c.sous_rubrique);
  assert.ok(c.source_document === source.titre && c.contenu.length === c.nb_caracteres && c.contenu.length < 8000 && c.page_pdf >= 3 && c.page_pdf <= 43 && c.tags.includes('LF 2027'), c.sous_rubrique);
}
const texte = r => chunks.filter(c => c.sous_rubrique.startsWith(r)).map(c => c.contenu).join('\n');

// Les barèmes calculés par le site sont ceux du texte officiel
const nb = t => Number(t.replace(/\./g, ''));
const lireBareme = t => { const v = []; for (const m of t.matchAll(/(\d+)% pour la tranche du revenu allant de [\d.]+ à ([\d.]+) dirhams/g)) v.push([nb(m[2]), +m[1]]); return [[nb(t.match(/jusqu'à ([\d.]+) dirhams est exonérée/)[1]), 0], ...v, [Infinity, +t.match(/(\d+)% pour le surplus/)[1]]]; };
const officiel = s => s.split('Texte officiel')[1];
const trans = officiel(texte('Article 247-XXXXVII ')).split(/\d ?– Pour la période/).slice(1);
[2027, 2028, 2029, 2030].forEach((a, i) => assert.deepStrictEqual(lireBareme(trans[i]), F.IR[a].tranches, 'barème ' + a));
assert.deepStrictEqual(lireBareme(officiel(texte('Article 73-I '))), F.IR[2031].tranches);
const ret = officiel(texte('Article 247-XXXXVIII ')); [2027, 2028, 2029, 2030].forEach(a => assert.ok(ret.includes(`${F.RETENUE[a]}% au titre de l’année ${a}`)));

// Fiches du code des impôts : tous les articles cités par l'article 7 de la loi
const liste = texte('Article 7 — ').match(/dispositions des articles (.*?) du code général/s)[1].split(/, | et /).map(x => x.replace(/-(II?I?|IV|VI|IX|A|III-B)$/, '').replace(/-I+$/, '').trim());
liste.forEach(n => assert.ok(L.articles[n], 'fiche manquante : ' + n)); L.nouveaux.forEach(n => assert.ok(L.articles[n]));

// Calendrier : jamais d'échéance passée, mesures temporaires retirées après leur fin
global.window = undefined; const g = {}; new Function('window', 'globalThis', lire('lib/fiscal-ma.js') + lire('fiscal-engine.js')).call(g, g, g);
for (const d of [new Date(2026, 11, 26, 18), new Date(2027, 1, 28, 9), new Date(2028, 1, 29), new Date(2030, 6, 14)]) for (const e of g.FiscalEngine.hydaterEcheances(d.getFullYear(), d)) assert.ok(e.joursRestants === null || e.joursRestants >= 0, d + e.name);
assert.ok(!g.FiscalEngine.hydaterEcheances(2028, new Date(2028, 0, 2)).some(e => e.code === 'VIGNETTE-2027'));
assert.strictEqual(g.FiscalEngine.calculerIS(200e6).isCalcule, 70e6);
// Un extrait sans vecteur ne doit jamais remonter dans la recherche
['api/assistant.js', 'api/cgi/search.js'].forEach(f => assert.ok(lire(f).includes('c.embedding IS NOT NULL')));
console.log('lf2027 : OK,', chunks.length, 'extraits,', liste.length, 'articles du CGI');

// Fichier SQL pour l'éditeur de Supabase, et fonction qui complète les vecteurs
const sql = require('child_process').execFileSync('node', [path.join(R, 'scripts/import-loi-finances.mjs'), '--sql'], { encoding: 'utf8', maxBuffer: 1e7 });
assert.strictEqual((sql.match(/^\{"c":/gm) || []).length, chunks.length); assert.ok(sql.startsWith('-- ') && !/\b(delete|drop|truncate)\b/i.test(sql.replace(/\$lf\$[\s\S]*?\$lf\$/g, '')));
const cv = lire('api/cron-vecteurs.js'); assert.ok(cv.includes("status(401)") && JSON.parse(lire('vercel.json')).crons.some(c => c.path === '/api/cron-vecteurs'));
