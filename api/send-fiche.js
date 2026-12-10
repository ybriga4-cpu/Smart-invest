/**
 * POST /api/send-fiche
 * Reçoit la fiche « Business analyse de votre projet » depuis la page web et :
 *   1. envoie à l'équipe un email avec un résumé lisible + le JSON en pièce jointe ;
 *   2. envoie au client un email de confirmation avec sa référence de demande.
 *
 * ── Fournisseur d'envoi (au choix, vérifié dans cet ordre) ─────────────────────
 *  A) Gmail SMTP  — expéditeur = votre adresse Gmail, aucun domaine à vérifier :
 *       GMAIL_USER          ex. rigorislex@gmail.com
 *       GMAIL_APP_PASSWORD  « mot de passe d'application » Google (16 caractères)
 *  B) Resend (API) :
 *       RESEND_API_KEY      clé API Resend
 *       MAIL_FROM           ex. "Smart-Invest <noreply@smart-invest.ma>" (domaine vérifié)
 *     Avec le domaine non vérifié, l'email à l'équipe peut partir mais pas la
 *     confirmation au client : la demande reste alors valide.
 *
 *  Commun :
 *       MAIL_TO             destinataire équipe (défaut : rigorislex@gmail.com)
 *       REPONSE_DELAI       délai annoncé au client (défaut : « 48 heures ouvrées »)
 */
const crypto = require('crypto');
const tls = require('tls');

const DEFAULT_TO = 'rigorislex@gmail.com';
const MAX_BYTES = 1024 * 1024; // 1 Mo
const COOLDOWN_MS = 60 * 1000; // anti-doublon (au mieux : mémoire de l'instance)
const recent = new Map();

const esc = (v) => String(v == null ? '' : v).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
const clean = (v, n = 200) => String(v == null ? '' : v).replace(/[\r\n]+/g, ' ').trim().slice(0, n);
const nf = (v) => { const n = Number(v); return isFinite(n) && v !== '' && v != null ? n.toLocaleString('fr-FR') : ''; };
const list = (a) => (Array.isArray(a) ? a.map((x) => clean(x, 80)).filter(Boolean).join(', ') : '');
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/* ───────── Gmail SMTP (TLS implicite, port 465), sans dépendance ───────── */
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
const wrap76 = (s) => s.replace(/(.{76})/g, '$1\r\n');
function encHeader(s) {
  if (/^[\x20-\x7e]*$/.test(s)) return s;
  const chars = Array.from(s), words = [];
  for (let i = 0; i < chars.length; i += 12) words.push('=?UTF-8?B?' + b64(chars.slice(i, i + 12).join('')) + '?=');
  return words.join('\r\n ');
}

function buildMime({ fromName, fromEmail, to, replyTo, subject, html, text, attachments }) {
  const rnd = () => crypto.randomBytes(12).toString('hex');
  const altB = 'alt_' + rnd(), mixB = 'mix_' + rnd();
  const alt =
    `--${altB}\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${wrap76(b64(text))}\r\n` +
    `--${altB}\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${wrap76(b64(html))}\r\n` +
    `--${altB}--\r\n`;
  const head = [
    `From: ${encHeader(fromName)} <${fromEmail}>`,
    `To: ${to}`,
    replyTo ? `Reply-To: ${replyTo}` : null,
    `Subject: ${encHeader(subject)}`,
    `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${rnd()}@smart-invest.ma>`,
    'MIME-Version: 1.0',
  ].filter(Boolean);
  let body;
  if (attachments && attachments.length) {
    body = head.concat(`Content-Type: multipart/mixed; boundary="${mixB}"`).join('\r\n') + '\r\n\r\n' +
      `--${mixB}\r\nContent-Type: multipart/alternative; boundary="${altB}"\r\n\r\n${alt}` +
      attachments.map((a) =>
        `--${mixB}\r\nContent-Type: application/json; name="${a.filename}"\r\nContent-Disposition: attachment; filename="${a.filename}"\r\nContent-Transfer-Encoding: base64\r\n\r\n${wrap76(Buffer.from(a.content, 'utf8').toString('base64'))}\r\n`
      ).join('') + `--${mixB}--\r\n`;
  } else {
    body = head.concat(`Content-Type: multipart/alternative; boundary="${altB}"`).join('\r\n') + '\r\n\r\n' + alt;
  }
  return body;
}

function smtpSend(msg) {
  const host = process.env.SMTP_HOST || 'smtp.gmail.com';
  const port = parseInt(process.env.SMTP_PORT || '465', 10);
  const user = process.env.GMAIL_USER;
  const pass = String(process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '');
  const strict = process.env.SMTP_TLS_STRICT !== '0';
  return new Promise((resolve, reject) => {
    const sock = tls.connect({ host, port, servername: host, rejectUnauthorized: strict });
    sock.setEncoding('utf8');
    sock.setTimeout(25000, () => sock.destroy(new Error('smtp_timeout')));
    let buf = '', pending = null, failure = null;
    const settle = () => {
      if (!pending) return;
      if (failure) { const p = pending; pending = null; return p.reject(failure); }
      const lines = buf.split('\r\n');
      for (let i = 0; i < lines.length - 1; i++) {
        if (/^\d{3} /.test(lines[i])) {
          const code = parseInt(lines[i].slice(0, 3), 10);
          buf = lines.slice(i + 1).join('\r\n');
          const p = pending; pending = null;
          return p.resolve({ code, text: lines.slice(0, i + 1).join('\r\n') });
        }
      }
    };
    sock.on('data', (d) => { buf += d; settle(); });
    sock.on('error', (e) => { failure = e; settle(); reject(e); });
    sock.on('close', () => { if (!failure) { failure = new Error('smtp_closed'); settle(); } });
    const read = () => new Promise((res, rej) => { pending = { resolve: res, reject: rej }; settle(); });
    const cmd = async (line, ok) => {
      if (line != null) sock.write(line + '\r\n');
      const r = await read();
      if (!ok.includes(r.code)) throw new Error('smtp_' + r.code + ' ' + r.text.slice(0, 120));
      return r;
    };
    (async () => {
      await cmd(null, [220]);
      await cmd('EHLO smart-invest.ma', [250]);
      await cmd('AUTH LOGIN', [334]);
      await cmd(b64(user), [334]);
      await cmd(b64(pass), [235]);
      await cmd(`MAIL FROM:<${user}>`, [250]);
      await cmd(`RCPT TO:<${msg.to}>`, [250, 251]);
      await cmd('DATA', [354]);
      const mime = buildMime({ fromName: 'Smart-Invest', fromEmail: user, to: msg.to, replyTo: msg.replyTo, subject: msg.subject, html: msg.html, text: msg.text, attachments: msg.attachments });
      sock.write(mime.replace(/^\./gm, '..') + '\r\n.\r\n');
      await cmd(null, [250]);
      sock.write('QUIT\r\n');
      sock.end();
    })().then(resolve, (e) => { sock.destroy(); reject(e); });
  });
}

/* ───────── Resend (API) ───────── */
async function resendSend(msg) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: process.env.MAIL_FROM,
      to: [msg.to],
      reply_to: msg.replyTo,
      subject: msg.subject,
      html: msg.html,
      text: msg.text,
      attachments: (msg.attachments || []).map((a) => ({ filename: a.filename, content: Buffer.from(a.content, 'utf8').toString('base64') })),
    }),
  });
  if (!r.ok) throw new Error('resend_' + r.status + ' ' + (await r.text()).slice(0, 300));
}

function providerConfigured() {
  if (process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD) return 'smtp';
  if (process.env.RESEND_API_KEY && process.env.MAIL_FROM) return 'resend';
  return null;
}
const sendMail = (msg) => (providerConfigured() === 'smtp' ? smtpSend(msg) : resendSend(msg));

/* ───────── Contenu des emails ───────── */
const row = (k, v) => (v ? `<tr><td style="padding:6px 14px 6px 0;color:#566075"><b>${esc(k)}</b></td><td style="padding:6px 0">${esc(v)}</td></tr>` : '');

function teamEmail(d, ref, filename) {
  const id = d.identification, cx = d.capex || {}, ex = d.exploitation || {};
  const sc = Array.isArray(d.resume) ? d.resume : [];
  const scRows = sc.map((s) => `<tr><td style="padding:4px 14px 4px 0">${esc(s.l)}</td><td>TRI ${esc(Number(s.tri).toFixed(1))} %</td><td style="padding-left:14px">VAN ${esc(nf(Math.round(s.van)))} MAD</td><td style="padding-left:14px">Payback ${esc(s.pb)} ans</td></tr>`).join('');
  const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#0B1020;max-width:640px">
    <h2 style="margin:0 0 4px">Nouvelle demande — Business analyse</h2>
    <p style="margin:0 0 16px;color:#566075">Référence <b>${esc(ref)}</b> · répondre à cet email écrit directement au client.</p>
    <table cellpadding="0" style="border-collapse:collapse">
      ${row('Projet', clean(id.nom, 120))}${row('Porteur / société', clean(id.porteur, 120))}${row('Email du client', clean(id.email, 160))}
      ${row('Secteur(s)', list(id.secteurs))}${row('Région(s)', list(id.regions))}${row('Forme juridique', list(id.formes))}
      ${row('Emplois directs prévus', clean(id.emplois, 20))}${row('Capital social (MAD)', nf(id.capital))}
      ${row('CAPEX total (MAD)', nf(cx.total_mad))}${row('Fonds propres', cx.fp_pct ? cx.fp_pct + ' %' : '')}
      ${row('Chiffre d\'affaires an 1 (MAD)', nf(ex.ca_an1))}${row('Croissance annuelle', ex.croissance ? ex.croissance + ' %' : '')}
    </table>
    ${id.description ? `<p style="margin:16px 0 4px"><b>Description</b></p><p style="margin:0;white-space:pre-wrap">${esc(clean(id.description, 1200))}</p>` : ''}
    ${scRows ? `<p style="margin:16px 0 4px"><b>Scénarios de rentabilité</b></p><table cellpadding="0" style="border-collapse:collapse">${scRows}</table>` : ''}
    <p style="margin:18px 0 0;color:#566075">La fiche complète est jointe au format JSON (${esc(filename)}).</p></div>`;
  const text = `Nouvelle demande — Business analyse\nRéférence : ${ref}\nProjet : ${clean(id.nom, 120)}\nPorteur : ${clean(id.porteur, 120)}\nEmail : ${clean(id.email, 160)}\nCAPEX total (MAD) : ${nf(cx.total_mad)}\nFiche complète en pièce jointe (${filename}).`;
  return { html, text };
}

function clientEmail(d, ref, delai) {
  const id = d.identification;
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#0B1020;max-width:600px;line-height:1.6">
    <p>Bonjour,</p>
    <p>Votre demande a été prise en charge et nos équipes vont étudier votre étude de projet et élaborer un business plan adapté. Une réponse vous sera communiquée par email.</p>
    <table cellpadding="0" style="border-collapse:collapse;margin:12px 0">
      ${row('Référence', ref)}${row('Projet', clean(id.nom, 120))}${row('Porteur / société', clean(id.porteur, 120))}${row('Délai de réponse', 'sous ' + delai)}
    </table>
    <p style="margin-bottom:4px"><b>Prochaines étapes</b></p>
    <ol style="margin-top:0;padding-left:20px"><li>Notre équipe analyse votre fiche projet.</li><li>Elle élabore un business plan adapté à votre situation.</li><li>Vous recevez la réponse par email à cette adresse.</li></ol>
    <p>Conservez votre référence <b>${esc(ref)}</b> : elle facilitera nos échanges.</p>
    <p style="color:#566075">L'équipe Smart-Invest·agency<br><span style="font-size:12px">Informations à titre indicatif, non constitutives d'un conseil juridique ou fiscal.</span></p></div>`;
  const text = `Bonjour,\n\nVotre demande a été prise en charge et nos équipes vont étudier votre étude de projet et élaborer un business plan adapté. Une réponse vous sera communiquée par email.\n\nRéférence : ${ref}\nProjet : ${clean(id.nom, 120)}\nDélai de réponse : sous ${delai}\n\nL'équipe Smart-Invest·agency`;
  return { html, text };
}

/* ───────── Handler ───────── */
module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'method_not_allowed' });
  }

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = null; } }
  const data = body && body.data;
  if (!data || typeof data !== 'object' || !data.identification) {
    return res.status(400).json({ ok: false, error: 'invalid_payload' });
  }

  const dateKey = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const ref = `BA-${dateKey}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

  // Champ-piège anti-robot : rempli = on répond « ok » sans rien envoyer
  if (body.hp) return res.status(200).json({ ok: true, ref, confirmation: false });

  const id = data.identification;
  const nom = clean(id.nom, 120), porteur = clean(id.porteur, 120), email = clean(id.email, 160);
  if (!nom || !porteur || !EMAIL_RE.test(email)) {
    return res.status(400).json({ ok: false, error: 'missing_fields' });
  }

  const json = JSON.stringify({ ...data, demande: { ref, recu_le: new Date().toISOString() } }, null, 2);
  if (Buffer.byteLength(json) > MAX_BYTES) {
    return res.status(413).json({ ok: false, error: 'payload_too_large' });
  }

  // Anti-doublon : même email + même adresse IP dans la dernière minute
  const ip = String((req.headers && (req.headers['x-forwarded-for'] || '')) || '').split(',')[0].trim();
  const key = email.toLowerCase() + '|' + ip, now = Date.now();
  for (const [k, t] of recent) if (now - t > COOLDOWN_MS) recent.delete(k);
  if (recent.has(key)) return res.status(429).json({ ok: false, error: 'too_many_requests' });

  if (!providerConfigured()) {
    console.error('send-fiche: aucun fournisseur configuré (GMAIL_USER/GMAIL_APP_PASSWORD ou RESEND_API_KEY/MAIL_FROM)');
    return res.status(500).json({ ok: false, error: 'mail_not_configured' });
  }

  const slug = nom.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 30) || 'Projet';
  const filename = `IR_${slug}_${ref}.json`;
  const delai = clean(process.env.REPONSE_DELAI || '48 heures ouvrées', 60);
  const to = process.env.MAIL_TO || DEFAULT_TO;

  // 1) Email à l'équipe : c'est lui qui conditionne le succès de la demande
  try {
    const t = teamEmail(data, ref, filename);
    await sendMail({ to, replyTo: email, subject: `[Smart-Invest] Business analyse — ${nom} (${ref})`, html: t.html, text: t.text, attachments: [{ filename, content: json }] });
  } catch (e) {
    console.error('send-fiche (équipe):', e && e.message);
    return res.status(502).json({ ok: false, error: 'mail_provider_error' });
  }
  recent.set(key, now);

  // 1 bis) Suivi : enregistrement de la demande (au mieux : n'annule jamais la demande si la base est indisponible)
  if (process.env.DATABASE_URL) {
    try {
      const { getPool } = require('./_lib/memory');
      const { insertDemande } = require('./_lib/demandes');
      await insertDemande(getPool(), {
        source: 'business_analyse', reference: ref, nom: porteur, email, projet: nom,
        telephone: id.telephone || id.tel || '', societe: id.societe || id.entreprise || '',
        secteur: id.secteur || '', fiche: JSON.parse(json), consentement: false,
      });
    } catch (e) {
      console.error('send-fiche (suivi):', e && e.message);
    }
  }

  // 2) Confirmation au client : un échec ici n'annule pas la demande
  let confirmation = false;
  try {
    const c = clientEmail(data, ref, delai);
    await sendMail({ to: email, replyTo: to, subject: `Votre demande a bien été reçue — réf. ${ref}`, html: c.html, text: c.text });
    confirmation = true;
  } catch (e) {
    console.error('send-fiche (confirmation client):', e && e.message);
  }

  return res.status(200).json({ ok: true, ref, confirmation });
};
