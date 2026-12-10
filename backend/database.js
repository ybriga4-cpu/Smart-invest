/**
 * Smart-Invest agency — Base de données SQLite
 * Compatible PostgreSQL via migration (même schéma)
 */

const path = require('path');
const fs   = require('fs');

// ── Chargement SQLite (natif Node 22 ou module) ─────────────────────────────
let db;

function getDB() {
  if (db) return db;

  const dbPath = process.env.DB_PATH || './data/Smart-Invest.db';
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  // Utiliser le module SQLite natif de Node 22
  const { DatabaseSync } = require('node:sqlite');
  db = new DatabaseSync(dbPath);

  // Activer WAL pour meilleures performances (fallback DELETE si erreur)
  try {
    db.exec('PRAGMA journal_mode = WAL;');
  } catch {
    db.exec('PRAGMA journal_mode = DELETE;');
  }
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA synchronous = NORMAL;');

  initSchema();
  return db;
}

// ── SCHÉMA ──────────────────────────────────────────────────────────────────
function initSchema() {
  db.exec(`

    -- ── UTILISATEURS ────────────────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS users (
      id              TEXT PRIMARY KEY,
      email           TEXT UNIQUE NOT NULL,
      name            TEXT NOT NULL,
      password_hash   TEXT NOT NULL,
      company         TEXT DEFAULT '',
      sector          TEXT DEFAULT '',
      plan            TEXT DEFAULT 'gratuit' CHECK(plan IN ('gratuit','pro','premium')),
      plan_start      INTEGER,
      is_trial        INTEGER DEFAULT 0,
      trial_end       INTEGER,
      cancel_requested INTEGER DEFAULT 0,
      cancel_at       INTEGER,
      stripe_customer_id TEXT,
      stripe_subscription_id TEXT,
      billing_cycle   TEXT DEFAULT 'monthly' CHECK(billing_cycle IN ('monthly','annual')),
      failed_attempts INTEGER DEFAULT 0,
      locked_until    INTEGER,
      reset_token     TEXT,
      reset_expiry    INTEGER,
      email_verified  INTEGER DEFAULT 0,
      verify_token    TEXT,
      last_login      INTEGER,
      onboarding_done INTEGER DEFAULT 0,
      onboarding_profile TEXT DEFAULT '{}',
      preferences     TEXT DEFAULT '{"lang":"fr","currency":"MAD","notifications":true}',
      created_at      INTEGER DEFAULT (unixepoch() * 1000),
      updated_at      INTEGER DEFAULT (unixepoch() * 1000)
    );

    -- ── USAGE ───────────────────────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS usage (
      id            TEXT PRIMARY KEY,
      user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      period        TEXT NOT NULL,  -- 'YYYY-MM'
      ai_messages   INTEGER DEFAULT 0,
      reports       INTEGER DEFAULT 0,
      modules_opened INTEGER DEFAULT 0,
      created_at    INTEGER DEFAULT (unixepoch() * 1000),
      UNIQUE(user_id, period)
    );

    -- ── SESSIONS ────────────────────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS sessions (
      id          TEXT PRIMARY KEY,
      user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash  TEXT NOT NULL,
      device      TEXT DEFAULT '',
      ip          TEXT DEFAULT '',
      user_agent  TEXT DEFAULT '',
      expires_at  INTEGER NOT NULL,
      created_at  INTEGER DEFAULT (unixepoch() * 1000)
    );

    -- ── REFRESH TOKENS ──────────────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS refresh_tokens (
      id          TEXT PRIMARY KEY,
      user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash  TEXT NOT NULL UNIQUE,
      expires_at  INTEGER NOT NULL,
      revoked     INTEGER DEFAULT 0,
      created_at  INTEGER DEFAULT (unixepoch() * 1000)
    );

    -- ── PROMO CODES ─────────────────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS promo_codes (
      id          TEXT PRIMARY KEY,
      code        TEXT UNIQUE NOT NULL,
      plan        TEXT NOT NULL,
      days        INTEGER NOT NULL DEFAULT 30,
      max_uses    INTEGER DEFAULT 1,
      uses        INTEGER DEFAULT 0,
      expires_at  INTEGER,
      active      INTEGER DEFAULT 1,
      created_by  TEXT,
      created_at  INTEGER DEFAULT (unixepoch() * 1000)
    );

    -- ── PROMO USES ──────────────────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS promo_uses (
      id          TEXT PRIMARY KEY,
      code_id     TEXT NOT NULL REFERENCES promo_codes(id),
      user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      used_at     INTEGER DEFAULT (unixepoch() * 1000),
      UNIQUE(code_id, user_id)
    );

    -- ── PAYMENTS ────────────────────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS payments (
      id                TEXT PRIMARY KEY,
      user_id           TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      stripe_payment_id TEXT,
      amount_mad        INTEGER NOT NULL,
      amount_cents      INTEGER,
      currency          TEXT DEFAULT 'MAD',
      plan              TEXT NOT NULL,
      billing_cycle     TEXT DEFAULT 'monthly',
      status            TEXT DEFAULT 'pending' CHECK(status IN ('pending','succeeded','failed','refunded')),
      invoice_url       TEXT,
      metadata          TEXT DEFAULT '{}',
      created_at        INTEGER DEFAULT (unixepoch() * 1000)
    );

    -- ── ANNOUNCEMENTS ───────────────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS announcements (
      id          TEXT PRIMARY KEY,
      title       TEXT NOT NULL,
      body        TEXT NOT NULL,
      type        TEXT DEFAULT 'banner',
      target      TEXT DEFAULT 'all',
      color       TEXT DEFAULT 'gold',
      cta_label   TEXT,
      cta_url     TEXT,
      dismissible INTEGER DEFAULT 1,
      active      INTEGER DEFAULT 1,
      start_date  TEXT,
      end_date    TEXT,
      created_at  INTEGER DEFAULT (unixepoch() * 1000)
    );

    -- ── ANALYTICS EVENTS ────────────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS analytics_events (
      id        TEXT PRIMARY KEY,
      user_id   TEXT REFERENCES users(id) ON DELETE SET NULL,
      session_id TEXT,
      name      TEXT NOT NULL,
      page      TEXT,
      plan      TEXT,
      props     TEXT DEFAULT '{}',
      ip        TEXT,
      created_at INTEGER DEFAULT (unixepoch() * 1000)
    );

    -- ── INDEXES ─────────────────────────────────────────────────────────────
    CREATE INDEX IF NOT EXISTS idx_users_email        ON users(email);
    CREATE INDEX IF NOT EXISTS idx_sessions_user      ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_expires   ON sessions(expires_at);
    CREATE INDEX IF NOT EXISTS idx_usage_user_period  ON usage(user_id, period);
    CREATE INDEX IF NOT EXISTS idx_payments_user      ON payments(user_id);
    CREATE INDEX IF NOT EXISTS idx_analytics_user     ON analytics_events(user_id);
    CREATE INDEX IF NOT EXISTS idx_analytics_name     ON analytics_events(name);
    CREATE INDEX IF NOT EXISTS idx_promo_code         ON promo_codes(code);

  `);

  // Seed codes promo de démo
  const existing = db.prepare('SELECT COUNT(*) as n FROM promo_codes').get();
  if (existing.n === 0) {
    const { v4: uuidv4 } = require('uuid');
    const seedCodes = [
      { code: 'PRO2025-MAROC', plan: 'pro',     days: 30 },
      { code: 'INVEST-TEST',   plan: 'pro',     days: 7  },
      { code: 'PREMIUM-DEMO',  plan: 'premium', days: 14 },
    ];
    const ins = db.prepare(`
      INSERT INTO promo_codes (id, code, plan, days, max_uses, created_by)
      VALUES (?, ?, ?, ?, 100, 'system')
    `);
    seedCodes.forEach(c => ins.run(uuidv4(), c.code, c.plan, c.days));
  }

  console.log('[DB] ✓ Schéma initialisé — SQLite WAL mode');
}

// ── HELPERS ──────────────────────────────────────────────────────────────────
function getCurrentPeriod() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;
}

function getOrCreateUsage(userId) {
  const db = getDB();
  const period = getCurrentPeriod();
  const { v4: uuidv4 } = require('uuid');

  let row = db.prepare('SELECT * FROM usage WHERE user_id = ? AND period = ?').get(userId, period);
  if (!row) {
    db.prepare('INSERT INTO usage (id, user_id, period) VALUES (?, ?, ?)').run(uuidv4(), userId, period);
    row = db.prepare('SELECT * FROM usage WHERE user_id = ? AND period = ?').get(userId, period);
  }
  return row;
}

module.exports = { getDB, getCurrentPeriod, getOrCreateUsage };
