// api/_lib/assistantQuota.js — qui peut poser combien de questions à l'assistant.
//
//   visiteur  sans compte .................. 3 questions par mois
//   email     a laissé son e-mail ......... 10 par mois (les 3 premières comprises)
//   compte    connecté .................... 10 par mois
//   client    connecté, avec une demande « acceptée » ou « en cours »
//             (page admin/demandes.html) .. 200 par mois
//   equipe    adresse dans ADMIN_EMAILS ... sans limite
//
// Garde-fous communs : 30 questions par jour depuis une même adresse IP (hors comptes)
// et un plafond par jour pour tout le site, qui borne la dépense.
// Réglages sans toucher au code (Vercel) : ASSISTANT_MAX_VISITEUR, ASSISTANT_MAX_EMAIL,
// ASSISTANT_MAX_CLIENT, ASSISTANT_MAX_IP_JOUR, ASSISTANT_MAX_JOUR.
//
// Table : supabase/migrations/20261223_assistant_questions.sql
'use strict'
const crypto = require('crypto')
const { getAuthenticatedUser, getUserPlan } = require('./requireAuth')
const { isAdmin } = require('./demandes')

const entier = (nom, defaut) => { const v = parseInt(process.env[nom] || '', 10); return Number.isFinite(v) && v >= 0 ? v : defaut }
const limites = () => ({
  visiteur: entier('ASSISTANT_MAX_VISITEUR', 3),
  email: entier('ASSISTANT_MAX_EMAIL', 10),
  compte: entier('ASSISTANT_MAX_EMAIL', 10),
  client: entier('ASSISTANT_MAX_CLIENT', 200),
  equipe: Infinity,
  ip: entier('ASSISTANT_MAX_IP_JOUR', 30),
  site: entier('ASSISTANT_MAX_JOUR', 300),
})

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const EMAIL = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/
const COOKIE = 'si_v'
const TABLE_ABSENTE = '42P01'

function lireCookie(req, nom) {
  const m = String(req.headers.cookie || '').match(new RegExp('(?:^|;\\s*)' + nom + '=([^;]+)'))
  return m ? m[1] : ''
}

// L'empreinte change chaque jour : elle sert au plafond du jour, pas au suivi d'une personne.
function empreinteIp(ip) {
  const jour = new Date().toISOString().slice(0, 10)
  return crypto.createHmac('sha256', String(process.env.DATABASE_URL || 'local')).update(jour + '|' + ip).digest('hex').slice(0, 32)
}

/** Identifie la personne. Un jeton absent ou expiré donne un simple visiteur. */
async function identifier(req, res, pool, { ip, email, consentement }) {
  const h = String(req.headers.authorization || '')
  if (h.startsWith('Bearer ') && h.length > 20) {
    const jeton = h.slice(7).trim()
    const user = await getAuthenticatedUser(jeton)
    if (user) {
      const plan = await getUserPlan(jeton, user.id).catch(() => 'gratuit')
      const adresse = String(user.email || '').toLowerCase() || null
      let niveau = 'compte'
      if (isAdmin(user)) niveau = 'equipe'
      else if (adresse) {
        const { rows } = await pool.query(
          "select 1 from public.demandes where lower(email) = $1 and statut in ('acceptee','en_cours') limit 1", [adresse]
        ).catch(() => ({ rows: [] }))
        if (rows.length) niveau = 'client'
      }
      return { niveau, user, plan, email: adresse, visiteur: null, ipJour: null }
    }
  }
  let visiteur = lireCookie(req, COOKIE)
  if (!UUID.test(visiteur)) {
    visiteur = crypto.randomUUID()
    res.setHeader('Set-Cookie', `${COOKIE}=${visiteur}; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax`)
  }
  let adresse = String(email || '').trim().toLowerCase()
  adresse = consentement === true && adresse.length <= 160 && EMAIL.test(adresse) ? adresse : null
  if (adresse) {
    // Accord donné : ses premières questions sont rattachées à son e-mail (même quota, même suivi).
    await pool.query('update public.assistant_questions set email = $2 where visiteur = $1 and email is null', [visiteur, adresse])
  } else {
    const { rows } = await pool.query(
      'select email from public.assistant_questions where visiteur = $1 and email is not null order by created_at desc limit 1', [visiteur]
    )
    if (rows[0]) adresse = rows[0].email
  }
  return { niveau: adresse ? 'email' : 'visiteur', user: null, plan: 'gratuit', email: adresse, visiteur, ipJour: empreinteIp(ip) }
}

const REFUS = {
  LIMITE_VISITEUR: 'Vous avez utilisé vos questions sans inscription. Laissez votre e-mail pour continuer.',
  LIMITE_MOIS: 'Vous avez utilisé vos questions du mois. Un conseiller peut prendre le relais.',
  LIMITE_IP: 'Trop de questions aujourd’hui depuis cette connexion. Réessayez demain ou écrivez-nous.',
  PLAFOND_JOUR: 'L’assistant a atteint sa limite du jour. Réessayez demain ou écrivez-nous.',
}

/**
 * Enregistre la question puis compte. On compte APRÈS l'insertion : deux envois simultanés
 * ne peuvent donc pas dépasser la limite. En cas de refus, la ligne est retirée.
 */
async function reserver(pool, qui, { question, conversation, page }) {
  const L = limites()
  const { rows: [ligne] } = await pool.query(
    `insert into public.assistant_questions (niveau, visiteur, user_id, email, ip_jour, conversation, page, question)
     values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`,
    [qui.niveau, qui.visiteur, qui.user ? qui.user.id : null, qui.email, qui.ipJour, conversation, page, question]
  )
  const { rows: [n] } = await pool.query(
    `select
       (select count(*)::int from public.assistant_questions
         where created_at >= date_trunc('month', now())
           and ((visiteur is not null and visiteur = $1) or (user_id is not null and user_id = $2) or (email is not null and email = $3))) as mois,
       (select count(*)::int from public.assistant_questions where ip_jour is not null and ip_jour = $4) as ip,
       (select count(*)::int from public.assistant_questions where created_at >= date_trunc('day', now()) and niveau <> 'equipe') as site`,
    [qui.visiteur, qui.user ? qui.user.id : null, qui.email, qui.ipJour]
  )
  const max = L[qui.niveau]
  let code = null
  if (qui.niveau !== 'equipe') {
    if (n.mois > max) code = qui.niveau === 'visiteur' ? 'LIMITE_VISITEUR' : 'LIMITE_MOIS'
    else if (qui.ipJour && n.ip > L.ip) code = 'LIMITE_IP'
    else if (n.site > L.site) code = 'PLAFOND_JOUR'
  }
  if (code) {
    await annuler(pool, ligne.id)
    return { ok: false, code, error: REFUS[code], inscription: L.email }
  }
  pool.query("delete from public.assistant_questions where created_at < now() - interval '12 months'").catch(() => {})
  return { ok: true, id: ligne.id, restant: Number.isFinite(max) ? Math.max(0, max - n.mois) : null }
}

/** Une question restée sans réponse (panne) ne compte pas. */
function annuler(pool, id) {
  return pool.query('delete from public.assistant_questions where id = $1', [id]).catch(() => {})
}

function terminer(pool, id, { reponse, action, usage }) {
  const u = usage || {}
  const entree = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0)
  return pool.query(
    'update public.assistant_questions set reponse = $2, action = $3, jetons_entree = $4, jetons_sortie = $5 where id = $1',
    [id, reponse, action || null, entree || null, u.output_tokens || null]
  )
}

/** Trois derniers échanges de la même conversation, seulement s'ils appartiennent à cette personne. */
async function historique(pool, qui, conversation, max = 3) {
  const { rows } = await pool.query(
    `select question, reponse from public.assistant_questions
      where conversation = $1 and reponse is not null and created_at > now() - interval '1 day'
        and ((visiteur is not null and visiteur = $2) or (user_id is not null and user_id = $3))
      order by created_at desc limit $4`,
    [conversation, qui.visiteur, qui.user ? qui.user.id : null, max]
  )
  return rows.reverse()
}

module.exports = { identifier, reserver, annuler, terminer, historique, limites, UUID, TABLE_ABSENTE, REFUS }
