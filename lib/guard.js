/**
 * Smart-Invest agency — Garde d'accès par page
 *
 * Usage (déjà en place dans les pages "Pro"/"Premium") :
 *   <script src="lib/config.js"></script>
 *   <script src="lib/auth.js"></script>
 *   <script src="lib/guard.js" data-plan="pro"></script>
 *
 * Doit être chargé APRÈS lib/config.js et lib/auth.js. Redirige vers la
 * connexion si l'utilisateur n'est pas identifié, ou vers la page
 * d'abonnement si son plan actuel est insuffisant. Ne fait rien si aucune
 * de ces deux redirections n'est nécessaire.
 */
(function () {
  'use strict';

  var scriptTag = document.currentScript;
  var requiredPlan = (scriptTag && scriptTag.getAttribute('data-plan')) || 'gratuit';

  function runGuard() {
    if (!window.AuthService) {
      console.error(
        '[guard.js] AuthService introuvable — vérifiez que lib/config.js et ' +
        'lib/auth.js sont bien inclus AVANT lib/guard.js sur cette page.'
      );
      return;
    }
    // AuthService.guard() gère lui-même les redirections (login / upgrade).
    // C'est désormais une fonction async (Supabase Auth) — on ne bloque pas
    // dessus (elle redirige elle-même quand nécessaire), mais on capture une
    // éventuelle erreur réseau pour ne pas la laisser remonter en silence.
    window.AuthService.guard(requiredPlan).catch(function (err) {
      console.error('[guard.js] Erreur lors de la vérification d\'accès :', err);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', runGuard);
  } else {
    runGuard();
  }
})();
