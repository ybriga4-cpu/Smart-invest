#!/usr/bin/env node
/**
 * Smart-Invest.ia — Build de protection (exécuté par Vercel à chaque déploiement :
 * "buildCommand" dans vercel.json, ou `npm run build` en local).
 *
 * Entrée  : les pages HTML et scripts à la racine du dépôt (vous continuez à
 *           les éditer exactement comme avant).
 * Sorties :
 *   dist/          → SEUL dossier publié en statique par Vercel (liste blanche).
 *                    Pages publiques + lib/*.js, avec JavaScript obfusqué.
 *   api/_pages/    → pages Pro / Premium / admin / compte requis, obfusquées,
 *                    JAMAIS publiées en statique : servies uniquement par
 *                    api/page.js après vérification de session côté serveur.
 *
 * Tout ce qui n'est pas explicitement listé (backend/, docs/, dev-tools/,
 * scripts/, *.patch, *.db, package.json, .env*, README…) n'est plus publié.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import JavaScriptObfuscator from 'javascript-obfuscator';

const ROOT = process.cwd();
const DIST = path.join(ROOT, 'dist');
const PRIV = path.join(ROOT, 'api', '_pages');
const CONFIG = JSON.parse(fs.readFileSync(path.join(ROOT, 'security', 'pages.config.json'), 'utf8'));
const LEVELS = ['public', 'gratuit', 'pro', 'premium', 'admin'];
const DATA_URI_EXTRACT_MIN = 40 * 1024; // images base64 > 40 Ko sorties des pages protégées

// Réglages d'obfuscation : forte sur les constantes et chaînes (taux, barèmes,
// seuils), mais sans les options qui ralentissent ou cassent les pages
// (debugProtection, selfDefending, renommage des globales utilisées par les
// attributs onclick="…").
const OBF_OPTIONS = {
  compact: true,
  target: 'browser',
  renameGlobals: false,
  identifierNamesGenerator: 'hexadecimal',
  stringArray: true,
  stringArrayEncoding: ['base64'],
  stringArrayThreshold: 0.75,
  stringArrayRotate: true,
  stringArrayShuffle: true,
  stringArrayWrappersCount: 2,
  stringArrayWrappersType: 'function',
  splitStrings: true,
  splitStringsChunkLength: 8,
  numbersToExpressions: true,
  simplify: true,
  controlFlowFlattening: true,
  controlFlowFlatteningThreshold: 0.25,
  deadCodeInjection: false,
  selfDefending: false,
  debugProtection: false,
  disableConsoleOutput: false,
  unicodeEscapeSequence: false,
  transformObjectKeys: false,
  sourceMap: false,
};

const stats = { public: 0, protected: 0, scripts: 0, scriptFailures: [], images: 0, removed: [] };

function rmrf(p) { fs.rmSync(p, { recursive: true, force: true }); }
function ensureDir(p) { fs.mkdirSync(p, { recursive: true }); }
function writeOut(base, rel, content) {
  const out = path.join(base, rel);
  ensureDir(path.dirname(out));
  fs.writeFileSync(out, content);
}
function glob(pattern) {
  // Mini-glob suffisant pour la config : "dir/*.ext", "dir/**/*.ext" ou un fichier.
  if (!pattern.includes('*')) return fs.existsSync(path.join(ROOT, pattern)) ? [pattern] : [];
  const cut = pattern.indexOf('/*');
  const dir = pattern.startsWith('*') ? '*' : pattern.slice(0, cut);
  const rest = pattern.startsWith('*') ? pattern : pattern.slice(cut + 1);
  const recursive = rest.startsWith('**/');
  const ext = rest.replace(/^\*\*\//, '').replace(/^\*/, '');
  const results = [];
  (function walk(d) {
    const abs = path.join(ROOT, d);
    if (!fs.existsSync(abs)) return;
    for (const ent of fs.readdirSync(abs, { withFileTypes: true })) {
      const rel = d ? `${d}/${ent.name}` : ent.name;
      if (ent.isDirectory()) { if (recursive) walk(rel); }
      else if (ent.name.endsWith(ext)) results.push(rel);
    }
  })(dir === '*' ? '' : dir);
  return results;
}

// Lit un fichier texte en respectant son encodage réel : certains scripts
// enregistrés sous Windows sont en UTF-16 (BOM FF FE), que le navigateur
// décode correctement mais qu'une lecture UTF-8 transformerait en octets
// invalides (« Invalid or unexpected token »).
function readText(abs) {
  const buf = fs.readFileSync(abs);
  if (buf[0] === 0xff && buf[1] === 0xfe) return buf.slice(2).toString('utf16le');
  if (buf[0] === 0xfe && buf[1] === 0xff) return Buffer.from(buf.slice(2)).swap16().toString('utf16le');
  return buf.toString('utf8');
}

function obfuscate(code, label) {
  code = code.replace(/^\uFEFF/, ''); // BOM UTF-8 (fichiers enregistrés sous Windows)
  if (code.replace(/[\s\u0000-\u001f\uFFFD]/g, '').length < 2) return code;
  try {
    stats.scripts++;
    return JavaScriptObfuscator.obfuscate(code, OBF_OPTIONS).getObfuscatedCode();
  } catch (err) {
    stats.scriptFailures.push(`${label}: ${err.message.split('\n')[0]}`);
    return code; // en cas d'échec, on garde le script d'origine plutôt que de casser la page
  }
}

function detectGuardPlan(html) {
  const m = html.match(/<script[^>]*src=["'][^"']*guard\.js["'][^>]*data-plan=["'](\w+)["']/i)
    || html.match(/<script[^>]*data-plan=["'](\w+)["'][^>]*src=["'][^"']*guard\.js["']/i);
  return m ? m[1] : null;
}

function accessFor(rel, html) {
  if (CONFIG.access && CONFIG.access[rel]) return CONFIG.access[rel];
  const guard = detectGuardPlan(html);
  if (guard) return guard;
  if (rel.startsWith('admin/')) return 'admin';
  if ((CONFIG.publicPages || []).includes(rel)) return 'public';
  return CONFIG.defaultModuleAccess || 'public';
}

function extractLargeDataUris(html) {
  return html.replace(/data:((?:image|video|audio)\/(png|jpe?g|gif|webp|svg\+xml|mp4|webm|mpeg|ogg));base64,([A-Za-z0-9+/=]+)/g, (full, mime, sub, b64) => {
    if (full.length < DATA_URI_EXTRACT_MIN) return full;
    const buf = Buffer.from(b64, 'base64');
    const hash = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16);
    const ext = sub === 'svg+xml' ? 'svg' : sub === 'jpeg' ? 'jpg' : sub === 'mpeg' ? 'mp3' : sub;
    const rel = `assets/media/${hash}.${ext}`;
    if (!fs.existsSync(path.join(DIST, rel))) { writeOut(DIST, rel, buf); stats.images++; }
    return `/${rel}`;
  });
}

function transformHtml(html, rel, level) {
  // Découpe : blocs <script>…</script> d'un côté, le reste du HTML de l'autre.
  const parts = html.split(/(<script\b[^>]*>[\s\S]*?<\/script\s*>)/i);
  let i = 0;
  const out = parts.map((part) => {
    if (/^<script\b/i.test(part)) {
      const m = part.match(/^(<script\b[^>]*>)([\s\S]*?)(<\/script\s*>)$/i);
      const open = m[1];
      if (/\bsrc\s*=/.test(open)) return part;
      if (/type\s*=\s*["'](?!text\/javascript|application\/javascript|module)[^"']*["']/i.test(open)) return part; // JSON-LD, templates…
      return open + obfuscate(m[2], `${rel}#script${++i}`) + m[3];
    }
    // Hors script : suppression des commentaires HTML (notes internes, TODO…).
    return part.replace(/<!--(?!\[if)[\s\S]*?-->/g, '');
  });
  html = out.join('');

  // Injection du bouclier (+ meta filigrane pour les pages protégées).
  const inject =
    (level !== 'public' ? '<meta name="si-wm" content="__SI_WM__">\n' : '') +
    '<meta name="robots" content="' + (level === 'public' ? 'index,follow' : 'noindex,nofollow') + '">\n' +
    '<script src="/lib/config.js"></script>\n' + // requis par lib/auth.js — absent de la plupart des pages d'origine
    '<script src="/lib/shield.js"></script>\n';
  if (/<\/head>/i.test(html)) html = html.replace(/<\/head>/i, inject + '</head>');
  else html = inject + html;

  if (level !== 'public') html = extractLargeDataUris(html);
  return html;
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('▸ Build de protection Smart-Invest.ia');
rmrf(DIST); rmrf(PRIV);
ensureDir(DIST); ensureDir(PRIV);

const pages = [...glob('*.html'), ...glob('admin/*.html'), ...glob('public/**/*.html')];
const manifest = {};
for (const rel of pages) {
  if ((CONFIG.exclude || []).includes(rel)) { stats.removed.push(rel); continue; }
  const src = readText(path.join(ROOT, rel));
  const level = accessFor(rel, src);
  if (!LEVELS.includes(level)) throw new Error(`Niveau d'accès inconnu "${level}" pour ${rel}`);
  const html = transformHtml(src, rel, level);
  if (level === 'public') { writeOut(DIST, rel, html); stats.public++; }
  else { writeOut(PRIV, rel, html); manifest[rel] = level; stats.protected++; }
}
fs.writeFileSync(path.join(PRIV, 'manifest.json'), JSON.stringify(manifest, null, 2));

// Scripts et ressources statiques (liste blanche).
for (const pattern of CONFIG.staticAssets || []) {
  for (const rel of glob(pattern)) {
    const abs = path.join(ROOT, rel);
    if (rel.endsWith('.js') && !(CONFIG.doNotObfuscate || []).includes(rel)) {
      writeOut(DIST, rel, obfuscate(readText(abs), rel));
    } else {
      writeOut(DIST, rel, fs.readFileSync(abs));
    }
  }
}
writeOut(DIST, 'robots.txt',
  'User-agent: *\nDisallow: /api/\nDisallow: /admin/\n' +
  Object.keys(manifest).filter((p) => !p.startsWith('admin/')).map((p) => `Disallow: /${p}`).join('\n') + '\n');

console.log(`  pages publiques      : ${stats.public}  → dist/`);
console.log(`  pages protégées      : ${stats.protected}  → api/_pages/ (servies par api/page.js)`);
console.log(`  scripts obfusqués    : ${stats.scripts}`);
console.log(`  médias extraits        : ${stats.images}`);
if (stats.removed.length) console.log(`  pages non publiées   : ${stats.removed.join(', ')}`);
if (stats.scriptFailures.length) {
  console.warn(`  ⚠ ${stats.scriptFailures.length} script(s) laissés en clair (échec d'analyse) :`);
  for (const f of stats.scriptFailures) console.warn(`     - ${f}`);
}
