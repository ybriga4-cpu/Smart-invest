/**
 * Smart-Invest·agency — Serveur Principal
 * Node.js + Express + SQLite
 *
 * Démarrage : node server.js
 * Dev avec rechargement : npx nodemon server.js
 */

require('dotenv').config();

const express     = require('express');
const cors        = require('cors');
const helmet      = require('helmet');
const rateLimit   = require('express-rate-limit');
const path        = require('path');

const app = express();

// ── SÉCURITÉ ──────────────────────────────────────────────────────────────────
app.use(helmet({
  contentSecurityPolicy: false, // désactivé car le frontend utilise inline scripts
  crossOriginEmbedderPolicy: false,
}));

app.use(cors({
  origin: [
    process.env.FRONTEND_URL || 'http://localhost:5500',
    'http://127.0.0.1:5500',
    'http://localhost:3000',
  ],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Admin-Key'],
}));

// ── RATE LIMITING ─────────────────────────────────────────────────────────────
const globalLimit = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000'), // 15 min
  max:      parseInt(process.env.RATE_LIMIT_MAX || '200'),
  message:  { ok: false, error: 'Trop de requêtes. Réessayez dans quelques minutes.' },
  standardHeaders: true, legacyHeaders: false,
});

const authLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max:      parseInt(process.env.RATE_LIMIT_AUTH_MAX || '10'),
  message:  { ok: false, error: 'Trop de tentatives de connexion. Réessayez dans 15 minutes.' },
  skipSuccessfulRequests: true,
});

app.use('/api', globalLimit);
app.use('/api/auth/login',           authLimit);
app.use('/api/auth/register',        authLimit);
app.use('/api/auth/forgot-password', authLimit);

// ── BODY PARSERS ──────────────────────────────────────────────────────────────
// Note: Stripe webhook nécessite raw body — donc placé avant json()
app.use('/api/subscriptions/stripe/webhook', express.raw({ type: 'application/json' }));
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

// ── INIT DB ───────────────────────────────────────────────────────────────────
const { getDB } = require('./database');
getDB(); // Initialise le schéma au démarrage

// ── ROUTES API ────────────────────────────────────────────────────────────────
const authRoutes  = require('./routes/auth');
const subRoutes   = require('./routes/subscriptions');
const adminRoutes   = require('./routes/admin');
const calculsRoutes = require('./routes/calculs');

app.use('/api/auth',          authRoutes);
app.use('/api/subscriptions', subRoutes);
app.use('/api/admin',         adminRoutes);
app.use('/api/calculs',       calculsRoutes);

// ── ROUTE ANALYTICS PUBLIQUE (pour le frontend) ───────────────────────────────
app.post('/api/analytics/event', require('./middleware/auth').optionalAuth, (req, res) => {
  const { getDB } = require('./database');
  const { v4 } = require('uuid');
  const { name, page, plan, props, session_id } = req.body;
  if (!name) return res.status(400).json({ ok: false });
  getDB().prepare('INSERT INTO analytics_events (id, user_id, session_id, name, page, plan, props, ip) VALUES (?,?,?,?,?,?,?,?)')
    .run(v4(), req.user?.sub || '', session_id || '', name, page || '', plan || '', JSON.stringify(props || {}), req.ip || '');
  res.json({ ok: true });
});

// ── HEALTHCHECK ───────────────────────────────────────────────────────────────
app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    version: '2.0.0',
    env: process.env.NODE_ENV,
    db: 'SQLite WAL',
    stripe: !!process.env.STRIPE_SECRET_KEY,
    smtp: !!process.env.SMTP_USER,
    timestamp: new Date().toISOString(),
  });
});

// ── 404 ───────────────────────────────────────────────────────────────────────
app.use('/api/{*splat}', (req, res) => {
  res.status(404).json({ ok: false, error: `Route ${req.method} ${req.path} introuvable.` });
});

// ── ERREUR GLOBALE ────────────────────────────────────────────────────────────
app.use((err, req, res, next) => {
  console.error('[ERROR]', err.message, err.stack?.split('\n')[1]);
  res.status(500).json({ ok: false, error: process.env.NODE_ENV === 'production' ? 'Erreur serveur.' : err.message });
});

// ── DÉMARRAGE ─────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3001;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`
╔══════════════════════════════════════════════════════╗
║  Smart-Invest·agency — Serveur Backend v2.0               ║
║  Port   : ${PORT}                                       ║
║  Mode   : ${(process.env.NODE_ENV || 'development').padEnd(43)}║
║  DB     : SQLite (${process.env.DB_PATH || './data/Smart-Invest.db'})    ║
║  Stripe : ${process.env.STRIPE_SECRET_KEY ? '✓ Configuré' : '✗ Non configuré (paiements manuels)'}                 ║
║  SMTP   : ${process.env.SMTP_USER ? '✓ ' + process.env.SMTP_HOST : '✗ Non configuré (emails simulés)'}  ║
╚══════════════════════════════════════════════════════╝
  `);
});

module.exports = app;
