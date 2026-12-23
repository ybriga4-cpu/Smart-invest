// api/_lib/requireAuth.js
// ─────────────────────────────────────────────────────────────────────────────
// Vérification d'authentification/abonnement partagée par les routes
// serverless qui consomment du crédit payant (Anthropic, OpenAI, ElevenLabs).
//
// Le préfixe "_lib" exclut ce dossier du routage automatique de Vercel
// (tout fichier sous api/ devient normalement une route HTTP) — ce fichier
// n'est donc jamais appelable directement, seulement importé par les autres
// fonctions de ce dossier.
//
// Avant ce module, ces routes ne vérifiaient qu'un rate-limit par IP très
// contournable (changement d'IP, instances serverless multiples) : n'importe
// qui sur Internet pouvait les appeler directement sans jamais passer par
// une page du site, consommant le crédit API payé par Smart-Invest·agency.
//
// Comment ça marche : le front envoie le token de session Supabase dans
// l'en-tête "Authorization: Bearer <token>" (voir AuthService.getAccessToken()
// dans lib/auth.js). Ici, on vérifie ce token directement auprès de
// l'API Auth de Supabase (pas de vérification de signature maison, donc pas
// de risque de JWT_SECRET mal configuré), puis on relit le plan de
// l'utilisateur dans la table `profiles` EN UTILISANT CE MÊME TOKEN — ce qui
// respecte les règles RLS déjà en place pour le client web, sans avoir besoin
// d'une clé service_role côté serveur.
// ─────────────────────────────────────────────────────────────────────────────

const PLAN_LEVEL = { gratuit: 0, pro: 1, premium: 2 };

async function getAuthenticatedUser(token) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;

  if (!supabaseUrl || !anonKey) {
    throw new Error('SUPABASE_URL / SUPABASE_ANON_KEY manquantes côté serveur (variables d\'environnement Vercel)');
  }

  const res = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: anonKey,
    },
  });
  if (!res.ok) return null;
  const user = await res.json();
  return user && user.id ? user : null;
}

async function getUserPlan(token, userId) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;

  const res = await fetch(
    `${supabaseUrl}/rest/v1/profiles?id=eq.${userId}&select=plan,is_trial,trial_end`,
    {
      headers: {
        Authorization: `Bearer ${token}`, // token de l'utilisateur, pas service_role — respecte le RLS existant
        apikey: anonKey,
      },
    }
  );
  if (!res.ok) return 'gratuit';
  const rows = await res.json();
  const profile = rows && rows[0];
  if (!profile) return 'gratuit';

  // Même logique que resolveEffectivePlan() côté client (lib/auth.js) :
  // un essai expiré retombe sur "gratuit" même si la colonne plan en base
  // n'a pas encore été mise à jour.
  if (profile.is_trial && profile.trial_end && Date.now() > Number(profile.trial_end)) {
    return 'gratuit';
  }
  return profile.plan || 'gratuit';
}

/**
 * Vérifie l'authentification (et, si fourni, le plan minimum requis) pour
 * une requête entrante. En cas d'échec, envoie directement la réponse HTTP
 * appropriée (401/403) et retourne null — l'appelant doit alors `return`
 * immédiatement sans continuer le traitement :
 *
 *   const auth = await requireAuth(req, res, { minPlan: 'premium' });
 *   if (!auth) return;
 *   // ... auth.user, auth.plan, auth.token disponibles ici
 */
async function requireAuth(req, res, { minPlan } = {}) {
  const header = req.headers.authorization || req.headers.Authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Connexion requise.', code: 'AUTH_REQUIRED' });
    return null;
  }
  const token = header.slice('Bearer '.length).trim();

  let user;
  try {
    user = await getAuthenticatedUser(token);
  } catch (err) {
    console.error('[requireAuth] Erreur de vérification du token:', err);
    res.status(500).json({ error: 'Erreur serveur lors de la vérification de session.' });
    return null;
  }

  if (!user) {
    res.status(401).json({ error: 'Session invalide ou expirée. Reconnectez-vous.', code: 'AUTH_REQUIRED' });
    return null;
  }

  if (!minPlan) {
    return { user, token, plan: null };
  }

  const plan = await getUserPlan(token, user.id);
  const userLevel = PLAN_LEVEL[plan] ?? 0;
  const reqLevel = PLAN_LEVEL[minPlan] ?? 0;

  if (userLevel < reqLevel) {
    res.status(403).json({
      error: `Fonctionnalité réservée au plan ${minPlan}. Votre plan actuel : ${plan}.`,
      code: 'PLAN_REQUIRED',
      requiredPlan: minPlan,
      currentPlan: plan,
    });
    return null;
  }

  return { user, token, plan };
}

module.exports = { requireAuth, getAuthenticatedUser, getUserPlan, PLAN_LEVEL };
