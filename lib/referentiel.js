/* lib/referentiel.js — accès au référentiel unique (assets/data/referentiel.json).
 * Valeurs de secours embarquées ICI (et seulement ici) si le JSON est indisponible.
 * Usage : SIRef.load().then(function (ref) { ... });
 */
(function (w) {
  'use strict';
  var FALLBACK = {
    etapes: [{id:'explorer',label:'Explorer'},{id:'structurer',label:'Structurer'},{id:'piloter',label:'Piloter'}],
    profils: [
      {id:'ide',label:'Investisseur étranger (IDE)'},
      {id:'mre',label:"Marocain résidant à l'étranger (MRE)"},
      {id:'entreprise',label:'Entreprise marocaine (TPE/PME, start-up)'},
      {id:'conseiller',label:'Conseiller / expert (cabinet, avocat, CRI)'}
    ],
    secteurs: [
      {id:'automobile',label:'Automobile & équipements'},{id:'aeronautique',label:'Aéronautique'},
      {id:'agro',label:'Agroalimentaire'},{id:'tourisme',label:'Tourisme & hôtellerie'},
      {id:'tic',label:'Offshoring, TIC & numérique'},{id:'enr',label:'Énergies renouvelables'},
      {id:'pharma',label:'Pharmacie & santé'},{id:'immobilier',label:'Immobilier'},{id:'autre',label:'Autre secteur'}
    ],
    packs: [
      {id:'eligibilite',label:'Pack Éligibilité',etape:'explorer',
       promesse:"Savoir à quel régime, quelles primes et quelle zone votre projet peut prétendre, avant d'engager le moindre dirham.",
       livrable:"Note de 3 à 5 pages (PDF) : test d'éligibilité à la Charte, aides applicables, zones envisageables, trois prochaines étapes datées.",
       delai:'48 h ouvrées',prix_mad:null},
      {id:'faisabilite',label:'Pack Faisabilité',etape:'structurer',
       promesse:'Savoir si votre projet tient financièrement, avec des chiffres que votre banque et le CRI peuvent lire.',
       livrable:'Rapport de faisabilité de 50 à 120 pages + classeur Excel : CAPEX, prévisionnel, VAN/TRI, trois scénarios, structure de financement, risques.',
       delai:"5 à 7 jours ouvrés après réception d'une fiche complète",prix_mad:null},
      {id:'dossier',label:'Pack Dossier bancaire / CRI / Douane',etape:'piloter',
       promesse:'Dossiers complets, cohérents et prêts à déposer pour votre banque, votre CRI et les institutions.',
       livrable:'Dossiers pratiques (PDF + annexes éditables) : business plan, prévisionnel, plan de financement, tableau des aides, check-list de dépôt. Accompagnement douanier initial et gestion des comptes.',
       delai:'10 à 15 jours ouvrés',prix_mad:null}
    ]
  };
  var cache = null;
  function load() {
    if (cache) return cache;
    cache = fetch('assets/data/referentiel.json', { cache: 'no-cache' })
      .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
      .then(function (j) { return (j && j.packs && j.profils && j.secteurs) ? j : FALLBACK; })
      .catch(function () { return FALLBACK; });
    return cache;
  }
  function labelOf(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i].label;
    return '';
  }
  w.SIRef = { load: load, labelOf: labelOf, FALLBACK: FALLBACK };
})(window);
