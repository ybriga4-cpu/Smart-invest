/* Règles fiscales et sociales communes aux simulateurs. UNE SEULE SOURCE : ne pas recopier ces taux dans les pages.
   2026 : CGI 2026 (loi de finances n° 50-25), articles 19, 59, 73-I, 74 et 144.
   2027 à 2030 : loi de finances n° 60-26 (Bulletin officiel n° 7568 bis du 11 décembre 2026, pages 2012 à 2022), article 247-XXXXVII du CGI.
   2031 et après : même loi, article 73-I du CGI.
   CNSS et AMO : taux 2026. Barèmes comparés au Bulletin officiel le 26 décembre 2026, puis au CGI 2027 le 29 décembre 2026 ; à faire valider par un expert-comptable. */
(function (g) {
  'use strict';
  var LF27 = 'Loi de finances 2027 (n° 60-26), art. 247-XXXXVII du CGI';
  var IR = {
    2026: { tranches: [[40000, 0], [60000, 10], [80000, 20], [100000, 30], [180000, 34], [Infinity, 37]], famille: 600, plafondFamille: 3600, ref: 'CGI 2026, art. 73-I et 74' },
    2027: { tranches: [[60000, 0], [80000, 10], [100000, 20], [180000, 34], [Infinity, 37]], famille: 700, plafondFamille: 4200, ref: LF27 },
    2028: { tranches: [[60000, 0], [100000, 10], [200000, 25], [Infinity, 37]], famille: 700, plafondFamille: 4200, ref: LF27 },
    2029: { tranches: [[60000, 0], [130000, 10], [200000, 20], [Infinity, 35]], famille: 700, plafondFamille: 4200, ref: LF27 },
    2030: { tranches: [[60000, 0], [150000, 10], [200000, 20], [Infinity, 30]], famille: 700, plafondFamille: 4200, ref: LF27 },
    2031: { tranches: [[60000, 0], [150000, 10], [500000, 20], [Infinity, 30]], famille: 700, plafondFamille: 4200, ref: 'Loi de finances 2027 (n° 60-26), art. 73-I du CGI' }
  };
  // Retenue sur les rémunérations de personnes hors personnel permanent, cachets, placements à revenu fixe… (art. 73-II et 247-XXXXVIII)
  var RETENUE = { 2026: 30, 2027: 28, 2028: 26, 2029: 24, 2030: 22, 2031: 20 };
  var ANNEES = Object.keys(IR).map(Number), PLAFOND_FRAIS = 35000, SEUIL_IS = 100000000;
  // Parts en proportion du brut mensuel ; « plafonne » : assiette limitée à 6 000 MAD par mois
  var CNSS = { plafond: 6000,
    salarie: { court: 0.0052, long: 0.0396, amo: 0.0226 },
    patronal: { court: 0.0105, long: 0.0793, familles: 0.0640, amo: 0.0411, tfp: 0.0160 } };
  var pos = function (n) { n = Number(n); return n > 0 ? n : 0; }, sp = function (n) { return String(n).replace(/\B(?=(\d{3})+$)/g, ' '); };

  function anneeValide(a) { a = Number(a) || new Date().getFullYear(); return Math.min(ANNEES[ANNEES.length - 1], Math.max(ANNEES[0], a)); }
  // Tranches avec libellé et somme à déduire (méthode rapide : revenu × taux − somme)
  function tranches(annee) {
    var bas = 0, ded = 0, avant = 0;
    return IR[anneeValide(annee)].tranches.map(function (t) {
      ded += bas * (t[1] - avant) / 100; avant = t[1];
      var r = { min: bas, max: t[0], taux: t[1], deduire: Math.round(ded), lbl: bas === 0 ? 'Jusqu’à ' + sp(t[0]) + ' MAD' : t[0] === Infinity ? 'Au-delà de ' + sp(bas) + ' MAD' : sp(bas + 1) + ' à ' + sp(t[0]) + ' MAD' };
      bas = t[0]; return r;
    });
  }
  // Impôt sur le revenu selon le barème, avant réduction pour charges de famille
  function ir(base, annee) {
    base = pos(base); var total = 0, detail = [], marginal = 0;
    tranches(annee).forEach(function (t) { if (base <= t.min && t.min > 0) return; var part = Math.min(base, t.max) - t.min, imp = part * t.taux / 100; if (part > 0) { detail.push({ min: t.min, max: t.max, taux: t.taux, lbl: t.lbl, imposable: part, ir: imp }); marginal = t.taux; } total += imp; });
    return { total: total, detail: detail, marginal: marginal };
  }
  // Réduction pour charges de famille : elle se retire de l'IMPÔT, pas du revenu (art. 74)
  function famille(personnes, annee) { var r = IR[anneeValide(annee)]; return Math.min(Math.floor(pos(personnes)) * r.famille, r.plafondFamille); }
  function irDu(base, personnes, annee) { return Math.max(0, ir(base, annee).total - famille(personnes, annee)); }
  // Frais professionnels des salariés (art. 59-I-A), sur le brut annuel imposable
  function tauxFrais(brut, annee) { return anneeValide(annee) >= 2027 ? 0.45 : pos(brut) <= 78000 ? 0.35 : 0.25; }
  function fraisPro(brut, annee) { return Math.min(pos(brut) * tauxFrais(brut, annee), PLAFOND_FRAIS); }
  // Impôt sur les sociétés : le taux s'applique à tout le bénéfice (art. 19-I).
  // Secteurs, exercices ouverts dès le 1er janvier 2027 : « ciment » (importation ou fabrication) 40 % ; « hydrocarbures » (importation ou distribution) 40 % dès 100 M MAD
  function tauxIS(benefice, secteur) {
    var grand = pos(benefice) >= SEUIL_IS;
    if (secteur === 'ciment' || (secteur === 'hydrocarbures' && grand)) return 0.40;
    return grand ? 0.35 : 0.20;
  }
  function is(benefice, secteur) { return pos(benefice) * tauxIS(benefice, secteur); }
  function cnss(brutMensuel) {
    var b = pos(brutMensuel), a = Math.min(b, CNSS.plafond), s = CNSS.salarie, p = CNSS.patronal;
    var S = { court: a * s.court, long: a * s.long, amo: b * s.amo }, E = { court: a * p.court, long: a * p.long, familles: b * p.familles, amo: b * p.amo, tfp: b * p.tfp };
    S.total = S.court + S.long + S.amo; E.total = E.court + E.long + E.familles + E.amo + E.tfp;
    return { assiette: a, salarie: S, patronal: E };
  }
  g.FiscalMA = { IR: IR, RETENUE: RETENUE, CNSS: CNSS, ANNEES: ANNEES, PLAFOND_FRAIS: PLAFOND_FRAIS, SEUIL_IS: SEUIL_IS, anneeValide: anneeValide, tranches: tranches, ir: ir, irDu: irDu, famille: famille, tauxFrais: tauxFrais, fraisPro: fraisPro, tauxIS: tauxIS, is: is, cnss: cnss };
  if (typeof module !== 'undefined' && module.exports) module.exports = g.FiscalMA;
})(typeof window !== 'undefined' ? window : globalThis);
