/**
 * Smart-Invest agency — Routes Admin
 * GET  /api/admin/stats
 * GET  /api/admin/users
 * PATCH /api/admin/users/:id
 * DELETE /api/admin/users/:id
 * GET  /api/admin/promo-codes
 * POST /api/admin/promo-codes
 * DELETE /api/admin/promo-codes/:id
 * GET  /api/admin/announcements
 * POST /api/admin/announcements
 * PATCH /api/admin/announcements/:id
 * DELETE /api/admin/announcements/:id
 * POST /api/admin/reset-user-password/:id
 */

const express = require('express');
const bcrypt  = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const router  = express.Router();

const { getDB } = require('../database');
const { requireAuth, requireAdmin } = require('../middleware/auth');

// Toutes les routes admin nécessitent auth + admin
router.use(requireAuth, requireAdmin);

function strip(u) {
  const { password_hash, reset_token, verify_token, ...safe } = u;
  return safe;
}

// ── GET /stats ─────────────────────────────────────────────────────────────────
router.get('/stats', (req, res) => {
  const db    = getDB();
  const now   = Date.now();
  const month = now - 30 * 24 * 3600 * 1000;

  const total       = db.prepare('SELECT COUNT(*) as n FROM users').get().n;
  const byPlan      = db.prepare("SELECT plan, COUNT(*) as n FROM users GROUP BY plan").all();
  const activeMonth = db.prepare('SELECT COUNT(*) as n FROM users WHERE last_login > ?').get(month).n;
  const trials      = db.prepare('SELECT COUNT(*) as n FROM users WHERE is_trial = 1 AND trial_end > ?').get(now).n;
  const cancels     = db.prepare('SELECT COUNT(*) as n FROM users WHERE cancel_requested = 1').get().n;
  const aiTotal     = db.prepare('SELECT COALESCE(SUM(ai_messages),0) as n FROM usage').get().n;
  const revenue     = db.prepare(`
    SELECT COALESCE(SUM(CASE WHEN plan='pro' THEN 490 WHEN plan='premium' THEN 990 ELSE 0 END),0) as n
    FROM users WHERE cancel_requested = 0 OR cancel_at > ?
  `).get(now).n;
  const recentEvents = db.prepare('SELECT name, COUNT(*) as n FROM analytics_events GROUP BY name ORDER BY n DESC LIMIT 10').all();
  const recentUsers  = db.prepare('SELECT id, email, name, plan, created_at FROM users ORDER BY created_at DESC LIMIT 5').all();

  const plans = {};
  byPlan.forEach(r => plans[r.plan] = r.n);
  const conversion = total > 0 ? Math.round(((plans.pro || 0) + (plans.premium || 0)) / total * 100) : 0;

  res.json({ ok: true, stats: { total, plans, activeMonth, trials, cancels, aiTotal, revenue, conversion, recentEvents, recentUsers }});
});

// ── GET /users ─────────────────────────────────────────────────────────────────
router.get('/users', (req, res) => {
  const db = getDB();
  const { search, plan, page = 1, limit = 50 } = req.query;
  const offset = (page - 1) * limit;

  let query = 'SELECT u.*, COALESCE(us.ai_messages,0) as ai_messages, COALESCE(us.reports,0) as reports FROM users u LEFT JOIN usage us ON us.user_id = u.id AND us.period = strftime(\'%Y-%m\', \'now\') WHERE 1=1';
  const params = [];

  if (search) { query += ' AND (u.email LIKE ? OR u.name LIKE ?)'; params.push(`%${search}%`, `%${search}%`); }
  if (plan)   { query += ' AND u.plan = ?'; params.push(plan); }
  query += ` ORDER BY u.created_at DESC LIMIT ${limit} OFFSET ${offset}`;

  const users = db.prepare(query).all(...params);
  const countQ = query.replace(/SELECT.*?FROM/, 'SELECT COUNT(*) as n FROM').split('ORDER BY')[0];

  res.json({ ok: true, users: users.map(strip), total: users.length, page, limit });
});

// ── PATCH /users/:id ──────────────────────────────────────────────────────────
router.patch('/users/:id', (req, res) => {
  const db   = getDB();
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!user) return res.status(404).json({ ok: false, error: 'Utilisateur introuvable.' });

  const { name, plan, company, sector, locked, reset_usage } = req.body;
  const updates = ['updated_at = ?'];
  const values  = [Date.now()];

  if (name    !== undefined) { updates.push('name = ?');    values.push(name); }
  if (company !== undefined) { updates.push('company = ?'); values.push(company); }
  if (sector  !== undefined) { updates.push('sector = ?');  values.push(sector); }
  if (plan    !== undefined) { updates.push('plan = ?, is_trial = 0, trial_end = NULL'); values.push(plan); }
  if (locked  === true)  { updates.push('locked_until = ?'); values.push(Date.now() + 24 * 3600 * 1000); }
  if (locked  === false) { updates.push('locked_until = NULL, failed_attempts = 0'); }

  values.push(user.id);
  db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...values);

  if (reset_usage) {
    const period = new Date().toISOString().slice(0, 7);
    db.prepare('UPDATE usage SET ai_messages = 0, reports = 0 WHERE user_id = ? AND period = ?').run(user.id, period);
  }

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  res.json({ ok: true, user: strip(updated) });
});

// ── DELETE /users/:id ─────────────────────────────────────────────────────────
router.delete('/users/:id', (req, res) => {
  const db = getDB();
  const n  = db.prepare('DELETE FROM users WHERE id = ?').run(req.params.id).changes;
  if (n === 0) return res.status(404).json({ ok: false, error: 'Utilisateur introuvable.' });
  res.json({ ok: true });
});

// ── POST /admin/reset-user-password/:id ──────────────────────────────────────
router.post('/reset-user-password/:id', async (req, res) => {
  const db   = getDB();
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!user) return res.status(404).json({ ok: false, error: 'Utilisateur introuvable.' });

  const token  = uuidv4();
  const expiry = Date.now() + 3600 * 1000;
  db.prepare('UPDATE users SET reset_token = ?, reset_expiry = ? WHERE id = ?').run(token, expiry, user.id);

  const resetUrl = `${process.env.FRONTEND_URL}/Smart-Invest_reset_password.html?token=${token}`;
  res.json({ ok: true, resetUrl, token });
});

// ── PROMO CODES ───────────────────────────────────────────────────────────────
router.get('/promo-codes', (req, res) => {
  const db = getDB();
  const codes = db.prepare('SELECT * FROM promo_codes ORDER BY created_at DESC').all();
  res.json({ ok: true, codes });
});

router.post('/promo-codes', (req, res) => {
  const { code, plan, days, max_uses = 1, expires_at } = req.body;
  if (!code || !plan || !days) return res.status(400).json({ ok: false, error: 'code, plan et days requis.' });

  const db = getDB();
  const existing = db.prepare('SELECT id FROM promo_codes WHERE code = ?').get(code.toUpperCase());
  if (existing) return res.status(409).json({ ok: false, error: 'Ce code existe déjà.' });

  const id = uuidv4();
  db.prepare('INSERT INTO promo_codes (id, code, plan, days, max_uses, expires_at, created_by) VALUES (?,?,?,?,?,?,?)')
    .run(id, code.toUpperCase(), plan, days, max_uses, expires_at ? new Date(expires_at).getTime() : null, req.user.email);

  res.status(201).json({ ok: true, code: db.prepare('SELECT * FROM promo_codes WHERE id = ?').get(id) });
});

router.delete('/promo-codes/:id', (req, res) => {
  const db = getDB();
  db.prepare('UPDATE promo_codes SET active = 0 WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// ── ANNOUNCEMENTS ─────────────────────────────────────────────────────────────
router.get('/announcements', (req, res) => {
  const db = getDB();
  res.json({ ok: true, announcements: db.prepare('SELECT * FROM announcements ORDER BY created_at DESC').all() });
});

router.post('/announcements', (req, res) => {
  const { title, body, type = 'banner', target = 'all', color = 'gold', cta_label, cta_url, start_date, end_date, dismissible = 1 } = req.body;
  if (!title || !body) return res.status(400).json({ ok: false, error: 'title et body requis.' });

  const db = getDB();
  const id = uuidv4();
  db.prepare('INSERT INTO announcements (id, title, body, type, target, color, cta_label, cta_url, start_date, end_date, dismissible) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
    .run(id, title, body, type, target, color, cta_label, cta_url, start_date, end_date, dismissible ? 1 : 0);

  res.status(201).json({ ok: true, announcement: db.prepare('SELECT * FROM announcements WHERE id = ?').get(id) });
});

router.patch('/announcements/:id', (req, res) => {
  const db = getDB();
  const { active } = req.body;
  db.prepare('UPDATE announcements SET active = ? WHERE id = ?').run(active ? 1 : 0, req.params.id);
  res.json({ ok: true });
});

router.delete('/announcements/:id', (req, res) => {
  const db = getDB();
  db.prepare('DELETE FROM announcements WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// ── ANALYTICS ─────────────────────────────────────────────────────────────────
router.get('/analytics', (req, res) => {
  const db = getDB();
  const { days = 30 } = req.query;
  const since = Date.now() - days * 24 * 3600 * 1000;

  const events     = db.prepare('SELECT name, COUNT(*) as n FROM analytics_events WHERE created_at > ? GROUP BY name ORDER BY n DESC').all(since);
  const dailySess  = db.prepare("SELECT strftime('%Y-%m-%d', datetime(created_at/1000,'unixepoch')) as day, COUNT(*) as sessions FROM analytics_events WHERE name = 'session_start' AND created_at > ? GROUP BY day ORDER BY day").all(since);
  const topModules = db.prepare("SELECT props, COUNT(*) as n FROM analytics_events WHERE name = 'module_open' AND created_at > ? GROUP BY props ORDER BY n DESC LIMIT 10").all(since);
  const upgrades   = db.prepare("SELECT COUNT(*) as n FROM analytics_events WHERE name = 'upgrade' AND created_at > ?").get(since).n;

  res.json({ ok: true, analytics: { events, dailySessions: dailySess, topModules, upgrades }});
});

// ── POST /analytics/event ─────────────────────────────────────────────────────
router.post('/analytics/event', (req, res) => {
  const { name, page, plan, props, session_id } = req.body;
  if (!name) return res.status(400).json({ ok: false, error: 'name requis.' });

  const db = getDB();
  db.prepare('INSERT INTO analytics_events (id, user_id, session_id, name, page, plan, props, ip) VALUES (?,?,?,?,?,?,?,?)')
    .run(uuidv4(), req.user?.sub || '', session_id || '', name, page || '', plan || '', JSON.stringify(props || {}), req.ip || '');

  res.json({ ok: true });
});

module.exports = router;
