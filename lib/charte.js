/* lib/charte.js — règles d'éligibilité et primes de la Charte de l'investissement.
 * Source unique pour l'accueil, eligibilite.html et simulateur_fiscal.html.
 *
 * Dispositif TPME : décret n° 2-25-342, arrêtés 3-51-25 à 3-54-25 (projets de 1 à moins de 50 MDH).
 * Dispositif principal : décret n° 2-23-1 (≥ 50 MDH et ≥ 50 emplois, ou ≥ 150 emplois).
 * Barèmes et listes relevés le 23/12/2026 :
 *   https://casainvest.ma/fr/charte-de-l%e2%80%99investissement
 *   https://investangier.com/wp-content/uploads/2026/04/Dispositif-TPME-Fr-fn_compressed-1.pdf
 *   https://medias24.com/2025/11/08/tpme-arretes-dispositif-soutien-investissement-publies/ (provinces)
 *   https://www.tamwilcom.ma/nos-solutions/tres-petites-entreprises-accueil/damane-intelak
 *   https://www.ccg.ma/fr/votre-projet/mdm-invest
 */
(function (root) {
  'use strict';

  var MDH = 1000000;
  var PLAFOND = 30; // % du montant primable, toutes primes cumulées

  // Taux connus, ou fourchette quand l'utilisateur ne sait pas encore.
  var TERRITOIRE = { A: [10, 10], B: [15, 15], aucune: [0, 0], inconnu: [0, 15] };

  // Arrêté n° 3-54-25 : 36 provinces à 10 %, 24 à 15 %. Les 15 autres n'ouvrent pas droit à cette prime.
  var PROVINCES = {
    A: ['Al Haouz', 'Béni Mellal', 'Berkane', 'Boulemane', 'Chefchaouen', 'Chichaoua', 'Chtouka-Aït Baha', 'El Hajeb', 'El Kelâa des Sraghna', 'Essaouira', 'Fès', 'Fquih Ben Salah', 'Ifrane', 'Inezgane-Aït Melloul', 'Khémisset', 'Khénifra', 'Khouribga', 'Laâyoune', 'Larache', "M'diq-Fnideq", 'Meknès', 'Nador', 'Ouarzazate', 'Oued Ed-Dahab', 'Ouezzane', 'Rehamna', 'Safi', 'Salé', 'Sefrou', 'Sidi Bennour', 'Sidi Kacem', 'Sidi Slimane', 'Taroudant', 'Taza', 'Tétouan', 'Youssoufia'],
    B: ['Al Hoceima', 'Aousserd', 'Assa-Zag', 'Azilal', 'Boujdour', 'Driouch', 'Errachidia', 'Es-Semara', 'Figuig', 'Guelmim', 'Guercif', 'Jerada', 'Midelt', 'Moulay Yacoub', 'Oujda-Angad', 'Sidi Ifni', 'Tan-Tan', 'Taounate', 'Taourirt', 'Tarfaya', 'Tata', 'Tinghir', 'Tiznit', 'Zagora'],
    aucune: ['Agadir Ida-Ou-Tanane', 'Benslimane', 'Berrechid', 'Casablanca', 'El Jadida', 'Fahs-Anjra', 'Kénitra', 'Marrakech', 'Médiouna', 'Mohammedia', 'Nouaceur', 'Rabat', 'Settat', 'Skhirate-Témara', 'Tanger-Assilah']
  };
  function territoireDe(province) {
    for (var k in PROVINCES) if (PROVINCES[k].indexOf(province) >= 0) return k;
    return 'inconnu';
  }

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
    } else if (montant >= MDH && montant < 50 * MDH && (p.ca === 'tpme' || p.ca === 'nouvelle')) {
      r.regime = 'tpme';
    }
    if (montant === 0) { r.regime = null; r.motifs.push('Indiquez le montant de votre investissement.'); return r; }

    if (!r.regime) {
      if (montant < MDH) r.motifs.push("Le dispositif TPME commence à 1 million de dirhams d'investissement.");
      else if (montant >= 50 * MDH) r.motifs.push('À partir de 50 millions de dirhams, il faut créer au moins 50 emplois stables.');
      else if (p.ca === 'grande') r.motifs.push("Le dispositif TPME est réservé aux entreprises dont le chiffre d'affaires ne dépasse pas 200 millions de dirhams.");
      else r.motifs.push("Le dispositif TPME demande un chiffre d'affaires d'au moins 1 million de dirhams, sauf pour une entreprise récente.");
      return r;
    }

    if (r.regime === 'tpme') {
      var seuil = p.tourisme ? 1 : 1.5;
      // arrondi avant ceil : évite 7.000000001 -> 8
      var requis = Math.ceil(Number((seuil * montant / MDH).toFixed(6)));
      r.emploisRequis = requis;
      if (emplois < requis) r.manques.push('Prévoir ' + (requis - emplois) + (requis - emplois > 1 ? ' emplois stables' : ' emploi stable') + ' de plus : ' + requis + ' au minimum pour ce montant.');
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

  /**
   * Autres soutiens à étudier, tous montants confondus.
   * p.profil 'pme' | 'nouvelle' | 'mre' | 'etranger' | 'conseil' ; p.secteur ; p.montant ; p.apport ; p.ca
   */
  function autresAides(p) {
    var m = Number(p.montant) || 0, out = [];
    var jeune = p.ca === 'nouvelle' || p.profil === 'nouvelle';
    if ((jeune || p.profil === 'mre') && m > 0 && m <= 3 * MDH && p.secteur !== 'immobilier') {
      out.push({ nom: 'Damane Intelak (Tamwilcom)', texte: 'Garantie gratuite de 80 % du crédit bancaire, jusqu’à 1,2 million MAD (85 % pour les entreprises féminines et les Marocains du Monde). Pour les entreprises de 5 ans au plus, avec un chiffre d’affaires de 10 millions MAD au plus.', lien: 'https://www.tamwilcom.ma/nos-solutions/tres-petites-entreprises-accueil/damane-intelak' });
    }
    if (p.profil === 'mre' && m >= MDH) {
      var c = Math.min(m * 0.1, 5 * MDH);
      out.push({ nom: 'MDM Invest (Tamwilcom)', texte: 'Contribution non remboursable de 10 % du projet, plafonnée à 5 millions MAD, versée après réalisation. Il faut au moins 20 % de fonds propres.', montant: c, lien: 'https://www.ccg.ma/fr/votre-projet/mdm-invest' });
    }
    if (p.secteur === 'industrie' || p.profil === 'etranger') {
      out.push({ nom: 'Zones d’accélération industrielle', texte: 'Impôt sur les sociétés à 0 % pendant 5 ans, puis 20 %, pour les activités admises dans la zone.', lien: 'zones_economiques.html' });
    }
    return out;
  }

  var api = { evaluer: evaluer, autresAides: autresAides, territoireDe: territoireDe, PROVINCES: PROVINCES, PLAFOND: PLAFOND };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SICharte = api;
})(typeof window !== 'undefined' ? window : globalThis);
