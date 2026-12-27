/* lib/tnb.js — taxe sur les terrains urbains non bâtis (TNB). Source unique du calcul.
 *
 * Loi n° 47-06 relative à la fiscalité des collectivités territoriales, articles 39 à 48 :
 *   art. 42 : exonérations temporaires (rédaction de la loi n° 07-20) ;
 *   art. 43 : la taxe se calcule sur la superficie, au m² ;
 *   art. 45 : tarifs par niveau d'équipement (rédaction de la loi n° 14-25, dahir n° 1-25-50 du 6 juin 2025).
 * La loi fixe une fourchette ; chaque commune choisit son tarif à l'intérieur.
 * Règles relevées le 27 décembre 2026 ; à confirmer auprès de la commune du terrain. */
(function (g) {
  'use strict';
  var ZONES = {
    forte: { nom: 'Zone bien équipée', min: 15, max: 30 },
    moyenne: { nom: 'Zone moyennement équipée', min: 5, max: 15 },
    faible: { nom: 'Zone faiblement équipée', min: 0.5, max: 2 }
  };
  var SEUIL = 200;            // une taxe inférieure à 200 DH n'est ni émise ni payée (art. 45)
  var PERMIS = 3;             // années d'exonération après un permis de construire (art. 42)
  var LOTIR = [[20, 3], [100, 5], [250, 7], [400, 10], [Infinity, 15]];  // [hectares au plus, années]
  var FOIS_EXPLOITEE = 5;     // exploitation agricole ou professionnelle : au plus 5 fois la surface exploitée
  var pos = function (n) { n = Number(n); return n > 0 && isFinite(n) ? n : 0; };

  function dureeLotir(superficie) { var ha = pos(superficie) / 10000; return LOTIR.filter(function (p) { return ha <= p[0]; })[0][1]; }
  function montant(m2, tarif) { var t = m2 * tarif; return t < SEUIL ? 0 : t; }

  /* o : superficie (m²), zone, tarif (DH/m², facultatif), situation, exploitee (m²), annees
     Rend des couples [minimum, maximum] ; les deux valeurs sont égales si le tarif de la commune est connu. */
  function calculer(o) {
    var z = ZONES[o.zone] || ZONES.forte, m2 = pos(o.superficie), annees = Math.max(1, Math.floor(pos(o.annees)) || 1);
    var saisi = pos(o.tarif), horsFourchette = saisi > 0 && (saisi < z.min || saisi > z.max);
    var tarifs = saisi && !horsFourchette ? [saisi, saisi] : [z.min, z.max];
    var taxable = m2, exo = 0;
    if (o.situation === 'exploitation') taxable = Math.max(0, m2 - FOIS_EXPLOITEE * pos(o.exploitee));
    if (o.situation === 'permis') exo = PERMIS;
    if (o.situation === 'lotir') exo = dureeLotir(m2);
    if (o.situation === 'inconstructible' || o.situation === 'reseaux') exo = Infinity;
    var plein = tarifs.map(function (t) { return montant(taxable, t); });
    var anneesExo = Math.min(annees, exo);
    return {
      zone: z, tarifs: tarifs, horsFourchette: horsFourchette, taxable: taxable, annees: annees,
      dureeExoneration: exo, anneesExonerees: anneesExo,
      annuel: plein,                                                             // une année taxée
      premiere: exo > 0 ? [0, 0] : plein,                                        // la première année du calcul
      total: plein.map(function (t) { return t * (annees - anneesExo); }),
      enJeu: isFinite(exo) ? plein.map(function (t) { return t * anneesExo; }) : [0, 0]  // dû si les travaux ne sont pas faits à temps
    };
  }
  // Retard de paiement (art. 147) : 10 % + 5 % le premier mois, puis 0,5 % par mois ou fraction de mois
  function retard(taxe, mois) { mois = Math.ceil(pos(mois)); return mois ? pos(taxe) * (0.15 + 0.005 * (mois - 1)) : 0; }

  g.TNB = { ZONES: ZONES, SEUIL: SEUIL, PERMIS: PERMIS, LOTIR: LOTIR, dureeLotir: dureeLotir, calculer: calculer, retard: retard };
  if (typeof module !== 'undefined' && module.exports) module.exports = g.TNB;
})(typeof window !== 'undefined' ? window : globalThis);
