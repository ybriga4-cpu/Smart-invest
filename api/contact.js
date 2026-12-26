// api/contact.js
// ─────────────────────────────────────────────────────────────────────────────
// Route : POST /api/contact
// Reçoit le formulaire de contact.html et l'envoie par email à l'équipe.
//
// ── VARIABLES D'ENVIRONNEMENT (Vercel → Settings → Environment Variables) ──
//   SMTP_HOST     ex. smtp.gmail.com          (ou smtp-relay.brevo.com)
//   SMTP_PORT     ex. 465 (SSL) ou 587 (STARTTLS)
//   SMTP_USER     compte expéditeur (ex. rigorislex@gmail.com)
//   SMTP_PASS     mot de passe d'application (Gmail : « Mots de passe des
//                 applications », validation en 2 étapes requise)
//   CONTACT_TO    destinataire (par défaut : managersdumonde@gmail.com)
//   CONTACT_FROM  expéditeur affiché (par défaut : SMTP_USER)
//
// Le visiteur est mis en « Répondre à » : un simple « Répondre » dans la
// boîte mail renvoie la réponse au demandeur.
// ─────────────────────────────────────────────────────────────────────────────

const nodemailer = require('nodemailer')
const { scenarioHotel } = require('./_lib/etudeHotel')

// Repli sur les variables déjà utilisées par /api/send-fiche (GMAIL_USER, GMAIL_APP_PASSWORD, MAIL_TO) :
// un seul jeu d'identifiants à maintenir sur Vercel.
const CONTACT_TO = process.env.CONTACT_TO || process.env.MAIL_TO || 'managersdumonde@gmail.com'
const mailUser = () => process.env.SMTP_USER || process.env.GMAIL_USER
const mailPass = () => process.env.SMTP_PASS || process.env.GMAIL_APP_PASSWORD
const MAX = { nom: 120, email: 160, telephone: 40, societe: 160, profil: 80, objet: 120, message: 5000 }

// Anti-abus : 5 envois max par IP et par heure (mémoire de l'instance)
const hits = new Map()
function rateLimited(ip) {
  const now = Date.now(), win = 60 * 60 * 1000
  const list = (hits.get(ip) || []).filter(t => now - t < win)
  list.push(now); hits.set(ip, list)
  return list.length > 5
}

const esc = v => String(v == null ? '' : v)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const clean = (v, n) => String(v == null ? '' : v).replace(/[\r\n]+/g, ' ').trim().slice(0, n)

function parseBody(req) {
  if (req.body && typeof req.body === 'object') return Promise.resolve(req.body)
  if (typeof req.body === 'string') { try { return Promise.resolve(JSON.parse(req.body)) } catch (e) { return Promise.resolve({}) } }
  return new Promise(resolve => {
    let data = ''
    req.on('data', c => { data += c; if (data.length > 20000) req.destroy() })
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')) } catch (e) { resolve({}) } })
  })
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ ok: false, error: 'Méthode non autorisée' })
  }

  const b = await parseBody(req)

  // Champ piège invisible : rempli uniquement par les robots
  if (b.website) return res.status(200).json({ ok: true })

  const f = {
    nom: clean(b.nom, MAX.nom),
    email: clean(b.email, MAX.email),
    telephone: clean(b.telephone, MAX.telephone),
    societe: clean(b.societe, MAX.societe),
    profil: clean(b.profil, MAX.profil),
    objet: clean(b.objet, MAX.objet),
    message: String(b.message || '').trim().slice(0, MAX.message),
  }
  // Demande de prestation (page prestations.html) : champs structurés optionnels, enregistrés en base de suivi
  const demande = {
    pack: clean(b.pack, 20),
    secteur: clean(b.secteur, 80),
    montant: clean(b.montant, 60),
    diagnostic: b.diagnostic && typeof b.diagnostic === 'object' ? b.diagnostic : null,
    source: b.source === 'diagnostic' ? 'diagnostic' : (clean(b.pack, 20) ? 'prestations' : 'contact'),
    projet: clean(b.objet, 120),
  }

  // Commande d'une étude hôtelière : scénario à charger dans le simulateur de l'équipe, joint à l'e-mail
  const scenario = scenarioHotel(b.hotel, f.societe || f.nom)

  const errors = []
  if (f.nom.length < 2) errors.push('nom')
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email)) errors.push('email')
  if (!f.objet) errors.push('objet')
  if (f.message.length < 10) errors.push('message')
  if (!b.consentement) errors.push('consentement')
  if (errors.length) return res.status(400).json({ ok: false, error: 'Champs invalides', fields: errors })

  const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim()
  if (rateLimited(ip)) return res.status(429).json({ ok: false, error: 'Trop de messages envoyés. Réessayez plus tard.' })

  // Suivi : une demande de prestation est enregistrée AVANT l'envoi de l'e-mail, pour ne jamais perdre un contact
  // (si DATABASE_URL est absente ou si la base est indisponible, on continue avec l'e-mail seul).
  let reference = ''
  if ((demande.pack || b.suivi === true) && process.env.DATABASE_URL) {
    try {
      const { getPool } = require('./_lib/memory')
      const { insertDemande } = require('./_lib/demandes')
      const row = await insertDemande(getPool(), { ...f, ...demande, fiche: scenario ? { type: 'etude-hotel', scenario } : null, consentement: true })
      reference = row.reference
    } catch (err) {
      console.error('[contact] enregistrement de la demande impossible :', err && err.message)
    }
  }

  if (!mailUser() || !mailPass()) {
    console.error('[contact] identifiants e-mail non configurés (SMTP_USER/SMTP_PASS ou GMAIL_USER/GMAIL_APP_PASSWORD)')
    // Demande déjà enregistrée : le contact n'est pas perdu, l'équipe la retrouve dans le suivi.
    if (reference) return res.status(200).json({ ok: true, reference })
    return res.status(503).json({ ok: false, error: 'Service email non configuré' })
  }

  const port = parseInt(process.env.SMTP_PORT || '465', 10)
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port,
    secure: port === 465,
    auth: { user: mailUser(), pass: mailPass() },
  })

  const date = new Date().toLocaleString('fr-FR', { timeZone: 'Africa/Casablanca' })
  const dg = demande.diagnostic
  const diagLine = dg && Number.isFinite(Number(dg.score)) ? `${Math.round(Number(dg.score))}/100 · étape ${clean(dg.etape, 20)}` : ''
  const row = (k, v) => v ? `<tr><td style="padding:6px 12px 6px 0;color:#55645F;white-space:nowrap;vertical-align:top">${k}</td><td style="padding:6px 0;color:#13201F">${esc(v)}</td></tr>` : ''
  const html = `<div style="font-family:Arial,sans-serif;max-width:620px;margin:0 auto;border:1px solid #D5DBD6;border-radius:10px;overflow:hidden">
  <div style="background:#0E1716;color:#EAF0EC;padding:16px 22px;font-size:17px;font-weight:bold">Smart-<span style="color:#E2A93B">Invest</span>·agency — Nouveau message de contact</div>
  <div style="padding:20px 22px">
    <table style="border-collapse:collapse;font-size:14px">
      ${row('Nom', f.nom)}${row('Email', f.email)}${row('Téléphone', f.telephone)}${row('Société', f.societe)}${row('Profil', f.profil)}${row('Référence', reference)}${row('Pack', demande.pack)}${row('Secteur', demande.secteur)}${row('Montant', demande.montant)}${row('Diagnostic', diagLine)}${row('Objet', f.objet)}${row('Reçu le', date)}
    </table>
    <div style="margin-top:16px;padding:14px 16px;background:#F2F4F1;border-radius:8px;font-size:14px;line-height:1.6;color:#13201F;white-space:pre-wrap">${esc(f.message)}</div>
    <p style="font-size:12px;color:#55645F;margin-top:16px">Répondez directement à cet email pour écrire à ${esc(f.nom)}.</p>
  </div></div>`
  const text = `Nouveau message de contact — Smart-Invest·agency\n\nNom : ${f.nom}\nEmail : ${f.email}\nTéléphone : ${f.telephone || '—'}\nSociété : ${f.societe || '—'}\nProfil : ${f.profil || '—'}\nObjet : ${f.objet}\n${reference ? 'Référence : ' + reference + '\n' : ''}${demande.pack ? 'Pack : ' + demande.pack + '\n' : ''}${diagLine ? 'Diagnostic : ' + diagLine + '\n' : ''}Reçu le : ${date}\n\n${f.message}\n`

  try {
    await transporter.sendMail({
      from: `"Smart-Invest·agency — Contact" <${process.env.CONTACT_FROM || mailUser()}>`,
      to: CONTACT_TO,
      replyTo: `"${f.nom.replace(/"/g, '')}" <${f.email}>`,
      subject: `[${reference || 'Contact Smart-Invest'}] ${f.objet} — ${f.nom}`,
      text, html,
      ...(scenario ? { attachments: [{ filename: `etude-hotel-${reference || 'commande'}.json`, content: JSON.stringify(scenario, null, 1), contentType: 'application/json' }] } : {}),
    })
    return res.status(200).json(reference ? { ok: true, reference } : { ok: true })
  } catch (err) {
    console.error('[contact] échec envoi :', err && err.message)
    // La demande est enregistrée : on ne la signale pas comme perdue au visiteur.
    if (reference) return res.status(200).json({ ok: true, reference })
    return res.status(502).json({ ok: false, error: 'Envoi impossible pour le moment' })
  }
}
