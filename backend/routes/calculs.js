/**
 * Smart-Invest agency — Moteur de Calcul Fiscal (Côté Serveur)
 * ⚠️  CE FICHIER N'EST JAMAIS ENVOYÉ AU NAVIGATEUR
 *
 * Routes :
 *  POST /api/calculs/is          — Impôt sur les Sociétés
 *  POST /api/calculs/ir          — Impôt sur le Revenu
 *  POST /api/calculs/tva         — TVA (simple + avancée)
 *  POST /api/calculs/tva/prorata — Prorata de déduction
 *  POST /api/calculs/cnss        — Bulletin de paie + CNSS
 *  POST /api/calculs/masse-salariale — Masse salariale multi-postes
 *  POST /api/calculs/previsionnel — Business plan 5 ans
 *  POST /api/calculs/van-tri     — VAN / TRI / Payback
 *  POST /api/calculs/primes-mip  — Primes Charte Investissement 03-22
 *  POST /api/calculs/tnb         — Taxe sur le Non-Bâti 2025
 *  POST /api/calculs/smig        — Vérification conformité SMIG
 *  GET  /api/calculs/baremes     — Barèmes de référence (lecture seule)
 */

const express = require('express');
const router  = express.Router();
const { optionalAuth } = require('../middleware/auth');

// ── Middleware : auth requise pour tous les calculs ───────────────────────────
// Décommenter pour restreindre aux utilisateurs connectés uniquement
// router.use(requireAuth);

// ══════════════════════════════════════════════════════════════════════════════
// BARÈMES DE RÉFÉRENCE (CGI 2024 — Loi de Finances 2025)
// ══════════════════════════════════════════════════════════════════════════════
const BAREMES = {

  IS: {
    tranches_normal: [
      { max: 300000,   taux: 0.10 },
      { max: 1000000,  taux: 0.20 },
      { max: Infinity, taux: 0.31 },
    ],
    taux_industriel_bas:   0.28,  // CA < 100M MAD
    taux_industriel_haut:  0.31,  // CA >= 100M MAD
    taux_export:           0.20,
    taux_zai_apres_5ans:   0.15,
    taux_cfc_apres_5ans:   0.15,
    taux_banque:           0.37,
    taux_artisan_haut:     0.20,
    cotisation_min_taux:   0.005,  // 0,5% du CA
    cotisation_min_plancher: 3000, // 3 000 MAD minimum
  },

  IR: {
    tranches: [
      { max: 30000,    taux: 0.00 },
      { max: 50000,    taux: 0.10 },
      { max: 60000,    taux: 0.20 },
      { max: 80000,    taux: 0.30 },
      { max: 180000,   taux: 0.34 },
      { max: Infinity, taux: 0.38 },
    ],
    abattement_frais_pro:    0.20,   // 20%
    plafond_frais_pro_annuel: 30000, // 30 000 MAD/an
    deduction_par_personne:   360,   // MAD/an/personne
    auto_entrepreneur_commerce: 0.005,
    auto_entrepreneur_service:  0.01,
    cotisation_min_taux:        0.005,
    cotisation_min_plancher:    1500,
  },

  TVA: {
    taux: {
      '20':           0.20,
      '14-transport': 0.14,
      '14-energie':   0.14,
      '14-beurre':    0.14,
      '10-hotel':     0.10,
      '10-huile':     0.10,
      '10-banque':    0.10,
      '10-petro':     0.10,
      '7-eau':        0.07,
      '7-medicament': 0.07,
      '7-sucre':      0.07,
      '0-export':     0,
      '0-invest':     0,
      '0-zai':        0,
      '0-auto':       0,
    },
    plafond_remboursement: 5000, // crédit >= 5 000 MAD → remboursable
  },

  CNSS: {
    psc_salarie:   0.0429,
    psc_patronal:  0.0898,
    psl_salarie:   0.0396,
    psl_patronal:  0.0793,
    amo_salarie:   0.0226,
    amo_patronal:  0.0411,
    at_patronal:   0.01,   // accidents travail moyen
    tfp_patronal:  0.016,  // taxe formation professionnelle (industrie)
    plafond:       6000,   // MAD/mois
  },

  SMIG: {
    mensuel_2025:   3111.39,
    horaire_2025:   16.29,
    heures_mensuel: 191,
    smag_jour:      102.48,
  },

  IR_SALARIAL: {
    tranches: [
      { max: 30000,    taux: 0.00 },
      { max: 50000,    taux: 0.10, deduction: 3000 },
      { max: 60000,    taux: 0.20, deduction: 8000 },
      { max: 80000,    taux: 0.30, deduction: 14000 },
      { max: 180000,   taux: 0.34, deduction: 17200 },
      { max: Infinity, taux: 0.38, deduction: 24400 },
    ],
    abattement_mensuel_max: 2500,
    exo_transport_max:      1500,
    exo_repas_max:          1440,
  },

  MIP: {
    prime_commune:    0.15,
    prime_regionale:  0.10,
    prime_sectorielle:0.05,
    seuil_montant:    50000000,
    seuil_emplois:    50,
    seuil_grand_projet_montant: 250000000,
    seuil_grand_projet_emplois: 500,
    secteurs_primes: ['auto','aero','pharma','energie','tic','textile'],
    regions_primes:  ['beni-mellal','draa-tafilalet','oriental','souss-massa'],
  },

  TNB: {
    taux_commune_urbaine:  0.015,
    taux_peripherie:       0.010,
    taux_rural:            0.005,
    abattement_ZAI:        0.50,
    exoneration_1ere_annee: true,
  },
};

// ══════════════════════════════════════════════════════════════════════════════
// FONCTIONS UTILITAIRES (privées — jamais exposées)
// ══════════════════════════════════════════════════════════════════════════════
function arrondir(n, dec = 2) {
  return Math.round(n * Math.pow(10, dec)) / Math.pow(10, dec);
}

function calculIS_tranche(montant, type, annee = 6, ca = 0) {
  const B = BAREMES.IS;
  let IS = 0, tranches = [], label = '', exonere = false;

  if (type === 'normal' || type === 'artisan') {
    const TRANCHES = type === 'artisan'
      ? [{ max: 300000, taux: 0.10 }, { max: Infinity, taux: 0.20 }]
      : B.tranches_normal;
    let prev = 0;
    TRANCHES.forEach(t => {
      if (montant <= prev) return;
      const base = Math.min(montant, t.max) - prev;
      const is = base * t.taux;
      if (base > 0) tranches.push({ label: `${prev.toLocaleString('fr-FR')} – ${t.max === Infinity ? '+∞' : t.max.toLocaleString('fr-FR')} MAD`, taux: t.taux, base, is });
      IS += is; prev = t.max;
    });
    label = type === 'artisan' ? 'Artisanat / Enseignement privé' : 'Barème progressif standard';

  } else if (type === 'industriel') {
    const taux = ca < 100000000 ? B.taux_industriel_bas : B.taux_industriel_haut;
    IS = montant * taux;
    tranches = [{ label: `Industriel (CA ${ca < 100000000 ? '< 100M' : '≥ 100M'})`, taux, base: montant, is: IS }];
    label = 'Taux industriel';

  } else if (type === 'export') {
    IS = montant * B.taux_export;
    tranches = [{ label: 'Exportateur / Hôtelier / Minier (20%)', taux: B.taux_export, base: montant, is: IS }];
    label = 'Taux préférentiel exportateur';

  } else if (type === 'zai' || type === 'cfc') {
    if (annee <= 5) {
      IS = 0; exonere = true;
      tranches = [{ label: `An ${annee} — Exonération totale`, taux: 0, base: montant, is: 0 }];
      label = type === 'zai' ? 'ZAI — Exonération 5 ans (Loi 03-22)' : 'CFC — Exonération 5 ans';
    } else {
      const taux = type === 'zai' ? B.taux_zai_apres_5ans : B.taux_cfc_apres_5ans;
      IS = montant * taux;
      tranches = [{ label: `An ${annee} — Taux réduit (15%)`, taux, base: montant, is: IS }];
      label = type === 'zai' ? 'ZAI — Taux 15% permanent' : 'CFC — Taux 15% permanent';
    }

  } else if (type === 'banque') {
    IS = montant * B.taux_banque;
    tranches = [{ label: 'Banque / Assurance / Réassurance (37%)', taux: B.taux_banque, base: montant, is: IS }];
    label = 'Établissements financiers et assimilés';
  }

  const cm = Math.max(B.cotisation_min_plancher, ca * B.cotisation_min_taux);
  const is_du = exonere ? cm : Math.max(IS, cm);
  const taux_effectif = montant > 0 ? IS / montant : 0;

  return { IS, is_du, cm, tranches, label, exonere, taux_effectif };
}

function calculIR_annuel(rni_annuel) {
  const B = BAREMES.IR_SALARIAL;
  const tr = B.tranches.find(t => rni_annuel <= t.max);
  if (!tr || tr.taux === 0) return 0;
  return Math.max(0, rni_annuel * tr.taux - (tr.deduction || 0));
}

// ══════════════════════════════════════════════════════════════════════════════
// ROUTE 1 — IS : Impôt sur les Sociétés
// ══════════════════════════════════════════════════════════════════════════════
router.post('/is', optionalAuth, (req, res) => {
  const { montant = 0, type = 'normal', annee = 6, ca = 0 } = req.body;
  if (isNaN(montant) || montant < 0) return res.status(400).json({ ok: false, error: 'montant invalide.' });

  const result = calculIS_tranche(Number(montant), type, Number(annee), Number(ca));

  // Comparateur multi-régimes
  const comparateur = [
    { regime: 'SARL (barème progressif)', ...calculIS_tranche(montant, 'normal', annee, ca) },
    { regime: 'Industriel',               ...calculIS_tranche(montant, 'industriel', annee, ca) },
    { regime: 'Exportateur (20%)',        ...calculIS_tranche(montant, 'export', annee, ca) },
    { regime: 'ZAI / An 1-5',            ...calculIS_tranche(montant, 'zai', 1, ca) },
    { regime: 'ZAI / An 6+',             ...calculIS_tranche(montant, 'zai', 6, ca) },
  ].map(r => ({ regime: r.regime, is_du: arrondir(r.is_du), taux_effectif: arrondir(r.taux_effectif * 100, 2) }));

  const optimal = comparateur.reduce((a, b) => a.is_du < b.is_du ? a : b);

  res.json({
    ok: true,
    is_calcule:    arrondir(result.IS),
    is_du:         arrondir(result.is_du),
    cotisation_min:arrondir(result.cm),
    taux_effectif: arrondir(result.taux_effectif * 100, 2),
    resultat_net:  arrondir(Math.max(0, montant - result.is_du)),
    label_regime:  result.label,
    exonere:       result.exonere,
    tranches:      result.tranches.map(t => ({ ...t, is: arrondir(t.is) })),
    comparateur,
    optimal_regime: optimal.regime,
    source: 'CGI 2024 — Art. 19, 144, 247 bis',
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// ROUTE 2 — IR : Impôt sur le Revenu
// ══════════════════════════════════════════════════════════════════════════════
router.post('/ir', optionalAuth, (req, res) => {
  const { revenu = 0, charges = 0, personnes = 0, regime = 'salarie' } = req.body;
  const B = BAREMES.IR;

  let IR = 0, tranches = [], label = '', base_imposable = 0;

  if (regime.startsWith('auto')) {
    const taux = regime === 'auto-commerce' ? B.auto_entrepreneur_commerce : B.auto_entrepreneur_service;
    IR = revenu * taux;
    tranches = [{ label: `Auto-entrepreneur (${taux * 100}% du CA)`, taux, base: revenu, is: IR }];
    label = 'Auto-entrepreneur — IR libératoire';
    base_imposable = revenu;
  } else {
    const abatt_perso = personnes * B.deduction_par_personne;
    base_imposable = Math.max(0, revenu - charges - abatt_perso);
    let prev = 0;
    B.tranches.forEach(t => {
      if (base_imposable <= prev) return;
      const base = Math.min(base_imposable, t.max) - prev;
      const ir = base * t.taux;
      if (base > 0) {
        tranches.push({
          label: `${prev.toLocaleString('fr-FR')} – ${t.max === Infinity ? '+∞' : t.max.toLocaleString('fr-FR')} MAD`,
          taux: t.taux, base, is: ir,
        });
      }
      IR += ir; prev = t.max;
    });
    label = 'Barème progressif IR — CGI 2024';
  }

  const cm_ir  = Math.max(B.cotisation_min_plancher, base_imposable * B.cotisation_min_taux);
  const ir_du  = Math.max(IR, cm_ir);
  const taux_m = revenu > 0 ? ir_du / revenu : 0;

  res.json({
    ok: true,
    ir_calcule:    arrondir(IR),
    ir_du:         arrondir(ir_du),
    cotisation_min:arrondir(cm_ir),
    base_imposable:arrondir(base_imposable),
    taux_moyen:    arrondir(taux_m * 100, 2),
    revenu_net:    arrondir(Math.max(0, revenu - ir_du)),
    label_regime:  label,
    tranches:      tranches.map(t => ({ ...t, is: arrondir(t.is) })),
    source: 'CGI 2024 — Art. 73, 74',
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// ROUTE 3 — TVA Simple
// ══════════════════════════════════════════════════════════════════════════════
router.post('/tva', optionalAuth, (req, res) => {
  const { ht = 0, type = '20', deduction = 'non' } = req.body;
  const B = BAREMES.TVA;
  const taux = B.taux[type] ?? 0.20;
  const exonere = type.startsWith('0-');

  const tva     = arrondir(ht * taux);
  const ttc     = arrondir(ht + tva);

  const JUSTIF = {
    '20':'Art. 98 CGI — Taux normal', '14-transport':'Art. 99 — Transport public',
    '14-energie':'Art. 99 — Énergie électrique', '14-beurre':'Art. 99 — Beurre artisanal',
    '10-hotel':'Art. 99 — Restauration/Hôtellerie', '10-banque':'Art. 99 — Opérations financières',
    '10-petro':'Art. 99 — Produits pétroliers', '10-huile':'Art. 99 — Huiles alimentaires',
    '7-eau':'Art. 99 — Eau potable publique', '7-medicament':'Art. 99 — Médicaments essentiels',
    '7-sucre':'Art. 99 — Sucre raffiné', '0-export':'Art. 92 — Export (exo + droit déduction)',
    '0-invest':'Art. 92 — Biens investissement (36 mois)', '0-zai':'Art. 92 — ZAI/ZFE',
    '0-auto':'Hors champ — Auto-entrepreneur sous seuil',
  };

  res.json({
    ok: true,
    ht: arrondir(ht), tva, ttc,
    taux: taux * 100,
    exonere,
    droit_deduction: deduction === 'oui' && !exonere,
    justification: JUSTIF[type] || '—',
    remboursable: tva >= B.plafond_remboursement && type === '0-export',
    source: 'CGI 2024',
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// ROUTE 4 — TVA Avancée (collectée / déductible / solde)
// ══════════════════════════════════════════════════════════════════════════════
router.post('/tva/avance', optionalAuth, (req, res) => {
  const {
    ca_ht = 0, achats_ht = 0, taux_vente = 20, taux_achat = 20,
    prorata = 100, credit_anterieur = 0, auto_liquidation = false,
  } = req.body;

  const taux_v  = taux_vente  / 100;
  const taux_a  = taux_achat  / 100;
  const prorataD = prorata    / 100;

  const tva_collectee = arrondir(ca_ht * taux_v);
  const ca_ttc        = arrondir(ca_ht + tva_collectee);
  const tva_achats    = arrondir(achats_ht * taux_a);
  const tva_deductible= arrondir(tva_achats * prorataD + (auto_liquidation ? tva_achats * (1 - prorataD) : 0));
  const solde         = arrondir(tva_collectee - tva_deductible - credit_anterieur);

  const alertes = [];
  if (solde < 0 && Math.abs(solde) >= BAREMES.TVA.plafond_remboursement) {
    alertes.push('Crédit TVA ≥ 5 000 MAD — demande de remboursement possible (exportateurs).');
  }
  if (prorata < 100 && prorata > 0) {
    alertes.push(`Prorata de ${prorata}% appliqué — prorata définitif à recalculer en fin d'exercice (art. 105 CGI).`);
  }

  res.json({
    ok: true,
    ca_ht: arrondir(ca_ht), ca_ttc, tva_collectee,
    tva_achats, tva_deductible,
    credit_anterieur: arrondir(credit_anterieur),
    solde,
    sens: solde > 0 ? 'a_reverser' : solde < 0 ? 'credit' : 'equilibre',
    prorata_applique: prorata,
    alertes,
    source: 'CGI 2024 — Art. 100 à 116',
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// ROUTE 5 — TVA Prorata
// ══════════════════════════════════════════════════════════════════════════════
router.post('/tva/prorata', optionalAuth, (req, res) => {
  const { ca_taxable = 0, ca_exonere = 0, ca_hors_champ = 0, tva_immobilisations = 0 } = req.body;
  const total = ca_taxable + ca_exonere + ca_hors_champ;
  const numerateur = ca_taxable + ca_exonere;
  const pct_brut   = total > 0 ? (numerateur / total) * 100 : 0;
  const prorata    = Math.ceil(pct_brut); // arrondi au % supérieur art. 105 CGI

  res.json({
    ok: true,
    prorata,
    numerateur: arrondir(numerateur),
    denominateur: arrondir(total),
    tva_immobilisations: arrondir(tva_immobilisations),
    note: 'Art. 105 CGI — arrondi au % supérieur. Prorata provisoire à régulariser en fin d\'exercice.',
    impact_exemple: {
      sur_100k_tva_achats: arrondir(100000 * prorata / 100),
      non_deductible:      arrondir(100000 * (100 - prorata) / 100),
    },
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// ROUTE 6 — CNSS + Bulletin de paie
// ══════════════════════════════════════════════════════════════════════════════
router.post('/cnss', optionalAuth, (req, res) => {
  const {
    salaire_base = 0, transport = 0, repas = 0, prime = 0,
    heures_sup = 0, taux_horaire = 0, majoration_hs = 25,
    avantages_nature = 0, cimr_pct = 0,
  } = req.body;

  const C = BAREMES.CNSS;
  const IR = BAREMES.IR_SALARIAL;

  // Heures supplémentaires
  const montant_hs     = heures_sup * taux_horaire * (1 + majoration_hs / 100);
  const brut_imposable = salaire_base + prime + montant_hs + avantages_nature;
  const brut_total     = brut_imposable;

  // Cotisations CNSS (plafonnées)
  const assiette_cnss = Math.min(brut_total, C.plafond);
  const cnss_sal_psc  = arrondir(assiette_cnss * C.psc_salarie);
  const cnss_sal_psl  = arrondir(assiette_cnss * C.psl_salarie);
  const amo_sal       = arrondir(brut_total * C.amo_salarie);
  const cimr_sal      = arrondir(brut_total * (cimr_pct / 100));
  const total_cnss_sal= cnss_sal_psc + cnss_sal_psl + amo_sal + cimr_sal;

  // IR salarial
  const exo_transport = Math.min(transport, IR.exo_transport_max);
  const exo_repas     = Math.min(repas, IR.exo_repas_max);
  const abattement    = Math.min(brut_imposable * 0.20, IR.abattement_mensuel_max);
  const rni_mensuel   = Math.max(0, brut_imposable - total_cnss_sal - abattement);
  const rni_annuel    = rni_mensuel * 12;
  const ir_mensuel    = arrondir(calculIR_annuel(rni_annuel) / 12);

  // Net à payer
  const net_a_payer   = arrondir(brut_total + transport + repas - total_cnss_sal - ir_mensuel);

  // Charges patronales
  const cnss_pat_psc  = arrondir(assiette_cnss * C.psc_patronal);
  const cnss_pat_psl  = arrondir(assiette_cnss * C.psl_patronal);
  const amo_pat       = arrondir(brut_total * C.amo_patronal);
  const at_pat        = arrondir(brut_total * C.at_patronal);
  const tfp_pat       = arrondir(brut_total * C.tfp_patronal);
  const cimr_pat      = arrondir(brut_total * (cimr_pct / 100));
  const total_charges_pat = cnss_pat_psc + cnss_pat_psl + amo_pat + at_pat + tfp_pat + cimr_pat;
  const cout_employeur = arrondir(brut_total + transport + repas + total_charges_pat);

  res.json({
    ok: true,
    brut_imposable:   arrondir(brut_imposable),
    brut_total:       arrondir(brut_total),
    montant_hs:       arrondir(montant_hs),
    cotisations_salariales: {
      cnss_psc: cnss_sal_psc, cnss_psl: cnss_sal_psl,
      amo: amo_sal, cimr: cimr_sal, total: arrondir(total_cnss_sal),
      assiette_cnss: arrondir(assiette_cnss),
    },
    ir_salarial: {
      abattement: arrondir(abattement),
      rni_mensuel: arrondir(rni_mensuel),
      rni_annuel: arrondir(rni_annuel),
      ir_mensuel,
    },
    indemnites_exonerees: { transport: arrondir(exo_transport), repas: arrondir(exo_repas) },
    net_a_payer,
    charges_patronales: {
      cnss_psc: cnss_pat_psc, cnss_psl: cnss_pat_psl,
      amo: amo_pat, at: at_pat, tfp: tfp_pat, cimr: cimr_pat,
      total: arrondir(total_charges_pat),
    },
    cout_employeur,
    smig_conforme: arrondir(salaire_base) >= BAREMES.SMIG.mensuel_2025,
    source: 'CNSS 2024 · CGI IR 2024 · SMIG 2025',
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// ROUTE 7 — Masse Salariale (multi-postes)
// ══════════════════════════════════════════════════════════════════════════════
router.post('/masse-salariale', optionalAuth, (req, res) => {
  const { postes = [] } = req.body;
  if (!Array.isArray(postes) || postes.length === 0) {
    return res.status(400).json({ ok: false, error: 'postes[] requis.' });
  }

  const C = BAREMES.CNSS;
  const IR = BAREMES.IR_SALARIAL;

  let total_brut = 0, total_charges_pat = 0, total_ir = 0, total_net = 0, total_cout = 0;

  const lignes = postes.map(p => {
    const b = Number(p.brut) || 0;
    const n = Number(p.nb)   || 1;
    const assiette = Math.min(b, C.plafond);
    const cnss_p   = assiette * (C.psc_patronal + C.psl_patronal) + b * (C.amo_patronal + C.at_patronal + C.tfp_patronal);
    const cnss_s   = assiette * (C.psc_salarie  + C.psl_salarie)  + b * C.amo_salarie;
    const abi      = Math.min(b * 0.20, IR.abattement_mensuel_max);
    const rni_m    = Math.max(0, b - cnss_s - abi);
    const ir_m     = calculIR_annuel(rni_m * 12) / 12;
    const net      = arrondir(b - cnss_s - ir_m);
    const cout     = arrondir(b + cnss_p);

    total_brut       += b * n;
    total_charges_pat+= cnss_p * n;
    total_ir         += ir_m * n;
    total_net        += net * n;
    total_cout       += cout * n;

    return {
      poste: p.poste || 'Poste', nb: n,
      brut_unitaire: arrondir(b),
      cnss_patronal: arrondir(cnss_p),
      ir_mensuel:    arrondir(ir_m),
      net_unitaire:  net,
      cout_unitaire: cout,
      cout_total:    arrondir(cout * n),
    };
  });

  res.json({
    ok: true, lignes,
    totaux: {
      brut_mensuel:    arrondir(total_brut),
      charges_pat:     arrondir(total_charges_pat),
      ir_total:        arrondir(total_ir),
      nets_a_payer:    arrondir(total_net),
      cout_mensuel:    arrondir(total_cout),
      cout_annuel:     arrondir(total_cout * 12),
    },
    nb_salaries: postes.reduce((s, p) => s + (Number(p.nb) || 1), 0),
    source: 'CNSS 2024 · IR Salarial CGI 2024',
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// ROUTE 8 — Business Plan Prévisionnel 5 ans
// ══════════════════════════════════════════════════════════════════════════════
router.post('/previsionnel', optionalAuth, (req, res) => {
  const {
    ca_an1 = 0, croissance_an2 = 0.30, croissance_an3_5 = 0.15,
    marge_brute_pct = 0.40, tis_pct = 0.31,
    charges_fixes_an1 = {}, inflation = 0.05,
    investissement = 0, duree_amortissement = 10,
    charges_financieres = 0,
  } = req.body;

  const amort = investissement / duree_amortissement;
  const total_charges_an1 = Object.values(charges_fixes_an1).reduce((a, b) => a + Number(b), 0);

  let prev_ca = Number(ca_an1);
  const annees = [];

  for (let y = 1; y <= 5; y++) {
    if (y === 2) prev_ca = ca_an1 * (1 + croissance_an2);
    else if (y > 2) prev_ca = prev_ca * (1 + croissance_an3_5);
    const ca = arrondir(y === 1 ? ca_an1 : prev_ca);

    const mb           = arrondir(ca * marge_brute_pct);
    const total_fixe   = arrondir(total_charges_an1 * Math.pow(1 + inflation, y - 1));
    const ebitda       = arrondir(mb - total_fixe);
    const ebit         = arrondir(ebitda - amort);
    const ebt          = arrondir(ebit - charges_financieres);
    const impot        = ebt > 0 ? arrondir(ebt * tis_pct) : 0;
    const rn           = arrondir(ebt - impot);
    const cashflow     = arrondir(rn + amort);
    const marge_nette  = ca > 0 ? arrondir(rn / ca * 100, 2) : 0;

    annees.push({ annee: y, ca, mb, total_fixe, ebitda, ebit, ebt, impot, rn, cashflow, marge_nette });
  }

  const prBep = annees.findIndex(a => a.rn > 0);
  res.json({
    ok: true, annees,
    point_mort_annee: prBep >= 0 ? prBep + 1 : null,
    amortissement_annuel: arrondir(amort),
    source: 'IS CGI 2024 — Modèle DCF standard',
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// ROUTE 9 — VAN / TRI / Payback
// ══════════════════════════════════════════════════════════════════════════════
router.post('/van-tri', optionalAuth, (req, res) => {
  const { flux_cashflow = [], investissement = 0, taux_actualisation = 0.12, valeur_residuelle = 0 } = req.body;
  if (!Array.isArray(flux_cashflow) || flux_cashflow.length === 0) {
    return res.status(400).json({ ok: false, error: 'flux_cashflow[] requis.' });
  }

  const flux = flux_cashflow.map(Number);
  flux[flux.length - 1] += Number(valeur_residuelle);

  // VAN
  const van = flux.reduce((s, f, i) => s + f / Math.pow(1 + taux_actualisation, i + 1), 0) - investissement;

  // TRI (Newton-Raphson)
  let tri = 0.15;
  for (let iter = 0; iter < 200; iter++) {
    const npv  = flux.reduce((s, f, i) => s + f / Math.pow(1 + tri, i + 1), 0) - investissement;
    const dnpv = flux.reduce((s, f, i) => s - (i + 1) * f / Math.pow(1 + tri, i + 2), 0);
    if (Math.abs(dnpv) < 1e-10) break;
    const next = tri - npv / dnpv;
    if (Math.abs(next - tri) < 0.0001) { tri = next; break; }
    tri = isFinite(next) ? next : tri;
  }

  // Payback
  let cumul = -investissement, payback = null;
  flux.forEach((f, i) => {
    cumul += f;
    if (cumul >= 0 && payback === null) payback = i + 1;
  });

  // IP (Indice de Profitabilité)
  const vaf = flux.reduce((s, f, i) => s + f / Math.pow(1 + taux_actualisation, i + 1), 0);
  const ip  = investissement > 0 ? arrondir(vaf / investissement, 4) : null;

  res.json({
    ok: true,
    van:           arrondir(van),
    tri:           arrondir(tri * 100, 2),
    payback_annee: payback,
    indice_profitabilite: ip,
    decision:      van > 0 ? 'ACCEPTABLE — VAN positive, projet créateur de valeur' : 'REVOIR — VAN négative, rentabilité insuffisante',
    wacc_reference: taux_actualisation * 100,
    source: 'Méthode DCF standard — CMPC Maroc 10-15%',
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// ROUTE 10 — Primes MIP (Charte Investissement Loi 03-22)
// ══════════════════════════════════════════════════════════════════════════════
router.post('/primes-mip', optionalAuth, (req, res) => {
  const {
    montant_invest = 0, nb_emplois = 0, secteur = '',
    region = '', type_zone = 'droit_commun',
  } = req.body;

  const M = BAREMES.MIP;
  const eligible = montant_invest >= M.seuil_montant && nb_emplois >= M.seuil_emplois;
  const grand_projet = montant_invest >= M.seuil_grand_projet_montant && nb_emplois >= M.seuil_grand_projet_emplois;

  let prime_pct = 0;
  const details = [];

  if (eligible) {
    prime_pct += M.prime_commune;
    details.push({ composante: 'Prime commune', taux: M.prime_commune * 100, condition: `≥ ${M.seuil_montant.toLocaleString('fr-FR')} MAD & ${M.seuil_emplois} emplois` });

    if (M.secteurs_primes.includes(secteur)) {
      prime_pct += M.prime_sectorielle;
      details.push({ composante: 'Prime sectorielle', taux: M.prime_sectorielle * 100, condition: `Secteur prioritaire : ${secteur}` });
    }

    if (M.regions_primes.includes(region)) {
      prime_pct += M.prime_regionale;
      details.push({ composante: 'Prime régionale', taux: M.prime_regionale * 100, condition: `Région prioritaire : ${region}` });
    }
  }

  const montant_prime = arrondir(montant_invest * prime_pct);
  const taux_is = type_zone === 'zai' ? (0) : type_zone === 'zfe' ? 0 : 0.20;

  res.json({
    ok: true, eligible, grand_projet,
    prime_pct: arrondir(prime_pct * 100, 1),
    montant_prime,
    details,
    regime_is: type_zone === 'zai' ? 'Exonération IS 5 ans puis 15%' : type_zone === 'zfe' ? 'Exonération IS permanente' : 'IS droit commun',
    exoneration_droits_douane: type_zone !== 'droit_commun',
    non_eligible_raison: !eligible ? `Seuil non atteint (requis : ${M.seuil_montant.toLocaleString('fr-FR')} MAD & ${M.seuil_emplois} emplois)` : null,
    source: 'Charte Investissement — Loi 03-22 · Décret 2-23-339',
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// ROUTE 11 — TNB 2025
// ══════════════════════════════════════════════════════════════════════════════
router.post('/tnb', optionalAuth, (req, res) => {
  const { valeur_venale = 0, superficie = 0, type_zone = 'urbaine', est_zai = false, annee_acquisition = null } = req.body;
  const B = BAREMES.TNB;
  const taux = est_zai
    ? (type_zone === 'urbaine' ? B.taux_commune_urbaine : B.taux_peripherie) * (1 - B.abattement_ZAI)
    : type_zone === 'urbaine' ? B.taux_commune_urbaine
    : type_zone === 'peripherie' ? B.taux_peripherie
    : B.taux_rural;

  const base_calcul = valeur_venale || (superficie * 3000); // Valeur vénale ou estimation
  const tnb = arrondir(base_calcul * taux);
  const exo_1ere_annee = annee_acquisition && new Date().getFullYear() - new Date(annee_acquisition).getFullYear() < 1;

  res.json({
    ok: true,
    tnb_annuel: exo_1ere_annee ? 0 : tnb,
    tnb_mensuel: arrondir((exo_1ere_annee ? 0 : tnb) / 12),
    taux_applique: arrondir(taux * 100, 3),
    base_calcul: arrondir(base_calcul),
    exoneration_1ere_annee: exo_1ere_annee,
    abattement_zai: est_zai ? '50%' : null,
    source: 'Code Général des Impôts — Art. 244 à 249 · LF 2025',
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// ROUTE 12 — SMIG / Conformité
// ══════════════════════════════════════════════════════════════════════════════
router.post('/smig', optionalAuth, (req, res) => {
  const { salaire = 0, heures_semaine = 44, type_secteur = 'industrie' } = req.body;
  const S = BAREMES.SMIG;

  const conforme = salaire >= S.mensuel_2025;
  const ecart    = arrondir(salaire - S.mensuel_2025);

  res.json({
    ok: true,
    smig_2025: S.mensuel_2025,
    smig_horaire: S.horaire_2025,
    smag_jour: S.smag_jour,
    salaire_saisi: arrondir(salaire),
    conforme,
    ecart,
    message: conforme
      ? `✓ Salaire conforme — excédent de ${ecart.toLocaleString('fr-FR')} MAD`
      : `✗ Non conforme — manque ${Math.abs(ecart).toLocaleString('fr-FR')} MAD pour atteindre le SMIG`,
    source: 'Décret n° 2-24-282 — SMIG 2025',
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// ROUTE 13 — Barèmes de référence (GET — lecture seule)
// ══════════════════════════════════════════════════════════════════════════════
router.get('/baremes', (req, res) => {
  // Exposer uniquement les taux et seuils, PAS les formules de calcul
  res.json({
    ok: true,
    baremes: {
      is_tranches:        BAREMES.IS.tranches_normal,
      ir_tranches:        BAREMES.IR.tranches,
      tva_taux:           Object.entries(BAREMES.TVA.taux).map(([k, v]) => ({ code: k, taux: v * 100 })),
      cnss_taux:          { salarie: { psc: BAREMES.CNSS.psc_salarie * 100, psl: BAREMES.CNSS.psl_salarie * 100, amo: BAREMES.CNSS.amo_salarie * 100 }, patronal: { psc: BAREMES.CNSS.psc_patronal * 100, psl: BAREMES.CNSS.psl_patronal * 100, amo: BAREMES.CNSS.amo_patronal * 100 } },
      smig_2025:          BAREMES.SMIG.mensuel_2025,
      mip_seuils:         { montant: BAREMES.MIP.seuil_montant, emplois: BAREMES.MIP.seuil_emplois },
    },
    version: 'CGI 2024 — LF 2025',
    updated: '2025-01-01',
  });
});

module.exports = router;
