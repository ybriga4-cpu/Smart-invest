/**
 * Smart-Invest.ia — Routes Abonnements
 * GET  /api/subscriptions/plans
 * POST /api/subscriptions/upgrade
 * POST /api/subscriptions/cancel
 * POST /api/subscriptions/promo
 * GET  /api/subscriptions/invoices
 * POST /api/subscriptions/stripe/webhook
 * POST /api/subscriptions/stripe/checkout
 */

const express = require('express');
const { v4: uuidv4 } = require('uuid');
const router  = express.Router();

const { getDB }  = require('../database');
const { requireAuth } = require('../middleware/auth');
const emailSvc   = require('../services/email');

// Stripe — optionnel, uniquement si clé configurée
let stripe;
if (process.env.STRIPE_SECRET_KEY) {
  stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
}

// ── PLANS DATA (source de vérité serveur) ─────────────────────────────────────
const PLANS = {
  gratuit: { id: 'gratuit', label: 'Gratuit', price_mad: 0,   price_eur: 0,  ai_messages: 10,   reports: 3,   max_projects: 1 },
  pro:     { id: 'pro',     label: 'Pro',     price_mad: 490, price_eur: 47, ai_messages: 100,  reports: 20,  max_projects: 5 },
  premium: { id: 'premium', label: 'Premium', price_mad: 990, price_eur: 95, ai_messages: -1,   reports: -1,  max_projects: -1 },
};
const PLAN_LEVEL = { gratuit: 0, pro: 1, premium: 2 };

// ── GET /plans ─────────────────────────────────────────────────────────────────
router.get('/plans', (req, res) => {
  res.json({ ok: true, plans: PLANS });
});

// ── POST /upgrade ──────────────────────────────────────────────────────────────
router.post('/upgrade', requireAuth, async (req, res) => {
  const { plan, billing_cycle = 'monthly', payment_method = 'manual' } = req.body;
  if (!PLANS[plan]) return res.status(400).json({ ok: false, error: 'Plan invalide.' });
  if (plan === 'gratuit') return res.status(400).json({ ok: false, error: 'Utilisez /cancel pour rétrograder.' });

  const db   = getDB();
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.sub);

  // Si Stripe et paiement par carte → créer session Stripe
  if (stripe && payment_method === 'stripe') {
    try {
      const priceId = billing_cycle === 'annual'
        ? process.env[`STRIPE_PRICE_${plan.toUpperCase()}_ANNUAL`]
        : process.env[`STRIPE_PRICE_${plan.toUpperCase()}_MONTHLY`];

      if (!priceId) return res.status(400).json({ ok: false, error: 'Tarif Stripe non configuré.' });

      let customerId = user.stripe_customer_id;
      if (!customerId) {
        const customer = await stripe.customers.create({ email: user.email, name: user.name, metadata: { user_id: user.id } });
        customerId = customer.id;
        db.prepare('UPDATE users SET stripe_customer_id = ? WHERE id = ?').run(customerId, user.id);
      }

      const session = await stripe.checkout.sessions.create({
        customer: customerId,
        payment_method_types: ['card'],
        mode: 'subscription',
        line_items: [{ price: priceId, quantity: 1 }],
        success_url: `${process.env.FRONTEND_URL}/Smart-Invest_abonnements.html?success=1&plan=${plan}`,
        cancel_url:  `${process.env.FRONTEND_URL}/Smart-Invest_abonnements.html?canceled=1`,
        metadata: { user_id: user.id, plan, billing_cycle },
      });

      return res.json({ ok: true, checkoutUrl: session.url });
    } catch (err) {
      console.error('[Stripe]', err.message);
      return res.status(500).json({ ok: false, error: 'Erreur Stripe : ' + err.message });
    }
  }

  // Paiement manuel (virement, chèque) → activation immédiate en attente de confirmation
  const paymentId = 'PAY-' + Date.now().toString(36).toUpperCase();
  const amount    = PLANS[plan].price_mad * (billing_cycle === 'annual' ? 10 : 1); // 2 mois offerts annuel
  const now       = Date.now();
  const nextRenewal = new Date(now + (billing_cycle === 'annual' ? 365 : 30) * 24 * 3600 * 1000)
    .toLocaleDateString('fr-FR');

  db.prepare(`
    INSERT INTO payments (id, user_id, amount_mad, plan, billing_cycle, status, metadata, created_at)
    VALUES (?, ?, ?, ?, ?, 'succeeded', ?, ?)
  `).run(paymentId, user.id, amount, plan, billing_cycle, JSON.stringify({ method: payment_method }), now);

  db.prepare(`
    UPDATE users SET plan = ?, plan_start = ?, is_trial = 0, trial_end = NULL,
    billing_cycle = ?, cancel_requested = 0, cancel_at = NULL, updated_at = ?
    WHERE id = ?
  `).run(plan, now, billing_cycle, now, user.id);

  // Reset usage counters
  const period = new Date().toISOString().slice(0, 7);
  db.prepare('INSERT OR REPLACE INTO usage (id, user_id, period) VALUES (?, ?, ?)').run(uuidv4(), user.id, period);

  // Email de confirmation
  const tpl = emailSvc.templates.upgradeConfirm({
    name: user.name.split(' ')[0], plan: PLANS[plan].label,
    amount, billingCycle: billing_cycle, nextRenewal,
  });
  emailSvc.send({ to: user.email, ...tpl }).catch(() => {});

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  res.json({ ok: true, plan, paymentId, user: stripSensitive(updated) });
});

// ── POST /cancel ───────────────────────────────────────────────────────────────
router.post('/cancel', requireAuth, async (req, res) => {
  const db   = getDB();
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.sub);

  const cancelAt = Date.now() + 30 * 24 * 3600 * 1000; // fin de période
  db.prepare('UPDATE users SET cancel_requested = 1, cancel_at = ?, updated_at = ? WHERE id = ?')
    .run(cancelAt, Date.now(), user.id);

  // Annuler aussi chez Stripe si abonné
  if (stripe && user.stripe_subscription_id) {
    await stripe.subscriptions.update(user.stripe_subscription_id, { cancel_at_period_end: true }).catch(() => {});
  }

  res.json({ ok: true, cancelAt, message: 'Résiliation enregistrée. Accès maintenu jusqu\'à la fin de la période.' });
});

// ── POST /promo ────────────────────────────────────────────────────────────────
router.post('/promo', requireAuth, async (req, res) => {
  const { code } = req.body;
  if (!code) return res.status(400).json({ ok: false, error: 'Code requis.' });

  const db = getDB();
  const promoCode = db.prepare('SELECT * FROM promo_codes WHERE code = ? AND active = 1').get(code.toUpperCase());

  if (!promoCode) return res.status(404).json({ ok: false, error: 'Code invalide ou inexistant.' });
  if (promoCode.expires_at && Date.now() > promoCode.expires_at) return res.status(400).json({ ok: false, error: 'Code expiré.' });
  if (promoCode.max_uses && promoCode.uses >= promoCode.max_uses) return res.status(400).json({ ok: false, error: 'Code épuisé (limite d\'utilisations atteinte).' });

  // Vérifier si déjà utilisé par cet utilisateur
  const alreadyUsed = db.prepare('SELECT id FROM promo_uses WHERE code_id = ? AND user_id = ?').get(promoCode.id, req.user.sub);
  if (alreadyUsed) return res.status(409).json({ ok: false, error: 'Vous avez déjà utilisé ce code.' });

  // Appliquer
  const trialEnd = Date.now() + promoCode.days * 24 * 3600 * 1000;
  db.prepare('UPDATE users SET plan = ?, is_trial = 1, trial_end = ?, updated_at = ? WHERE id = ?')
    .run(promoCode.plan, trialEnd, Date.now(), req.user.sub);
  db.prepare('UPDATE promo_codes SET uses = uses + 1 WHERE id = ?').run(promoCode.id);
  db.prepare('INSERT INTO promo_uses (id, code_id, user_id) VALUES (?, ?, ?)').run(uuidv4(), promoCode.id, req.user.sub);

  res.json({
    ok: true, plan: promoCode.plan, days: promoCode.days, trialEnd,
    message: `Code activé ! Plan ${promoCode.plan} valable ${promoCode.days} jours.`,
  });
});

// ── GET /invoices ──────────────────────────────────────────────────────────────
router.get('/invoices', requireAuth, (req, res) => {
  const db = getDB();
  const payments = db.prepare('SELECT * FROM payments WHERE user_id = ? ORDER BY created_at DESC LIMIT 24').all(req.user.sub);
  res.json({ ok: true, invoices: payments });
});

// ── POST /stripe/webhook ────────────────────────────────────────────────────────
router.post('/stripe/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
  if (!stripe) return res.status(400).json({ error: 'Stripe non configuré.' });

  let event;
  try {
    event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'], process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    console.error('[Stripe Webhook]', err.message);
    return res.status(400).json({ error: err.message });
  }

  const db = getDB();

  switch (event.type) {
    case 'checkout.session.completed': {
      const session  = event.data.object;
      const userId   = session.metadata.user_id;
      const plan     = session.metadata.plan;
      const cycle    = session.metadata.billing_cycle || 'monthly';
      const subId    = session.subscription;

      db.prepare('UPDATE users SET plan = ?, plan_start = ?, is_trial = 0, trial_end = NULL, stripe_subscription_id = ?, billing_cycle = ?, cancel_requested = 0, cancel_at = NULL WHERE id = ?')
        .run(plan, Date.now(), subId, cycle, userId);

      db.prepare('INSERT INTO payments (id, user_id, stripe_payment_id, amount_mad, plan, billing_cycle, status) VALUES (?,?,?,?,?,?,?)')
        .run(uuidv4(), userId, session.payment_intent, PLANS[plan].price_mad, plan, cycle, 'succeeded');

      const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
      if (user) {
        const tpl = emailSvc.templates.upgradeConfirm({ name: user.name.split(' ')[0], plan: PLANS[plan].label, amount: PLANS[plan].price_mad, billingCycle: cycle, nextRenewal: new Date(Date.now() + 30*24*3600*1000).toLocaleDateString('fr-FR') });
        emailSvc.send({ to: user.email, ...tpl }).catch(() => {});
      }
      break;
    }

    case 'customer.subscription.deleted': {
      const sub  = event.data.object;
      const user = db.prepare('SELECT * FROM users WHERE stripe_subscription_id = ?').get(sub.id);
      if (user) {
        db.prepare('UPDATE users SET plan = ?, is_trial = 0, trial_end = NULL, cancel_requested = 0 WHERE id = ?').run('gratuit', user.id);
      }
      break;
    }

    case 'invoice.payment_succeeded': {
      const inv    = event.data.object;
      const custId = inv.customer;
      const user   = db.prepare('SELECT * FROM users WHERE stripe_customer_id = ?').get(custId);
      if (user) {
        db.prepare('INSERT OR IGNORE INTO payments (id, user_id, stripe_payment_id, amount_mad, plan, billing_cycle, status, invoice_url) VALUES (?,?,?,?,?,?,?,?)')
          .run(uuidv4(), user.id, inv.payment_intent, Math.round(inv.amount_paid / 100 * 10.5), user.plan, user.billing_cycle, 'succeeded', inv.hosted_invoice_url);
        const tpl = emailSvc.templates.facture({ name: user.name.split(' ')[0], amount: Math.round(inv.amount_paid / 100 * 10.5), plan: user.plan, period: new Date().toLocaleDateString('fr-FR', {month:'long', year:'numeric'}), paymentId: inv.id, invoiceUrl: inv.hosted_invoice_url });
        emailSvc.send({ to: user.email, ...tpl }).catch(() => {});
      }
      break;
    }
  }

  res.json({ received: true });
});

// ── POST /usage/track ─────────────────────────────────────────────────────────
router.post('/usage/track', requireAuth, (req, res) => {
  const { type } = req.body; // 'aiMessage' | 'report' | 'module'
  const db = getDB();
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.sub);

  const period  = new Date().toISOString().slice(0, 7);
  const planData = PLANS[req.user.effectivePlan || 'gratuit'];

  // Obtenir ou créer usage pour cette période
  let usage = db.prepare('SELECT * FROM usage WHERE user_id = ? AND period = ?').get(user.id, period);
  if (!usage) {
    db.prepare('INSERT INTO usage (id, user_id, period) VALUES (?, ?, ?)').run(uuidv4(), user.id, period);
    usage = db.prepare('SELECT * FROM usage WHERE user_id = ? AND period = ?').get(user.id, period);
  }

  // Vérifier limite
  if (type === 'aiMessage') {
    const limit = planData.ai_messages;
    if (limit !== -1 && usage.ai_messages >= limit) {
      // Envoyer email si première fois à la limite
      if (usage.ai_messages === limit) {
        const tpl = emailSvc.templates.limitAtteinte({ name: user.name, type: 'ai', used: usage.ai_messages, limit, plan: req.user.effectivePlan, upgradeUrl: `${process.env.FRONTEND_URL}/Smart-Invest_abonnements.html?upgrade=pro` });
        emailSvc.send({ to: user.email, ...tpl }).catch(() => {});
      }
      return res.status(429).json({ ok: false, error: `Limite IA atteinte (${limit}/mois).`, limit, used: usage.ai_messages, code: 'LIMIT_REACHED' });
    }
    db.prepare('UPDATE usage SET ai_messages = ai_messages + 1 WHERE user_id = ? AND period = ?').run(user.id, period);
  } else if (type === 'report') {
    const limit = planData.reports;
    if (limit !== -1 && usage.reports >= limit) {
      return res.status(429).json({ ok: false, error: `Limite rapports atteinte (${limit}/mois).`, limit, used: usage.reports, code: 'LIMIT_REACHED' });
    }
    db.prepare('UPDATE usage SET reports = reports + 1 WHERE user_id = ? AND period = ?').run(user.id, period);
  } else if (type === 'module') {
    db.prepare('UPDATE usage SET modules_opened = modules_opened + 1 WHERE user_id = ? AND period = ?').run(user.id, period);
  }

  const updatedUsage = db.prepare('SELECT * FROM usage WHERE user_id = ? AND period = ?').get(user.id, period);
  res.json({ ok: true, usage: updatedUsage });
});

function stripSensitive(user) {
  const { password_hash, reset_token, verify_token, ...safe } = user;
  return safe;
}

module.exports = router;
