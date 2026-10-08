/**
 * Smart-Invest.ia — Client d'authentification (Supabase Auth natif)
 *
 * Remplace l'ancienne version qui appelait un backend Express séparé
 * (jamais déployé). Ici, l'inscription/connexion/session sont gérées
 * directement par Supabase depuis le navigateur — aucun serveur à
 * maintenir pour l'auth.
 *
 * L'interface publique (window.AuthService.login/register/logout/
 * isLoggedIn/guard/canAccess) est IDENTIQUE à l'ancienne version : aucune
 * modification nécessaire dans login.html, sign_in_register.html ou tout
 * autre script qui l'utilise déjà.
 *
 * Prérequis : lib/config.js doit être chargé AVANT ce fichier (fournit
 * window.SUPABASE_URL et window.SUPABASE_ANON_KEY).
 */
(function () {
  'use strict';

  // Version ÉPINGLÉE (sécurité) : "@2" chargeait automatiquement toute nouvelle
  // version publiée sur le CDN — un paquet compromis aurait été exécuté sur
  // toutes les pages, avec accès aux sessions. Mettre à jour volontairement.
  const SUPABASE_JS_CDN = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.116.0/dist/umd/supabase.js';

  // ── Cookie de session lu par le serveur (api/page.js) ──────────────────
  // Supabase garde la session dans localStorage, invisible du serveur. Les
  // pages Pro/Premium/admin étant désormais servies par une fonction serveur
  // qui vérifie l'abonnement AVANT d'envoyer le HTML, on recopie le jeton
  // d'accès (le même que celui déjà présent dans localStorage) dans un cookie
  // de courte durée, renouvelé à chaque rafraîchissement de session.
  const SESSION_COOKIE = 'si_at';
  function syncSessionCookie(session) {
    try {
      const secure = location.protocol === 'https:' ? '; Secure' : '';
      if (session && session.access_token) {
        const maxAge = Math.max(60, Math.floor((session.expires_at || 0) - Date.now() / 1000));
        document.cookie = `${SESSION_COOKIE}=${session.access_token}; Path=/; Max-Age=${maxAge}; SameSite=Lax${secure}`;
      } else {
        document.cookie = `${SESSION_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax${secure}`;
      }
    } catch (e) {}
  }

  // Charge la librairie Supabase depuis un CDN si elle n'est pas déjà
  // présente sur la page — évite d'avoir à modifier chaque fichier HTML
  // pour ajouter un <script> supplémentaire.
  function loadSupabaseLib() {
    return new Promise((resolve, reject) => {
      if (window.supabase && window.supabase.createClient) return resolve();
      const existing = document.querySelector(`script[src="${SUPABASE_JS_CDN}"]`);
      if (existing) {
        existing.addEventListener('load', resolve);
        existing.addEventListener('error', reject);
        return;
      }
      const s = document.createElement('script');
      s.src = SUPABASE_JS_CDN;
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  let clientPromise = null;
  function getClient() {
    if (!clientPromise) {
      clientPromise = loadSupabaseLib().then(() => {
        if (!window.SUPABASE_URL || !window.SUPABASE_ANON_KEY) {
          throw new Error('SUPABASE_URL / SUPABASE_ANON_KEY manquants — lib/config.js est-il bien chargé avant lib/auth.js ?');
        }
        const client = window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_ANON_KEY);
        client.auth.onAuthStateChange((_event, session) => syncSessionCookie(session));
        client.auth.getSession().then(({ data }) => syncSessionCookie(data && data.session)).catch(() => {});
        return client;
      });
    }
    return clientPromise;
  }

  const PLAN_LEVEL = { gratuit: 0, pro: 1, premium: 2 };
  const USER_CACHE_KEY = 'sia_user_cache';

  function cacheUser(profile) {
    try { localStorage.setItem(USER_CACHE_KEY, JSON.stringify(profile)); } catch {}
  }
  function getCachedUser() {
    try { return JSON.parse(localStorage.getItem(USER_CACHE_KEY) || 'null'); } catch { return null; }
  }
  function clearCachedUser() {
    try { localStorage.removeItem(USER_CACHE_KEY); } catch {}
  }

  async function fetchProfile(client, userId) {
    const { data, error } = await client.from('profiles').select('*').eq('id', userId).single();
    if (error) return null;
    return data;
  }

  const AuthService = {
    // ── LOGIN ────────────────────────────────────────────────────────────
    async login(email, password) {
      try {
        const client = await getClient();
        const { data, error } = await client.auth.signInWithPassword({ email, password });
        if (error) return { ok: false, error: traduireErreur(error) };

        const profile = await fetchProfile(client, data.user.id);
        cacheUser(profile);
        return { ok: true, user: profile };
      } catch (e) {
        return { ok: false, error: 'Erreur de connexion. Réessayez.' };
      }
    },

    // ── REGISTER ─────────────────────────────────────────────────────────
    async register({ email, password, name, company, sector, selectedPlan }) {
      try {
        const client = await getClient();
        const { data, error } = await client.auth.signUp({
          email,
          password,
          options: { data: { name: name || '' } },
        });
        if (error) return { ok: false, error: traduireErreur(error) };

        // Le trigger Postgres (handle_new_user) crée déjà la ligne profiles
        // de base ; on la complète ici avec les champs du formulaire.
        if (data.user) {
          // SÉCURITÉ : la colonne "plan" n'est plus jamais écrite depuis le
          // navigateur (elle est verrouillée en base par le trigger de
          // supabase/migrations/20261008_securite_profiles.sql). Un compte
          // démarre en "gratuit" ; seul le serveur (paiement validé / admin
          // avec la clé service_role) peut changer le plan.
          await client.from('profiles').update({
            name: name || '',
            company: company || '',
            sector: sector || '',
            updated_at: Date.now(),
          }).eq('id', data.user.id);
        }

        // Si la confirmation email est activée sur le projet Supabase,
        // data.session sera null ici — l'utilisateur devra confirmer son
        // email avant de pouvoir se connecter.
        if (!data.session) {
          return { ok: true, needsEmailConfirmation: true, message: 'Vérifiez votre boîte mail pour confirmer votre compte.' };
        }

        const profile = await fetchProfile(client, data.user.id);
        cacheUser(profile);
        return { ok: true, user: profile };
      } catch (e) {
        return { ok: false, error: 'Erreur lors de la création du compte.' };
      }
    },

    // ── LOGOUT ───────────────────────────────────────────────────────────
    async logout() {
      try {
        const client = await getClient();
        await client.auth.signOut();
      } catch {}
      syncSessionCookie(null);
      clearCachedUser();
      window.location.href = 'login.html';
    },

    // ── SESSION ──────────────────────────────────────────────────────────
    async isLoggedIn() {
      try {
        const client = await getClient();
        const { data } = await client.auth.getSession();
        return !!data.session;
      } catch {
        return false;
      }
    },

    async getCurrentUser() {
      try {
        const client = await getClient();
        const { data } = await client.auth.getSession();
        if (!data.session) return null;
        const profile = await fetchProfile(client, data.session.user.id);
        cacheUser(profile);
        return profile;
      } catch {
        return getCachedUser();
      }
    },

    // ── TOKEN D'ACCÈS (pour appeler les routes /api/* protégées) ────────────
    // Les fonctions serverless Vercel (api/assistant.js, api/agent-proxy.js,
    // etc.) vérifient ce token côté serveur avant de consommer du crédit
    // Anthropic/OpenAI/ElevenLabs. Retourne null si personne n'est connecté
    // — à vérifier avant d'appeler une route protégée, pour afficher une
    // invite de connexion plutôt qu'un appel voué à échouer avec un 401.
    async getAccessToken() {
      try {
        const client = await getClient();
        const { data } = await client.auth.getSession();
        return data.session ? data.session.access_token : null;
      } catch {
        return null;
      }
    },

    // ── GUARD DE PAGE (appelé par lib/guard.js) ────────────────────────────
    // Async — lib/guard.js doit faire `await AuthService.guard(...)`.
    async guard(requiredPlan) {
      const client = await getClient();
      const { data } = await client.auth.getSession();

      if (!data.session) {
        const ret = encodeURIComponent(window.location.pathname);
        window.location.href = `login.html?return=${ret}&reason=auth`;
        return false;
      }

      const profile = await fetchProfile(client, data.session.user.id);
      const effectivePlan = resolveEffectivePlan(profile);
      const userLevel = PLAN_LEVEL[effectivePlan] ?? 0;
      const reqLevel  = PLAN_LEVEL[requiredPlan] ?? 0;

      if (userLevel < reqLevel) {
        window.location.href = `abonnements.html?upgrade=${requiredPlan}&from=${encodeURIComponent(window.location.pathname)}`;
        return false;
      }
      return true;
    },

    // ── VISIBILITÉ DE LIEN (menus) ──────────────────────────────────────
    canAccess(moduleFile) {
      const modules = window.IM_MODULES || {};
      const entry = modules[moduleFile];
      if (!entry) return true; // module non listé = pas de restriction connue
      const cached = getCachedUser();
      const effectivePlan = cached ? resolveEffectivePlan(cached) : 'gratuit';
      return (PLAN_LEVEL[effectivePlan] ?? 0) >= (PLAN_LEVEL[entry.plan] ?? 0);
    },

    // ── PLAN COURANT (lecture rapide, depuis le cache local) ────────────
    // Usage UI uniquement (afficher/masquer un bouton) — jamais pour du
    // contrôle d'accès réel, qui doit toujours passer par guard() (vérifié
    // côté Supabase, pas depuis un cache modifiable par l'utilisateur).
    getCurrentPlanCached() {
      const cached = getCachedUser();
      return cached ? resolveEffectivePlan(cached) : 'gratuit';
    },

    // ── Compatibilité avec l'ancienne API synchrone ─────────────────────────
    // onboarding.html, mapping_portal.html (via lib/portail-auth-patch.js) et
    // admin/investmaroc_backoffice.html appellent encore getUser() /
    // getCurrentPlan(), supprimées lors du passage à Supabase : ces pages
    // levaient « AuthService.getUser is not a function ». Lecture du cache
    // local uniquement — affichage, jamais contrôle d'accès.
    getUser() {
      return getCachedUser();
    },

    getCurrentPlan() {
      return this.getCurrentPlanCached();
    },
  };

  function resolveEffectivePlan(profile) {
    if (!profile) return 'gratuit';
    if (profile.is_trial && profile.trial_end && Date.now() > profile.trial_end) {
      return 'gratuit'; // essai expiré — le vrai downgrade en base se fait à la prochaine vérification serveur (Edge Function), ceci n'affecte que l'affichage
    }
    return profile.plan || 'gratuit';
  }

  function traduireErreur(error) {
    const msg = error.message || '';
    if (msg.includes('Invalid login credentials')) return 'Email ou mot de passe incorrect.';
    if (msg.includes('User already registered')) return 'Un compte existe déjà avec cet email.';
    if (msg.includes('Password should be at least')) return 'Mot de passe trop court (8 caractères minimum).';
    return msg || 'Une erreur est survenue.';
  }

  window.AuthService = AuthService;
})();
