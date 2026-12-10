/**
 * Smart-Invest agency — Service Email
 * Nodemailer + templates HTML
 */

const nodemailer = require('nodemailer');

let transporter;

function getTransporter() {
  if (transporter) return transporter;
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp-relay.brevo.com',
    port: parseInt(process.env.SMTP_PORT || '587'),
    secure: false,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
  return transporter;
}

// ── Layout HTML commun ────────────────────────────────────────────────────────
function layout(content, preheader = '') {
  return `<!DOCTYPE html>
<html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width">
<title>Smart-Invest agency</title>
<style>
  body{margin:0;padding:0;background:#F7F6F1;font-family:'Segoe UI',Arial,sans-serif}
  .wrap{max-width:580px;margin:32px auto;background:#fff;border-radius:14px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,.08)}
  .header{background:#0E0E0C;padding:24px 32px;text-align:center}
  .logo{font-size:20px;font-weight:800;color:#fff;letter-spacing:-.02em}
  .logo span{color:#F0C460}
  .body{padding:32px}
  h1{font-size:22px;font-weight:800;color:#0E0E0C;margin:0 0 12px}
  p{font-size:14px;color:#4A4A40;line-height:1.7;margin:0 0 14px}
  .btn{display:inline-block;padding:13px 28px;background:#B8862A;color:#0E0E0C;border-radius:9px;text-decoration:none;font-weight:700;font-size:14px;margin:8px 0}
  .btn:hover{background:#F0C460}
  .divider{height:1px;background:#EFEDE6;margin:24px 0}
  .footer{background:#F7F6F1;padding:18px 32px;text-align:center;font-size:11px;color:#7A7A70;border-top:1px solid #EFEDE6}
  .badge{display:inline-block;padding:4px 12px;border-radius:100px;font-size:12px;font-weight:600}
  .badge-pro{background:rgba(184,134,42,.12);color:#B8862A}
  .badge-premium{background:rgba(30,77,107,.12);color:#1E4D6B}
  .badge-free{background:rgba(26,107,60,.1);color:#1A6B3C}
  .info-box{background:#F7F6F1;border-radius:10px;padding:16px;margin:16px 0;font-size:13px;color:#4A4A40}
  .info-box strong{display:block;margin-bottom:4px}
  code{font-family:monospace;background:#EFEDE6;padding:2px 6px;border-radius:4px;font-size:13px}
</style>
</head><body>
<div style="display:none;max-height:0;overflow:hidden">${preheader}</div>
<div class="wrap">
  <div class="header"><div class="logo">Invest<span>Maroc</span>.ia</div></div>
  <div class="body">${content}</div>
  <div class="footer">
    © ${new Date().getFullYear()} Smart-Invest agency · Casablanca, Maroc<br>
    Vous recevez cet email car vous avez un compte sur Smart-Invest agency.<br>
    <a href="${process.env.FRONTEND_URL}/unsubscribe" style="color:#B8862A">Se désabonner des emails</a>
  </div>
</div>
</body></html>`;
}

// ── TEMPLATES ─────────────────────────────────────────────────────────────────

function tplBienvenue({ name, plan, trialDays }) {
  const planBadge = plan === 'pro' ? '<span class="badge badge-pro">⚡ Pro</span>' :
                    plan === 'premium' ? '<span class="badge badge-premium">👑 Premium</span>' :
                    '<span class="badge badge-free">🌱 Gratuit</span>';
  const trialNote = trialDays ? `<div class="info-box"><strong>🎁 Essai ${plan} gratuit activé</strong>Vous avez ${trialDays} jours d'accès complet sans carte bancaire. Aucun prélèvement automatique.</div>` : '';

  return layout(`
    <h1>Bienvenue, ${name} ! 🎉</h1>
    <p>Votre compte Smart-Invest agency est créé avec succès. Vous avez maintenant accès à notre plateforme d'outils pour investir au Maroc.</p>
    <p>Plan actuel : ${planBadge}</p>
    ${trialNote}
    <div class="info-box">
      <strong>Ce qui vous attend :</strong>
      ✓ Simulateurs fiscaux IS/IR/TVA · ✓ Zones économiques & aides<br>
      ✓ Tracker dossier CRI · ✓ Assistant IA InvestBot
    </div>
    <a href="${process.env.FRONTEND_URL}/Smart-Invest_onboarding.html" class="btn">Configurer mon profil →</a>
    <div class="divider"></div>
    <p style="font-size:12px;color:#7A7A70">Besoin d'aide ? Répondez directement à cet email.</p>
  `, `Bienvenue sur Smart-Invest agency — votre compte est prêt`);
}

function tplResetPassword({ name, resetUrl, expiryMinutes = 60 }) {
  return layout(`
    <h1>Réinitialisation de mot de passe</h1>
    <p>Bonjour ${name},</p>
    <p>Nous avons reçu une demande de réinitialisation de votre mot de passe. Cliquez sur le bouton ci-dessous pour choisir un nouveau mot de passe.</p>
    <a href="${resetUrl}" class="btn">Réinitialiser mon mot de passe →</a>
    <div class="info-box">
      <strong>⏱ Ce lien expire dans ${expiryMinutes} minutes.</strong>
      Si vous n'avez pas demandé cette réinitialisation, ignorez cet email. Votre mot de passe reste inchangé.
    </div>
    <p style="font-size:12px;color:#7A7A70">Lien alternatif : <code>${resetUrl}</code></p>
  `, `Réinitialisez votre mot de passe Smart-Invest agency`);
}

function tplUpgradeConfirmation({ name, plan, amount, billingCycle, nextRenewal }) {
  const planLabel = plan === 'pro' ? '⚡ Plan Pro' : '👑 Plan Premium';
  const planBadge = plan === 'pro' ? '<span class="badge badge-pro">⚡ Pro</span>' : '<span class="badge badge-premium">👑 Premium</span>';
  return layout(`
    <h1>Abonnement activé ! 🎉</h1>
    <p>Bonjour ${name},</p>
    <p>Votre abonnement ${planBadge} a été activé avec succès.</p>
    <div class="info-box">
      <strong>Récapitulatif</strong>
      Plan : <strong>${planLabel}</strong><br>
      Montant : <strong>${amount} MAD / ${billingCycle === 'annual' ? 'an' : 'mois'}</strong><br>
      Prochaine échéance : <strong>${nextRenewal}</strong>
    </div>
    <p>Vous avez maintenant accès à tous les modules de votre plan. Profitez-en !</p>
    <a href="${process.env.FRONTEND_URL}/Smart-Invest_portail.html" class="btn">Accéder à mes modules →</a>
    <div class="divider"></div>
    <p style="font-size:12px;color:#7A7A70">Pour gérer votre abonnement : <a href="${process.env.FRONTEND_URL}/Smart-Invest_abonnements.html" style="color:#B8862A">Mon compte</a></p>
  `, `Votre abonnement ${planLabel} est actif`);
}

function tplTrialExpiring({ name, plan, daysLeft, upgradeUrl }) {
  return layout(`
    <h1>Votre essai expire dans ${daysLeft} jour${daysLeft > 1 ? 's' : ''}</h1>
    <p>Bonjour ${name},</p>
    <p>Votre essai gratuit du plan <strong>${plan === 'pro' ? '⚡ Pro' : '👑 Premium'}</strong> se termine dans <strong>${daysLeft} jour${daysLeft > 1 ? 's' : ''}</strong>.</p>
    <p>Pour continuer à profiter de tous vos modules, activez votre abonnement maintenant.</p>
    <a href="${upgradeUrl}" class="btn">Activer mon abonnement →</a>
    <div class="info-box">
      <strong>Ce que vous perdrez sans abonnement :</strong>
      ✕ Accès aux modules Pro (Cockpit, GIS Foncier, Lean Six Sigma...)<br>
      ✕ 100 messages IA / mois → retour à 10/jour<br>
      ✕ Rapports IA → retour à 3/mois
    </div>
    <p style="font-size:12px;color:#7A7A70">✓ Sans engagement · ✓ Résiliation en 1 clic</p>
  `, `Votre essai expire dans ${daysLeft} jour${daysLeft > 1 ? 's' : ''}`);
}

function tplLimitAtteinte({ name, type, used, limit, plan, upgradeUrl }) {
  const typeLabel = type === 'ai' ? 'messages IA' : 'rapports IA';
  return layout(`
    <h1>Limite ${typeLabel} atteinte</h1>
    <p>Bonjour ${name},</p>
    <p>Vous avez utilisé <strong>${used}/${limit}</strong> ${typeLabel} ce mois avec le plan <strong>${plan}</strong>.</p>
    <p>Passez au plan supérieur pour continuer à utiliser l'IA sans interruption.</p>
    <a href="${upgradeUrl}" class="btn">Upgrader mon plan →</a>
    <div class="info-box">
      <strong>Plans disponibles :</strong>
      ⚡ Pro : 100 messages IA / mois · 490 MAD/mois<br>
      👑 Premium : IA illimitée · 990 MAD/mois
    </div>
  `, `Limite ${typeLabel} atteinte — Upgradez pour continuer`);
}

function tplFacture({ name, amount, plan, period, paymentId, invoiceUrl }) {
  return layout(`
    <h1>Votre facture Smart-Invest agency</h1>
    <p>Bonjour ${name},</p>
    <p>Merci pour votre paiement. Voici votre reçu pour la période <strong>${period}</strong>.</p>
    <div class="info-box">
      <strong>Détails de la facture</strong>
      Plan : <strong>${plan}</strong><br>
      Montant : <strong>${amount} MAD TTC</strong><br>
      Référence : <code>${paymentId}</code><br>
      Période : ${period}
    </div>
    ${invoiceUrl ? `<a href="${invoiceUrl}" class="btn">Télécharger la facture PDF →</a>` : ''}
    <p style="font-size:12px;color:#7A7A70">Conservez cet email comme justificatif comptable.</p>
  `, `Facture Smart-Invest agency — ${amount} MAD`);
}

// ── SEND ─────────────────────────────────────────────────────────────────────
async function send({ to, subject, html }) {
  if (process.env.NODE_ENV === 'development' && !process.env.SMTP_USER) {
    console.log(`[EMAIL] 📧 ${subject} → ${to}`);
    console.log('[EMAIL] Mode dev — email simulé (configurez SMTP_USER pour l\'envoyer réellement)');
    return { ok: true, simulated: true };
  }

  try {
    const t = getTransporter();
    const info = await t.sendMail({
      from: `"${process.env.EMAIL_FROM_NAME || 'Smart-Invest agency'}" <${process.env.EMAIL_FROM}>`,
      to,
      subject,
      html,
    });
    console.log(`[EMAIL] ✓ Envoyé : ${subject} → ${to} (${info.messageId})`);
    return { ok: true, messageId: info.messageId };
  } catch (err) {
    console.error('[EMAIL] ✗ Erreur :', err.message);
    return { ok: false, error: err.message };
  }
}

// ── EXPORTS ───────────────────────────────────────────────────────────────────
module.exports = {
  send,
  templates: {
    bienvenue:          (data) => ({ subject: 'Bienvenue sur Smart-Invest agency ! 🎉',                html: tplBienvenue(data) }),
    resetPassword:      (data) => ({ subject: 'Réinitialisation de votre mot de passe',           html: tplResetPassword(data) }),
    upgradeConfirm:     (data) => ({ subject: `✅ Abonnement ${data.plan} activé`,                 html: tplUpgradeConfirmation(data) }),
    trialExpiring:      (data) => ({ subject: `⏱ Votre essai expire dans ${data.daysLeft} jour${data.daysLeft>1?'s':''}`, html: tplTrialExpiring(data) }),
    limitAtteinte:      (data) => ({ subject: `Limite IA atteinte — Upgradez pour continuer`,     html: tplLimitAtteinte(data) }),
    facture:            (data) => ({ subject: `Facture Smart-Invest agency — ${data.amount} MAD`,       html: tplFacture(data) }),
  },
};
