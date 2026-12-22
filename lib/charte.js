/* lib/charte.js — règles d'éligibilité et primes de la Charte de l'investissement.
 * Source unique pour stopgo.html et simulateur_fiscal.html.
 *
 * Dispositif TPME : décret n° 2-25-342 (projets de 1 à 50 MDH).
 * Dispositif principal : décret n° 2-23-1 (≥ 50 MDH et ≥ 50 emplois, ou ≥ 150 emplois).
 * Barèmes relevés le 22/12/2026 :
 *   https://casainvest.ma/fr/charte-de-l%e2%80%99investissement
 *   https://investangier.com/wp-content/uploads/2026/04/Dispositif-TPME-Fr-fn_compressed-1.pdf
 */
(function (root) {
  'use strict';

  var MDH = 1000000;
  var PLAFOND = 30; // % du montant primable, toutes primes cumulées

  // Taux connus, ou fourchette quand l'utilisateur ne sait pas encore.
  var TERRITOIRE = { A: [10, 10], B: [15, 15], aucune: [0, 0], inconnu: [0, 15] };

  function primeEmploi(regime, ratio) {
    if (regime === 'tpme') return ratio > 10 ? 10 : ratio > 5 ? 7 : ratio >= 2 ? 5 : 0;
    return ratio > 3 ? 10 : ratio > 1.5 ? 7 : ratio > 1 ? 5 : 0;
  }

  /**
   * p.montant     investissement total en MAD
   * p.emplois     emplois stables créés
   * p.apport      fonds propres en % du montant
   * p.ca          'tpme' (1 à 200 MDH) | 'nouvelle' (moins de 3 ans) | 'micro' (< 1 MDH) | 'grande' (> 200 MDH)
   * p.tourisme    true si l'activité est touristique
   * p.territoire  'A' | 'B' | 'aucune' | 'inconnu'
   * p.prioritaire 'oui' | 'non' | 'inconnu'
   */
  function evaluer(p) {
    var montant = Math.max(0, Number(p.montant) || 0);
    var emplois = Math.max(0, Math.floor(Number(p.emplois) || 0));
    var apport = Math.max(0, Number(p.apport) || 0);
    var ratio = montant > 0 ? emplois / (montant / MDH) : 0;
    var r = { montant: montant, emplois: emplois, ratio: ratio, regime: null, verdict: 'stop', manques: [], motifs: [] };

    if (emplois >= 150 || (montant >= 50 * MDH && emplois >= 50)) {
      r.regime = 'principal';
    } else if (montant >= MDH && montant <= 50 * MDH && (p.ca === 'tpme' || p.ca === 'nouvelle')) {
      r.regime = 'tpme';
    }
    if (montant === 0) { r.regime = null; r.motifs.push('Indiquez le montant de votre investissement.'); return r; }

    if (!r.regime) {
      if (montant < MDH) r.motifs.push("Le dispositif TPME commence à 1 million de dirhams d'investissement.");
      else if (montant > 50 * MDH) r.motifs.push('Au-delà de 50 millions de dirhams, il faut créer au moins 50 emplois stables.');
      else if (p.ca === 'grande') r.motifs.push("Le dispositif TPME est réservé aux entreprises dont le chiffre d'affaires ne dépasse pas 200 millions de dirhams.");
      else r.motifs.push("Le dispositif TPME demande un chiffre d'affaires d'au moins 1 million de dirhams, sauf pour une entreprise récente.");
      return r;
    }

    if (r.regime === 'tpme') {
      var seuil = p.tourisme ? 1 : 1.5;
      // arrondi avant ceil : évite 7.000000001 -> 8
      var requis = Math.ceil(Number((seuil * montant / MDH).toFixed(6)));
      r.emploisRequis = requis;
      if (emplois < requis) r.manques.push('Prévoir ' + (requis - emplois) + ' emploi(s) stable(s) de plus : ' + requis + ' au minimum pour ce montant.');
      if (apport < 10) r.manques.push('Porter les fonds propres à 10 % au moins du montant du projet.');
    }

    var e = primeEmploi(r.regime, ratio);
    var t = TERRITOIRE[p.territoire] || TERRITOIRE.inconnu;
    var tauxS = r.regime === 'tpme' ? 10 : 5;
    var s = p.prioritaire === 'oui' ? [tauxS, tauxS] : p.prioritaire === 'non' ? [0, 0] : [0, tauxS];
    r.primes = { emploi: [e, e], territoire: t, secteur: s };
    r.totalMin = Math.min(PLAFOND, e + t[0] + s[0]);
    r.totalMax = Math.min(PLAFOND, e + t[1] + s[1]);
    r.montantMin = montant * r.totalMin / 100;
    r.montantMax = montant * r.totalMax / 100;
    r.verdict = r.manques.length ? 'conditionnel' : 'go';
    return r;
  }

  var api = { evaluer: evaluer, PLAFOND: PLAFOND };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SICharte = api;
})(typeof window !== 'undefined' ? window : globalThis);
