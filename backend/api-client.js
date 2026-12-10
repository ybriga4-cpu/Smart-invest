/**
 * Smart-Invest·agency — API Client Frontend v2
 * Remplace auth.js localStorage par des vraies appels API
 *
 * INSTALLATION : remplacer auth.js par ce fichier (renommer en auth.js)
 * L'interface publique est identique — aucune modification des autres scripts.
 *
 * Configuration :
 *   window.IM_API_URL = 'http://localhost:3001'; // en développement
 *   window.IM_API_URL = 'https://api.Smart-Invest.ia'; // en production
 */

(function () {
  'use strict';

  const API_URL   = window.IM_API_URL || 'http://localhost:3001';
  const TOKEN_KEY = 'im_access_token';
  const REFR_KEY  = 'im_refresh_token';
  const USER_KEY  = 'im_user_cache';

  const PLANS = {
    gratuit: { id:'gratuit', label:'Gratuit', icon:'🌱', color:'#1A6B3C', bg:'rgba(26,107,60,.1)', aiMessages: 10,  reports: 3  },
    pro:     { id:'pro',     label:'Pro',     icon:'⚡', color:'#B8862A', bg:'rgba(184,134,42,.12)',aiMessages: 100, reports: 20 },
    premium: { id:'premium', label:'Premium', icon:'👑', color:'#1E4D6B', bg:'rgba(30,77,107,.12)',aiMessages: -1,  reports: -1 },
  };
  const PLAN_LEVEL = { gratuit:0, pro:1, premium:2 };

  // ── HTTP Helpers ──────────────────────────────────────────────────────────
  async function req(method, path, body, auth = true) {
    const headers = { 'Content-Type': 'application/json' };
    if (auth) {
      const token = localStorage.getItem(TOKEN_KEY);
      if (token) headers['Authorization'] = 'Bearer ' + token;
    }

    const res = await fetch(API_URL + path, {
      method, headers,
      body: body ? JSON.stringify(body) : undefined,
    });

    // Auto-refresh si 401 + token expiré
    if (res.status === 401 && auth) {
      const refreshed = await tryRefresh();
      if (refreshed) {
        headers['Authorization'] = 'Bearer ' + localStorage.getItem(TOKEN_KEY);
        const retry = await fetch(API_URL + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
        return retry.json();
      } else {
        AuthService.logout();
        return { ok: false, error: 'Session expirée.' };
      }
    }

    return res.json();
  }

  async function tryRefresh() {
    const refresh = localStorage.getItem(REFR_KEY);
    if (!refresh) return false;
    try {
      const res = await fetch(API_URL + '/api/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh }),
      });
      const data = await res.json();
      if (data.ok && data.access) {
        localStorage.setItem(TOKEN_KEY, data.access);
        if (data.refresh) localStorage.setItem(REFR_KEY, data.refresh);
        return true;
      }
    } catch {}
    return false;
  }

  // ── Cache utilisateur ─────────────────────────────────────────────────────
  function getCachedUser() {
    try { return JSON.parse(localStorage.getItem(USER_KEY) || 'null'); } catch { return null; }
  }
  function setCachedUser(user) {
    if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
    else localStorage.removeItem(USER_KEY);
  }

  // ── AuthService ───────────────────────────────────────────────────────────
  const AuthService = {

    // ── LOGIN ───────────────────────────────────────────────────────────────
    async login(email, password) {
      const data = await req('POST', '/api/auth/login', { email, password }, false);
      if (data.ok) {
        localStorage.setItem(TOKEN_KEY, data.access);
        if (data.refresh) localStorage.setItem(REFR_KEY, data.refresh);
        setCachedUser(data.user);
      }
      return data;
    },

    // ── REGISTER ────────────────────────────────────────────────────────────
    async register({ email, password, name, company, sector, selectedPlan }) {
      const data = await req('POST', '/api/auth/register', { email, password, name, company, sector, plan: selectedPlan || 'gratuit' }, false);
      if (data.ok) {
        localStorage.setItem(TOKEN_KEY, data.access);
        if (data.refresh) localStorage.setItem(REFR_KEY, data.refresh);
        setCachedUser(data.user);
      }
      return data;
    },

    // ── LOGOUT ──────────────────────────────────────────────────────────────
    async logout() {
      try { await req('POST', '/api/auth/logout'); } catch {}
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(REFR_KEY);
      setCachedUser(null);
      window.location.href = 'Smart-Invest_login.html';
    },

    // ── GET USER ────────────────────────────────────────────────────────────
    getUser() {
      return getCachedUser();
    },

    isLoggedIn() {
      const token = localStorage.getItem(TOKEN_KEY);
      const user  = getCachedUser();
      return !!(token && user);
    },

    getCurrentPlan() {
      const user = getCachedUser();
      if (!user) return 'gratuit';
      // Trial expiré ?
      if (user.is_trial && user.trial_end && Date.now() > user.trial_end) return 'gratuit';
      return user.plan || 'gratuit';
    },

    getPlanData(planId) {
      return PLANS[planId || this.getCurrentPlan()] || PLANS.gratuit;
    },

    getUserDisplayName() {
      const u = getCachedUser();
      return u?.name?.split(' ')[0] || u?.email?.split('@')[0] || 'Utilisateur';
    },

    // ── SYNC user depuis l'API ───────────────────────────────────────────────
    async syncUser() {
      const data = await req('GET', '/api/auth/me');
      if (data.ok) setCachedUser(data.user);
      return data;
    },

    // ── RESET PASSWORD ──────────────────────────────────────────────────────
    async resetPasswordRequest(email) {
      return req('POST', '/api/auth/forgot-password', { email }, false);
    },

    async resetPassword(token, newPassword) {
      return req('POST', '/api/auth/reset-password', { token, newPassword }, false);
    },

    // ── UPGRADE PLAN ────────────────────────────────────────────────────────
    async upgradePlan(plan, options = {}) {
      const data = await req('POST', '/api/subscriptions/upgrade', { plan, ...options });
      if (data.ok && data.user) setCachedUser(data.user);
      return data;
    },

    async cancelSubscription() {
      return req('POST', '/api/subscriptions/cancel');
    },

    // ── PROMO CODE ──────────────────────────────────────────────────────────
    async applyPromoCode(code) {
      return req('POST', '/api/subscriptions/promo', { code });
    },

    // ── USAGE TRACKING ──────────────────────────────────────────────────────
    async trackUsage(type) {
      // type: 'aiMessage' | 'report' | 'module'
      const apiType = type === 'aiMessage' ? 'aiMessage' : type;
      const data = await req('POST', '/api/subscriptions/usage/track', { type: apiType });
      return data;
    },

    // ── GUARD (route protection) ─────────────────────────────────────────────
    guard(requiredPlan = 'gratuit') {
      if (!this.isLoggedIn()) {
        const ret = encodeURIComponent(window.location.href);
        window.location.href = `Smart-Invest_login.html?return=${ret}&reason=auth`;
        return false;
      }
      const userLevel = PLAN_LEVEL[this.getCurrentPlan()] ?? 0;
      const reqLevel  = PLAN_LEVEL[requiredPlan] ?? 0;
      if (userLevel < reqLevel) {
        window.location.href = `Smart-Invest_abonnements.html?upgrade=${requiredPlan}&from=${encodeURIComponent(window.location.pathname)}`;
        return false;
      }
      return true;
    },

    canAccess(moduleFile) {
      if (!this.isLoggedIn()) return false;
      const mods = window.IM_MODULES || {};
      const mod  = mods[moduleFile];
      if (!mod) return true;
      return PLAN_LEVEL[this.getCurrentPlan()] >= PLAN_LEVEL[mod.plan];
    },

    // ── ANALYTICS ────────────────────────────────────────────────────────────
    track(name, props = {}) {
      const user = getCachedUser();
      req('POST', '/api/analytics/event', {
        name, props,
        page: window.location.pathname.split('/').pop(),
        plan: this.getCurrentPlan(),
        session_id: sessionStorage.getItem('im_sess') || (() => {
          const id = 'sess_' + Date.now().toString(36);
          sessionStorage.setItem('im_sess', id);
          return id;
        })(),
        user_id: user?.id,
      }, !!localStorage.getItem(TOKEN_KEY)).catch(() => {});
    },

    // ── UI Helpers ───────────────────────────────────────────────────────────
    getPlanBadgeHTML(planId) {
      const p = PLANS[planId || this.getCurrentPlan()];
      return `<span style="background:${p.bg};color:${p.color};border:1px solid ${p.color}30;font-family:'JetBrains Mono',monospace;font-size:9px;padding:3px 8px;border-radius:100px">${p.icon} ${p.label}</span>`;
    },
  };

  // ── Expose globalement ────────────────────────────────────────────────────
  window.AuthService = AuthService;
  window.IM_PLANS    = PLANS;

  // ── Auto-sync user au chargement ─────────────────────────────────────────
  if (AuthService.isLoggedIn()) {
    AuthService.syncUser().catch(() => {});
  }

})();
