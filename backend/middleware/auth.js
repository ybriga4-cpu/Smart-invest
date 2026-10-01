/**
 * Smart-Invest.ia — Middleware Auth JWT (Postgres)
 */

const jwt = require('jsonwebtoken');
const { getDB } = require('../database');

const PLAN_LEVEL = { gratuit: 0, pro: 1, premium: 2 };

// ── Vérification JWT ─────────────────────────────────────────────────────────
// Express 5 gère nativement les middlewares async (les rejets de promesse
// sont automatiquement transmis au gestionnaire d'erreurs) — pas besoin de
// wrapper try/catch supplémentaire pour ça.
async function requireAuth(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ ok: false, error: 'Token manquant. Connectez-vous.' });
  }

  const token = header.split(' ')[1];
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    req.user = payload;

    // Vérifier que l'utilisateur existe toujours en DB
    const db = getDB();
    const user = await db.prepare('SELECT id, email, plan, is_trial, trial_end, locked_until FROM users WHERE id = ?').get(payload.sub);
    if (!user) return res.status(401).json({ ok: false, error: 'Compte introuvable.' });
    if (user.locked_until && Date.now() < user.locked_until) {
      return res.status(403).json({ ok: false, error: 'Compte temporairement verrouillé.' });
    }

    // Résoudre le plan effectif (trial expiré → gratuit)
    let effectivePlan = user.plan;
    if (user.is_trial && user.trial_end && Date.now() > user.trial_end) {
      effectivePlan = 'gratuit';
      // Auto-downgrade en DB
      await db.prepare('UPDATE users SET plan = ?, is_trial = 0, trial_end = NULL WHERE id = ?')
        .run('gratuit', user.id);
    }

    req.user.effectivePlan = effectivePlan;
    req.user.planLevel = PLAN_LEVEL[effectivePlan] ?? 0;
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ ok: false, error: 'Session expirée. Reconnectez-vous.', code: 'TOKEN_EXPIRED' });
    }
    return res.status(401).json({ ok: false, error: 'Token invalide.' });
  }
}

// ── Guard plan ───────────────────────────────────────────────────────────────
// Inchangé — ne touche pas la base de données.
function requirePlan(minPlan) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ ok: false, error: 'Non authentifié.' });
    const userLevel = req.user.planLevel ?? 0;
    const reqLevel  = PLAN_LEVEL[minPlan] ?? 0;
    if (userLevel < reqLevel) {
      return res.status(403).json({
        ok: false,
        error: `Plan ${minPlan} requis. Votre plan actuel : ${req.user.effectivePlan}.`,
        code: 'PLAN_REQUIRED',
        requiredPlan: minPlan,
        currentPlan: req.user.effectivePlan,
        upgradeUrl: '/abonnements?upgrade=' + minPlan,
      });
    }
    next();
  };
}

// ── Guard admin ──────────────────────────────────────────────────────────────
// Inchangé — ne touche pas la base de données.
function requireAdmin(req, res, next) {
  const adminKey = req.headers['x-admin-key'];
  if (adminKey && adminKey === process.env.ADMIN_SECRET_KEY) return next();

  if (req.user?.email === process.env.ADMIN_EMAIL) return next();

  return res.status(403).json({ ok: false, error: 'Accès administrateur requis.' });
}

// ── Auth optionnelle (pour pages publiques) ──────────────────────────────────
// Inchangé — ne touche pas la base de données.
function optionalAuth(req, res, next) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return next();
  try {
    const token = header.split(' ')[1];
    req.user = jwt.verify(token, process.env.JWT_SECRET);
  } catch {}
  next();
}

module.exports = { requireAuth, requirePlan, requireAdmin, optionalAuth, PLAN_LEVEL };
