/**
 * POST /api/send-fiche
 * Reçoit la fiche projet (JSON) depuis business_analyse_projet.html et l'envoie
 * par email, en pièce jointe, à l'équipe Smart-Invest.
 *
 * Variables d'environnement (Vercel → Settings → Environment Variables) :
 *   RESEND_API_KEY  clé API Resend (https://resend.com)            [obligatoire]
 *   MAIL_FROM       expéditeur, ex. "Smart-Invest <noreply@smart-invest.ma>"
 *                   (domaine vérifié chez Resend)                  [obligatoire]
 *   MAIL_TO         destinataire (défaut : rigorislex@gmail.com)   [optionnel]
 */
const DEFAULT_TO = 'rigorislex@gmail.com';
const MAX_BYTES = 1024 * 1024; // 1 Mo

const esc = (v) => String(v == null ? '' : v).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
const clean = (v, n = 200) => String(v == null ? '' : v).replace(/[\r\n]+/g, ' ').trim().slice(0, n);

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'method_not_allowed' });
  }

  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.MAIL_FROM;
  if (!apiKey || !from) {
    console.error('send-fiche: RESEND_API_KEY ou MAIL_FROM manquant');
    return res.status(500).json({ ok: false, error: 'mail_not_configured' });
  }

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = null; } }
  const data = body && body.data;
  if (!data || typeof data !== 'object' || !data.identification) {
    return res.status(400).json({ ok: false, error: 'invalid_payload' });
  }

  const id = data.identification;
  const nom = clean(id.nom, 120);
  const porteur = clean(id.porteur, 120);
  const email = clean(id.email, 160);
  const ref = clean(data.meta && data.meta.ref, 60);
  if (!nom || !porteur || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return res.status(400).json({ ok: false, error: 'missing_fields' });
  }

  const json = JSON.stringify(data, null, 2);
  if (Buffer.byteLength(json) > MAX_BYTES) {
    return res.status(413).json({ ok: false, error: 'payload_too_large' });
  }

  // Nom de fichier recalculé côté serveur (on ne fait pas confiance au client)
  const slug = nom.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 30) || 'Projet';
  const refSlug = (ref || 'IR').replace(/[^a-zA-Z0-9-]+/g, '_');
  const filename = `IR_${slug}_${refSlug}.json`;

  const capex = data.capex && data.capex.total_mad;
  const html = `
    <h2>Nouvelle demande — Business analyse de votre projet</h2>
    <table cellpadding="6" style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:14px">
      <tr><td><b>Projet</b></td><td>${esc(nom)}</td></tr>
      <tr><td><b>Porteur / société</b></td><td>${esc(porteur)}</td></tr>
      <tr><td><b>Email du client</b></td><td>${esc(email)}</td></tr>
      <tr><td><b>Référence</b></td><td>${esc(ref)}</td></tr>
      ${capex ? `<tr><td><b>CAPEX total (MAD)</b></td><td>${esc(Number(capex).toLocaleString('fr-FR'))}</td></tr>` : ''}
    </table>
    <p>La fiche complète est jointe au format JSON (${esc(filename)}).<br>
    Répondre à cet email écrit directement au client.</p>`;

  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from,
        to: [process.env.MAIL_TO || DEFAULT_TO],
        reply_to: email,
        subject: `[Smart-Invest] Business analyse — ${nom} (${refSlug})`,
        html,
        attachments: [{ filename, content: Buffer.from(json, 'utf8').toString('base64') }],
      }),
    });
    if (!r.ok) {
      console.error('send-fiche: Resend', r.status, (await r.text()).slice(0, 300));
      return res.status(502).json({ ok: false, error: 'mail_provider_error' });
    }
    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error('send-fiche:', e && e.message);
    return res.status(502).json({ ok: false, error: 'mail_provider_unreachable' });
  }
};
