// CGI 2027 : page de recherche, fichier de la base et taux du site comparés au texte
const assert = require('assert'), fs = require('fs'), path = require('path'), { createHash } = require('crypto');
const R = path.join(__dirname, '..'), lire = f => fs.readFileSync(path.join(R, f), 'utf8');
const { source, chunks } = JSON.parse(lire('data/cgi2027_supabase.json')), F = require('../lib/fiscal-ma.js');
const g = {}; new Function('window', lire('lib/cgi2027.js')).call(g, g);
const A = Object.fromEntries(g.CGI_DB.articles.map(a => [a.n, a]));

// Texte complet : 377 articles, sans doublon, de 1 à 303
assert.strictEqual(g.CGI_DB.articles.length, 377); assert.strictEqual(Object.keys(A).length, 377);
for (let i = 1; i <= 303; i++) assert.ok(A[i], 'article manquant : ' + i);

// Fichier à importer : empreintes justes, aucun doublon, chaque article présent
assert.strictEqual(source.metadata.edition, '2027'); assert.strictEqual(new Set(chunks.map(c => c.hash_contenu)).size, chunks.length);
for (const c of chunks) {
  assert.strictEqual(createHash('sha256').update(c.contenu).digest('hex'), c.hash_contenu, c.chapitre);
  assert.ok(c.source_document === source.titre && c.nb_caracteres === c.contenu.length && c.contenu.length < 8000 && c.tags.includes('CGI 2027'), c.chapitre);
}
const chap = new Set(chunks.map(c => c.chapitre.replace(/^Article /, '')));
g.CGI_DB.articles.forEach(a => assert.ok(chap.has(a.n), 'absent de la base : ' + a.n));

// Barèmes et taux calculés par le site = texte du CGI
const nb = t => Number(t.replace(/[. \u00a0]/g, ''));
const bareme = t => [[nb(t.match(/jusqu['’]à ([\d.]+) dirhams est exonérée/)[1]), 0], ...[...t.matchAll(/(\d+)% pour la tranche du revenu allant de [\d.]+ à ([\d.]+) dirhams/g)].map(m => [nb(m[2]), +m[1]]), [Infinity, +t.match(/(\d+)% pour le surplus/)[1]]];
const t247 = A['247'].c, trans = t247.slice(t247.indexOf('XXXXVII.-'), t247.indexOf('XXXXVIII.-')).split(/Pour la période du/).slice(1);
[2027, 2028, 2029, 2030].forEach((a, i) => assert.deepStrictEqual(bareme(trans[i]), F.IR[a].tranches, 'barème ' + a));
assert.deepStrictEqual(bareme(A['73'].c), F.IR[2031].tranches);
[2027, 2028, 2029, 2030].forEach(a => assert.ok(t247.includes(`${F.RETENUE[a]}% au titre de l’année ${a}`)));
assert.ok(/20 ?%;\s*B\.- ?35%/.test(A['19'].c) && F.is(200e6) === 70e6 && F.is(99e6) === 19.8e6);
assert.ok(/60[. ]000/.test(A['160 bis'].c));

// Aucune page ne présente une ancienne édition ou un avantage absent du texte
const pages = [...fs.readdirSync(R).filter(f => f.endsWith('.html')), 'admin/index.html', 'admin/investmaroc_backoffice.html', 'public/smart_invest_landing.html', 'lib/rag_data.js', 'fiscal-engine.js'];
for (const p of pages) {
  const s = lire(p);
  assert.ok(!/CGI 202[0-6]|Code [Gg]énéral des [Ii]mpôts 202[0-6]/.test(s), p + ' cite une ancienne édition');
  assert.ok(!/0 ?% (permanent|perm\.)/i.test(s), p + ' : exonération absente du CGI 2027');
}

// Tâche quotidienne : le fichier est bien celui importé ; l'ancienne édition est mise de côté
assert.ok(lire('api/cron-vecteurs.js').includes("require('../data/cgi2027_supabase.json')"));
const leref = lire('api/_lib/leref.js'), deb = leref.indexOf('const isCgiTitle'), versionCgi = new Function(leref.slice(deb, leref.indexOf('// ──', deb)) + ';return versionCgi')();
assert.ok(versionCgi({ titre: 'Code Général des Impôts 2026' }).ancien && !versionCgi({ titre: 'Code général des impôts 2027' }).ancien && !versionCgi({ titre: 'Loi-cadre n° 03-22' }).ancien);
console.log('cgi2027 : OK, 377 articles,', chunks.length, 'extraits');
