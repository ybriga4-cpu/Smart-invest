/**
 * Smart-Invest·agency — Garde d'accès par page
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

  // Outils internes : data-acces="equipe". Le contrôle est fait par le serveur
  // (/api/demandes?verif=1), qui compare l'adresse du compte à ADMIN_EMAILS.
  // La page reste masquée tant que la réponse n'est pas arrivée.
  var equipe = scriptTag && scriptTag.getAttribute('data-acces') === 'equipe';
  if (equipe) document.documentElement.style.visibility = 'hidden';

  function refuser(titre, texte) {
    document.body.innerHTML = '<main style="max-width:560px;margin:16vh auto;padding:0 24px;font:16px/1.6 system-ui,sans-serif;color:#0B1020">' +
      '<h1 style="font-size:26px;margin:0 0 12px"></h1><p style="margin:0 0 20px"></p>' +
      '<a href="/outils.html" style="color:#2455F4;font-weight:600">Voir les outils et simulateurs</a></main>';
    document.body.style.background = '#FAFAFC';
    document.querySelector('h1').textContent = titre;
    document.querySelector('p').textContent = texte;
    document.documentElement.style.visibility = '';
  }

  async function runEquipe() {
    try {
      var token = window.AuthService && await window.AuthService.getAccessToken();
      if (!token) {
        window.location.replace('/login.html?return=' + encodeURIComponent(window.location.pathname) + '&reason=auth');
        return;
      }
      var r = await fetch('/api/demandes?verif=1', { headers: { Authorization: 'Bearer ' + token } });
      if (r.ok) { document.documentElement.style.visibility = ''; return; }
      if (r.status === 403) return refuser('Outil réservé à l\u2019équipe', 'Cet outil sert à préparer les dossiers de nos clients. Votre compte n\u2019y a pas accès.');
      refuser('Vérification impossible', 'L\u2019accès équipe n\u2019est pas configuré sur cet environnement (variable ADMIN_EMAILS).');
    } catch (e) {
      refuser('Vérification impossible', 'Le serveur ne répond pas. Réessayez dans un instant.');
    }
  }

  function runGuard() {
    if (equipe) { runEquipe(); return; }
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
