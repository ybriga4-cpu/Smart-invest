/**
 * Smart-Invest·agency — Configuration front-end partagée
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

  // Plus de modules payants : les outils publics sont libres, les outils internes
  // sont protégés par lib/guard.js (data-acces="equipe").
  window.IM_MODULES = {};
})();
