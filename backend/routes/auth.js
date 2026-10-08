/**
 * Smart-Invest.ia — Routes Auth
 * POST /api/auth/register
 * POST /api/auth/login
 * POST /api/auth/logout
 * POST /api/auth/refresh
 * POST /api/auth/forgot-password
 * POST /api/auth/reset-password
 * GET  /api/auth/me
 * PATCH /api/auth/me
 * PATCH /api/auth/password
 */

const express  = require('express');
const bcrypt   = require('bcryptjs');
const jwt      = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const router   = express.Router();

const { getDB, getOrCreateUsage } = require('../database');
const { requireAuth } = require('../middleware/auth');
const emailSvc = require('../services/email');

const PLAN_LEVEL   = { gratuit: 0, pro: 1, premium: 2 };
const BCRYPT_ROUNDS = parseInt(process.env.BCRYPT_ROUNDS || '12');
const TRIAL_DAYS    = 7;

// ── Helpers ───────────────────────────────────────────────────────────────────
function generateTokens(userId, email, plan) {
  const payload = { sub: userId, email, plan };
  const access  = jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '30d' });
  const refresh = jwt.sign({ sub: userId }, process.env.JWT_REFRESH_SECRET || process.env.JWT_SECRET, { expiresIn: '90d' });
  return { access, refresh };
}

function validatePassword(pw) {
  if (!pw || pw.length < 8) return 'Minimum 8 caractères.';
  if (!/[A-Z]/.test(pw))   return 'Doit contenir au moins une majuscule.';
  if (!/[0-9]/.test(pw))   return 'Doit contenir au moins un chiffre.';
  return null;
}

function validateEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function safeUser(user) {
  const { password_hash, reset_token, verify_token, ...safe } = user;
  return safe;
}

// ── REGISTER ─────────────────────────────────────────────────────────────────
router.post('/register', async (req, res) => {
  const { email, password, name, company = '', sector = '', plan: reqPlan = 'gratuit' } = req.body;

  // Validation
  if (!email || !password || !name) return res.status(400).json({ ok: false, error: 'email, password et name sont requis.' });
  if (!validateEmail(email)) return res.status(400).json({ ok: false, error: 'Email invalide.' });
  const pwErr = validatePassword(password);
  if (pwErr) return res.status(400).json({ ok: false, error: pwErr });
  if (!PLAN_LEVEL.hasOwnProperty(reqPlan)) return res.status(400).json({ ok: false, error: 'Plan invalide.' });

  const db = getDB();

  // Email déjà pris
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email.toLowerCase());
  if (existing) return res.status(409).json({ ok: false, error: 'Un compte existe déjà avec cet email.' });

  // Hash
  const hash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const id   = uuidv4();
  const now  = Date.now();

  const isTrial  = reqPlan !== 'gratuit';
  const trialEnd = isTrial ? now + TRIAL_DAYS * 24 * 3600 * 1000 : null;
  const verifyTk = uuidv4();

  // Insertion
  db.prepare(`
    INSERT INTO users (id, email, name, company, sector, password_hash, plan, plan_start, is_trial, trial_end, verify_token, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, email.toLowerCase(), name.trim(), company, sector, hash, reqPlan, now, isTrial ? 1 : 0, trialEnd, verifyTk, now, now);

  // Tokens JWT
  const { access, refresh } = generateTokens(id, email, reqPlan);

  // Sauvegarder refresh token
  const refreshHash = await bcrypt.hash(refresh, 10);
  db.prepare('INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)')
    .run(uuidv4(), id, refreshHash, now + 90 * 24 * 3600 * 1000);

  // Email de bienvenue
  const tpl = emailSvc.templates.bienvenue({ name: name.split(' ')[0], plan: reqPlan, trialDays: isTrial ? TRIAL_DAYS : null });
  emailSvc.send({ to: email, ...tpl }).catch(() => {});

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  res.status(201).json({ ok: true, access, refresh, user: safeUser(user) });
});

// ── LOGIN ─────────────────────────────────────────────────────────────────────
router.post('/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ ok: false, error: 'Email et mot de passe requis.' });

  const db = getDB();
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email.toLowerCase());

  if (!user) return res.status(401).json({ ok: false, error: 'Aucun compte trouvé pour cet email.' });

  // Lockout
  if (user.locked_until && Date.now() < user.locked_until) {
    const mins = Math.ceil((user.locked_until - Date.now()) / 60000);
    return res.status(423).json({ ok: false, error: `Compte verrouillé. Réessayez dans ${mins} min.` });
  }

  // Vérif mot de passe
  const ok = await bcrypt.compare(password, user.password_hash);
  if (!ok) {
    const attempts = (user.failed_attempts || 0) + 1;
    const lockUntil = attempts >= 5 ? Date.now() + 15 * 60 * 1000 : null;
    db.prepare('UPDATE users SET failed_attempts = ?, locked_until = ? WHERE id = ?').run(attempts, lockUntil, user.id);
    const remaining = Math.max(0, 5 - attempts);
    return res.status(401).json({ ok: false, error: `Mot de passe incorrect. ${remaining} tentative${remaining > 1 ? 's' : ''} restante${remaining > 1 ? 's' : ''}.` });
  }

  // Résoudre plan effectif
  let effectivePlan = user.plan;
  if (user.is_trial && user.trial_end && Date.now() > user.trial_end) {
    effectivePlan = 'gratuit';
    db.prepare('UPDATE users SET plan = ?, is_trial = 0, trial_end = NULL WHERE id = ?').run('gratuit', user.id);
  }

  // Reset tentatives + mise à jour last_login
  db.prepare('UPDATE users SET failed_attempts = 0, locked_until = NULL, last_login = ? WHERE id = ?').run(Date.now(), user.id);

  const { access, refresh } = generateTokens(user.id, user.email, effectivePlan);
  const refreshHash = await bcrypt.hash(refresh, 10);
  db.prepare('INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)')
    .run(uuidv4(), user.id, refreshHash, Date.now() + 90 * 24 * 3600 * 1000);

  const updatedUser = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  res.json({ ok: true, access, refresh, user: safeUser(updatedUser) });
});

// ── REFRESH TOKEN ─────────────────────────────────────────────────────────────
router.post('/refresh', async (req, res) => {
  const { refresh } = req.body;
  if (!refresh) return res.status(400).json({ ok: false, error: 'Refresh token requis.' });

  let payload;
  try {
    payload = jwt.verify(refresh, process.env.JWT_REFRESH_SECRET || process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ ok: false, error: 'Refresh token invalide ou expiré.' });
  }

  const db = getDB();
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.sub);
  if (!user) return res.status(401).json({ ok: false, error: 'Utilisateur introuvable.' });

  const { access, refresh: newRefresh } = generateTokens(user.id, user.email, user.plan);
  res.json({ ok: true, access, refresh: newRefresh });
});

// ── LOGOUT ────────────────────────────────────────────────────────────────────
router.post('/logout', requireAuth, (req, res) => {
  const db = getDB();
  db.prepare('UPDATE refresh_tokens SET revoked = 1 WHERE user_id = ?').run(req.user.sub);
  res.json({ ok: true });
});

// ── ME ────────────────────────────────────────────────────────────────────────
router.get('/me', requireAuth, (req, res) => {
  const db = getDB();
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.sub);
  if (!user) return res.status(404).json({ ok: false, error: 'Utilisateur introuvable.' });

  const usage = getOrCreateUsage(user.id);
  res.json({ ok: true, user: safeUser(user), usage });
});

// ── UPDATE PROFIL ─────────────────────────────────────────────────────────────
router.patch('/me', requireAuth, (req, res) => {
  const { name, company, sector, preferences } = req.body;
  const db = getDB();

  const updates = [];
  const values = [];
  if (name)        { updates.push('name = ?');        values.push(name.trim()); }
  if (company !== undefined) { updates.push('company = ?');     values.push(company); }
  if (sector !== undefined)  { updates.push('sector = ?');      values.push(sector); }
  if (preferences) { updates.push('preferences = ?'); values.push(JSON.stringify(preferences)); }
  updates.push('updated_at = ?');
  values.push(Date.now());
  values.push(req.user.sub);

  db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...values);
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.sub);
  res.json({ ok: true, user: safeUser(user) });
});

// ── CHANGE PASSWORD ───────────────────────────────────────────────────────────
router.patch('/password', requireAuth, async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (!currentPassword || !newPassword) return res.status(400).json({ ok: false, error: 'Mots de passe requis.' });

  const pwErr = validatePassword(newPassword);
  if (pwErr) return res.status(400).json({ ok: false, error: pwErr });

  const db = getDB();
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.sub);

  const ok = await bcrypt.compare(currentPassword, user.password_hash);
  if (!ok) return res.status(401).json({ ok: false, error: 'Mot de passe actuel incorrect.' });

  const hash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(hash, Date.now(), user.id);

  res.json({ ok: true, message: 'Mot de passe modifié avec succès.' });
});

// ── FORGOT PASSWORD ───────────────────────────────────────────────────────────
router.post('/forgot-password', async (req, res) => {
  const { email } = req.body;
  if (!email) return res.status(400).json({ ok: false, error: 'Email requis.' });

  const db = getDB();
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email.toLowerCase());

  // Répondre toujours OK pour ne pas divulguer l'existence des comptes
  if (!user) return res.json({ ok: true, message: 'Si ce compte existe, un email a été envoyé.' });

  const token   = uuidv4();
  const expiry  = Date.now() + 3600 * 1000; // 1h
  db.prepare('UPDATE users SET reset_token = ?, reset_expiry = ? WHERE id = ?').run(token, expiry, user.id);

  const resetUrl = `${process.env.FRONTEND_URL}/Smart-Invest_reset_password.html?token=${token}`;
  const tpl = emailSvc.templates.resetPassword({ name: user.name.split(' ')[0], resetUrl, expiryMinutes: 60 });
  await emailSvc.send({ to: user.email, ...tpl });

  res.json({ ok: true, message: 'Si ce compte existe, un email a été envoyé.' });
});

// ── RESET PASSWORD ────────────────────────────────────────────────────────────
router.post('/reset-password', async (req, res) => {
  const { token, newPassword } = req.body;
  if (!token || !newPassword) return res.status(400).json({ ok: false, error: 'Token et nouveau mot de passe requis.' });

  const pwErr = validatePassword(newPassword);
  if (pwErr) return res.status(400).json({ ok: false, error: pwErr });

  const db = getDB();
  const user = db.prepare('SELECT * FROM users WHERE reset_token = ? AND reset_expiry > ?').get(token, Date.now());
  if (!user) return res.status(400).json({ ok: false, error: 'Lien invalide ou expiré. Redemandez une réinitialisation.' });

  const hash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  db.prepare('UPDATE users SET password_hash = ?, reset_token = NULL, reset_expiry = NULL, failed_attempts = 0, locked_until = NULL WHERE id = ?')
    .run(hash, user.id);

  res.json({ ok: true, message: 'Mot de passe réinitialisé. Vous pouvez vous connecter.' });
});

module.exports = router;
