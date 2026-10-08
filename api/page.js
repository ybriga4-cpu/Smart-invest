// api/page.js
// ─────────────────────────────────────────────────────────────────────────────
// Distribution SÉCURISÉE des pages Pro / Premium / admin / compte requis.
//
// Avant : ces pages étaient des fichiers statiques publics. Le contrôle
// d'abonnement (lib/guard.js) ne s'exécutait QUE dans le navigateur — il
// suffisait de désactiver JavaScript, d'afficher le code source ou de faire
// un simple `curl` pour récupérer la page entière, formules comprises.
//
// Maintenant : scripts/build.mjs place ces pages dans api/_pages/ (jamais
// publié en statique). Toute requête vers /<page>.html qui n'existe pas dans
// dist/ est réécrite par vercel.json vers cette fonction, qui :
//   1. valide le nom de page contre le manifeste généré au build ;
//   2. vérifie le jeton de session (cookie si_at) auprès de Supabase Auth ;
//   3. vérifie le plan (table profiles, sous RLS) ou la liste ADMIN_EMAILS ;
//   4. renvoie le HTML (obfusqué) avec un filigrane nominatif et des
//      en-têtes interdisant toute mise en cache partagée.
//
// Variables Vercel requises : SUPABASE_URL, SUPABASE_ANON_KEY (déjà utilisées
// par requireAuth) et ADMIN_EMAILS (ex : "vous@domaine.ma,autre@domaine.ma").
// ─────────────────────────────────────────────────────────────────────────────

const fs = require('fs')
const path = require('path')
const { PLAN_LEVEL, getAuthenticatedUser, getUserPlan } = require('./_lib/requireAuth')

const PAGES_DIR = path.join(process.cwd(), 'api', '_pages')
let manifestCache = null
function getManifest() {
  if (!manifestCache) {
    manifestCache = JSON.parse(fs.readFileSync(path.join(PAGES_DIR, 'manifest.json'), 'utf8'))
  }
  return manifestCache
}

function parseCookies(header) {
  const out = {}
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=')
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim())
  }
  return out
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
}

function normalizePage(raw) {
  let p = String(raw || '')
  try { p = decodeURIComponent(p) } catch { return null }
  p = p.replace(/^\/+/, '')
  if (p === 'admin' || p === 'admin/') p = 'admin/index.html'
  if (!/^[A-Za-z0-9_\-]+(\/[A-Za-z0-9_\-]+)*\.html$/.test(p)) return null // pas de "..", pas de caractères exotiques
  return p
}

function setCommonHeaders(res) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0')
  res.setHeader('X-Robots-Tag', 'noindex, nofollow')
  res.setHeader('Vary', 'Cookie')
}

function sendNotFound(res) {
  setCommonHeaders(res)
  res.status(404).setHeader('Content-Type', 'text/html; charset=utf-8')
  res.end('<!doctype html><meta charset="utf-8"><title>Page introuvable</title><body style="font-family:sans-serif;padding:40px">Page introuvable. <a href="/landing.html">Retour à l\'accueil</a></body>')
}

// Page « pont » renvoyée quand le cookie est absent ou expiré : elle ne
// contient AUCUN contenu protégé. Elle relit la session Supabase du
// navigateur (rafraîchie automatiquement si besoin), recopie le jeton dans
// le cookie et recharge la page ; sans session, elle envoie vers la connexion.
function sendSessionBridge(res, page) {
  setCommonHeaders(res)
  res.status(401).setHeader('Content-Type', 'text/html; charset=utf-8')
  const target = '/' + page
  res.end(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="robots" content="noindex">
<title>Vérification de votre accès…</title>
<style>body{font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#0f1117;color:#e8e3d8}</style>
<script src="/lib/config.js"></script>
<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.116.0/dist/umd/supabase.js"></script>
</head><body><p id="m">Vérification de votre accès…</p>
<script>
(async function () {
  var target = ${JSON.stringify(target)};
  var login = '/login.html?return=' + encodeURIComponent(target) + '&reason=auth';
  try {
    var tries = Number(sessionStorage.getItem('si_bridge_tries') || 0);
    var c = window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_ANON_KEY);
    var r = await c.auth.getSession();
    var s = r && r.data && r.data.session;
    if (!s) { location.replace(login); return; }
    if (tries >= 2) {
      sessionStorage.removeItem('si_bridge_tries');
      document.getElementById('m').innerHTML = 'Session non reconnue. <a style="color:#F0C460" href="' + login + '">Reconnectez-vous</a>.';
      return;
    }
    sessionStorage.setItem('si_bridge_tries', String(tries + 1));
    var maxAge = Math.max(60, Math.floor((s.expires_at || 0) - Date.now() / 1000));
    document.cookie = 'si_at=' + s.access_token + '; Path=/; Max-Age=' + maxAge + '; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '');
    location.replace(target + location.search + location.hash);
  } catch (e) { location.replace(login); }
})();
</script></body></html>`)
}

function sendForbidden(res) {
  setCommonHeaders(res)
  res.status(403).setHeader('Content-Type', 'text/html; charset=utf-8')
  res.end('<!doctype html><meta charset="utf-8"><title>Accès refusé</title><body style="font-family:sans-serif;padding:40px">Accès réservé à l\'administration. <a href="/landing.html">Retour</a></body>')
}

module.exports = async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD')
    return res.status(405).end()
  }

  const page = normalizePage(req.query && req.query.p)
  const manifest = getManifest()
  if (!page || !Object.prototype.hasOwnProperty.call(manifest, page)) return sendNotFound(res)
  const level = manifest[page]

  let user = null
  let token = null
  if (level !== 'public') {
    token = parseCookies(req.headers.cookie).si_at
    if (token) {
      try {
        user = await getAuthenticatedUser(token)
      } catch (err) {
        console.error('[page] Vérification de session impossible:', err.message)
        res.setHeader('Cache-Control', 'no-store')
        return res.status(503).send('Service momentanément indisponible.')
      }
    }
    if (!user) return sendSessionBridge(res, page)

    if (level === 'admin') {
      const admins = String(process.env.ADMIN_EMAILS || '')
        .split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
      const email = String(user.email || '').toLowerCase()
      if (!admins.length || !admins.includes(email)) return sendForbidden(res)
    } else {
      const plan = await getUserPlan(token, user.id)
      if ((PLAN_LEVEL[plan] ?? 0) < (PLAN_LEVEL[level] ?? 0)) {
        res.setHeader('Cache-Control', 'no-store')
        res.setHeader('Location', `/abonnements.html?upgrade=${encodeURIComponent(level)}&from=${encodeURIComponent('/' + page)}`)
        return res.status(302).end()
      }
    }
  }

  let html
  try {
    html = fs.readFileSync(path.join(PAGES_DIR, page), 'utf8')
  } catch {
    return sendNotFound(res)
  }
  const wm = user ? escapeHtml(user.email || user.id) : ''
  html = html.replace('__SI_WM__', wm)

  setCommonHeaders(res)
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  return res.status(200).send(html)
}
