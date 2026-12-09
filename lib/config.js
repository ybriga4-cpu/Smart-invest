/**
 * Smart-Invest.ia — Configuration front-end partagée
 * Chargée AVANT lib/auth.js sur chaque page qui en a besoin.
 *
 * Authentification : Supabase Auth natif (plus de backend Express à part).
 * SUPABASE_ANON_KEY est une clé PUBLIQUE, conçue pour être exposée côté
 * navigateur — la sécurité réelle est assurée par les règles RLS (Row Level
 * Security) posées sur la table profiles, pas par le secret de cette clé.
 */
(function () {
  'use strict';

  window.SUPABASE_URL = 'https://fcqqvlzzqqptenrculsy.supabase.co';
  window.SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZjcXF2bHp6cXFwdGVucmN1bHN5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODkyOTU2MTcsImV4cCI6MjEwNDg3MTYxN30.RbwU_Ip26OJoQ5kT8JsJGh6TAxZ-3VZWdXBK7tpyCbI';

  // Associe un fichier de module à un plan minimum requis, utilisé par
  // AuthService.canAccess() (ex: pour griser des liens dans un menu avant
  // même que l'utilisateur clique). Le contrôle réel d'accès à l'ouverture
  // de chaque page reste fait par lib/guard.js via l'attribut data-plan de
  // son <script>, indépendamment de cette liste.
  window.IM_MODULES = {
    'cockpit_management.html': { plan: 'pro' },
    'charte_investissements.html': { plan: 'pro' },
    'business_plans_et_bilans.html': { plan: 'pro' },
    'doc-generator.html': { plan: 'pro' },
    'architecture_de_projets.html': { plan: 'pro' },
    'lean_six_sigma_tools.html': { plan: 'pro' },
    'gis_foncier.html': { plan: 'pro' },
    'options_contractuelles.html': { plan: 'pro' },
    'scoring_esg_rse.html': { plan: 'pro' },
    'simulateur_tnb.html': { plan: 'pro' },
    'van_et_tri.html': { plan: 'pro' },
    'rapports_b2b.html': { plan: 'premium' },
    'agent_ia_conseil.html': { plan: 'premium' },
    'dashboard_projets.html': { plan: 'premium' },
    'live_data_invest.html': { plan: 'premium' },
    'parcours_communaute.html': { plan: 'premium' },
  };
})();
