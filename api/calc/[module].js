// api/calc/[module].js
// ─────────────────────────────────────────────────────────────────────────────
// Route : POST /api/calc/<module>   (fiscal | tva | charges | bp | van_tri)
//
// Exécute les formules d'un simulateur CÔTÉ SERVEUR et renvoie uniquement
// les résultats à afficher. Les formules ne sont jamais envoyées au
// navigateur (voir api/_calc/runtime.js et api/_calc/engines/).
//
// Garde-fous :
//   - compte connecté obligatoire (plan Pro pour van_tri) ;
//   - limitation d'appels par compte ET par IP (minute + journée) ;
//   - taille des requêtes bornée, exécution bornée dans le temps.
// ─────────────────────────────────────────────────────────────────────────────

const { PLAN_LEVEL, getAuthenticatedUser, getUserPlan } = require('../_lib/requireAuth')
const { runEngine } = require('../_calc/runtime')

// Dates calculées à l'heure marocaine (échéances TVA, exercice en cours…),
// comme dans le navigateur des utilisateurs.
process.env.TZ = 'Africa/Casablanca'

const MODULES = {
  fiscal: 'gratuit',
  tva: 'gratuit',
  charges: 'gratuit',
  bp: 'gratuit',
  van_tri: 'pro',
}

const LIMITS = {
  // Assez large pour une saisie rapide au clavier (calculs regroupés côté
  // navigateur), assez bas pour empêcher de reconstituer les formules en
  // interrogeant le calculateur en boucle.
  userPerMinute: 300,
  userPerDay: 5000,
  ipPerMinute: 600,
  maxBodyChars: 400000,
  maxCalls: 20,
  maxFields: 3000,
}

// ── Limitation d'appels (mémoire de l'instance — à doubler par une règle du
//    pare-feu Vercel pour une limite globale, voir le rapport d'audit) ──────
const buckets = new Map()
function hit(key, limit, windowMs) {
  const now = Date.now()
  let b = buckets.get(key)
  if (!b || now > b.reset) { b = { count: 0, reset: now + windowMs }; buckets.set(key, b) }
  b.count += 1
  if (buckets.size > 20000) {
    for (const [k, v] of buckets) if (now > v.reset) buckets.delete(k)
  }
  return b.count > limit
}

// ── Cache de vérification de session (évite un appel Supabase par frappe) ──
const authCache = new Map()
const AUTH_TTL_MS = 60_000
async function resolveUser(token) {
  const now = Date.now()
  const cached = authCache.get(token)
  if (cached && cached.exp > now) return cached
  const user = await getAuthenticatedUser(token)
  if (!user) return null
  const plan = await getUserPlan(token, user.id)
  const entry = { user, plan, exp: now + AUTH_TTL_MS }
  if (authCache.size > 5000) authCache.clear()
  authCache.set(token, entry)
  return entry
}

function bad(res, status, error, code) {
  res.setHeader('Cache-Control', 'no-store')
  return res.status(status).json({ error, code })
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return bad(res, 405, 'Méthode non autorisée')
  }
  const module = String((req.query && req.query.module) || '')
  if (!Object.prototype.hasOwnProperty.call(MODULES, module)) return bad(res, 404, 'Module inconnu')

  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown'
  if (hit('ip:' + ip, LIMITS.ipPerMinute, 60_000)) return bad(res, 429, 'Trop de calculs — patientez quelques secondes.', 'RATE_LIMIT')

  const header = req.headers.authorization || ''
  if (!header.startsWith('Bearer ')) return bad(res, 401, 'Connexion requise pour lancer le calcul.', 'AUTH_REQUIRED')
  let auth
  try {
    auth = await resolveUser(header.slice(7).trim())
  } catch (err) {
    console.error('[calc] vérification de session impossible:', err.message)
    return bad(res, 503, 'Service momentanément indisponible.')
  }
  if (!auth) return bad(res, 401, 'Session invalide ou expirée. Reconnectez-vous.', 'AUTH_REQUIRED')

  const required = MODULES[module]
  if ((PLAN_LEVEL[auth.plan] ?? 0) < (PLAN_LEVEL[required] ?? 0)) {
    return bad(res, 403, `Simulateur réservé au plan ${required}.`, 'PLAN_REQUIRED')
  }
  if (hit('u:' + auth.user.id, LIMITS.userPerMinute, 60_000)) return bad(res, 429, 'Trop de calculs — patientez quelques secondes.', 'RATE_LIMIT')
  if (hit('ud:' + auth.user.id, LIMITS.userPerDay, 86_400_000)) return bad(res, 429, 'Limite quotidienne de calculs atteinte.', 'RATE_LIMIT_DAY')

  // ── Validation de la requête ────────────────────────────────────────────
  const body = req.body && typeof req.body === 'object' ? req.body : null
  if (!body) return bad(res, 400, 'Requête invalide')
  let size = 0
  try { size = JSON.stringify(body).length } catch { return bad(res, 400, 'Requête invalide') }
  if (size > LIMITS.maxBodyChars) return bad(res, 413, 'Requête trop volumineuse')
  const { calls, fields, ids, displays, selectors, state } = body
  if (!Array.isArray(calls) || !calls.length || calls.length > LIMITS.maxCalls) return bad(res, 400, 'Appels invalides')
  if (!calls.every((c) => c && typeof c.fn === 'string' && /^[A-Za-z_$][\w$]*$/.test(c.fn) && (c.args === undefined || Array.isArray(c.args)))) {
    return bad(res, 400, 'Appels invalides')
  }
  if (fields && (typeof fields !== 'object' || Object.keys(fields).length > LIMITS.maxFields)) return bad(res, 400, 'Champs invalides')
  if (ids && (!Array.isArray(ids) || ids.length > LIMITS.maxFields * 3)) return bad(res, 400, 'Identifiants invalides')

  try {
    const out = await runEngine(module, {
      calls,
      fields: fields || {},
      ids: (ids || []).map(String),
      displays: displays && typeof displays === 'object' ? displays : {},
      selectors: selectors && typeof selectors === 'object' ? selectors : {},
      state: state && typeof state === 'object' ? state : {},
    })
    res.setHeader('Cache-Control', 'no-store')
    return res.status(200).json(out)
  } catch (err) {
    console.error(`[calc:${module}]`, err.message)
    return bad(res, 422, 'Calcul impossible avec ces valeurs.', 'CALC_ERROR')
  }
}
