// ═════════════════════════════════════════════════════════════════════════
// MOTEUR SERVEUR — simulateur_charges_sociales.html  (module "charges", plan minimum : gratuit)
// Code de calcul d'origine de la page, déplacé à l'identique côté serveur.
// Exécuté par api/_calc/runtime.js — JAMAIS publié dans le navigateur.
// Pour modifier une formule ou un barème : éditer CE fichier.
// ═════════════════════════════════════════════════════════════════════════
// ── BARÈMES CNSS & IR ─────────────────────────────────────────
const CNSS = {
  psc_sal: 0.0429, psc_pat: 0.0898,
  psl_sal: 0.0396, psl_pat: 0.0793,
  amo_sal: 0.0226, amo_pat: 0.0411,
  plafond: 6000,
  at_pat: 0.01,  // 1% moyen
  tfp_pat: 0.016 // industrie
};


const IR_BAREME = [
  { min: 0,      max: 30000,  taux: 0,    deduction: 0 },
  { min: 30001,  max: 50000,  taux: 0.10, deduction: 3000 },
  { min: 50001,  max: 60000,  taux: 0.20, deduction: 8000 },
  { min: 60001,  max: 80000,  taux: 0.30, deduction: 14000 },
  { min: 80001,  max: 180000, taux: 0.34, deduction: 17200 },
  { min: 180001, max: Infinity,taux: 0.38, deduction: 24400 },
];


function calcIR_annuel(rni_annuel) {
  const tr = IR_BAREME.find(t => rni_annuel <= t.max);
  if (!tr || tr.taux === 0) return 0;
  return Math.max(0, rni_annuel * tr.taux - tr.deduction);
}


function fmt(n, dec = 2) {
  return n.toLocaleString('fr-MA', { minimumFractionDigits: dec, maximumFractionDigits: dec });
}


// ── GÉNÉRATION DU BULLETIN ────────────────────────────────────
function genBulletin() {
  const prenom   = document.getElementById('sal_prenom').value || 'Salarié';
  const nom      = document.getElementById('sal_nom').value || '';
  const mois     = document.getElementById('sal_mois').value;
  const poste    = document.getElementById('sal_poste').value;
  const mat      = document.getElementById('sal_mat').value;
  const base     = parseFloat(document.getElementById('sal_base').value) || 0;
  const transport= parseFloat(document.getElementById('sal_transport').value) || 0;
  const repas    = parseFloat(document.getElementById('sal_repas').value) || 0;
  const prime    = parseFloat(document.getElementById('sal_prime').value) || 0;
  const nbHS     = parseFloat(document.getElementById('sal_hs').value) || 0;
  const tauxH    = parseFloat(document.getElementById('sal_taux_h').value) || 0;
  const majorHS  = parseFloat(document.getElementById('sal_hs_type').value) || 25;
  const nature   = parseFloat(document.getElementById('sal_nature').value) || 0;
  const cimrPct  = parseFloat(document.getElementById('sal_cimr').value) / 100 || 0;
  const isCadre  = document.getElementById('sal_cat').value === 'cadre';

  // ── CALCULS ────────────────────────────────────────────────
  const montantHS   = nbHS * tauxH * (1 + majorHS / 100);
  const brutTotal   = base + prime + montantHS + nature;
  const brutImposable = base + prime + montantHS + nature; // hors transport/repas exonérés

  // CNSS — assiette plafonnée
  const assietteCNSS = Math.min(brutTotal, CNSS.plafond);
  const cnss_sal_psc = assietteCNSS * CNSS.psc_sal;
  const cnss_sal_psl = assietteCNSS * CNSS.psl_sal;
  const amo_sal      = brutTotal * CNSS.amo_sal;
  const totalCNSS_sal = cnss_sal_psc + cnss_sal_psl + amo_sal;

  // CIMR salarié (si cadre)
  const cimr_sal = isCadre ? brutTotal * cimrPct : 0;

  // Revenu Net Imposable
  const abattement = Math.min(brutImposable * 0.20, 2500); // plafond mensuel
  const rni_mensuel = Math.max(0, brutImposable - totalCNSS_sal - cimr_sal - abattement);
  const rni_annuel  = rni_mensuel * 12;

  // IR mensuel
  const ir_annuel  = calcIR_annuel(rni_annuel);
  const ir_mensuel = ir_annuel / 12;

  // Net à payer
  const netAPayer = base + prime + montantHS + nature + transport + repas - totalCNSS_sal - cimr_sal - ir_mensuel;

  // ── COÛT EMPLOYEUR ─────────────────────────────────────────
  const cnss_pat_psc = assietteCNSS * CNSS.psc_pat;
  const cnss_pat_psl = assietteCNSS * CNSS.psl_pat;
  const amo_pat      = brutTotal * CNSS.amo_pat;
  const at_pat       = brutTotal * CNSS.at_pat;
  const tfp_pat      = brutTotal * CNSS.tfp_pat;
  const cimr_pat     = isCadre ? brutTotal * cimrPct : 0;
  const totalChargesPat = cnss_pat_psc + cnss_pat_psl + amo_pat + at_pat + tfp_pat + cimr_pat;
  const coutEmployeur = brutTotal + transport + repas + totalChargesPat;

  // ── BULLETIN HTML ──────────────────────────────────────────
  document.getElementById('b_infos').innerHTML = `
    <div class="bul-info-item"><span>Salarié</span><strong>${prenom} ${nom}</strong></div>
    <div class="bul-info-item"><span>Matricule</span><strong>${mat}</strong></div>
    <div class="bul-info-item"><span>Fonction</span><strong>${poste}</strong></div>
    <div class="bul-info-item"><span>Période</span><strong>${mois}</strong></div>`;

  document.getElementById('b_body').innerHTML = `
    <!-- SALAIRE BRUT -->
    <div class="bul-section">
      <div class="bul-section-title">Éléments du salaire brut</div>
      <div class="bul-row positive"><span class="br-label">Salaire de base</span><span class="br-base">1 mois</span><span class="br-montant">${fmt(base)} MAD</span></div>
      ${prime > 0 ? `<div class="bul-row positive"><span class="br-label">Prime</span><span class="br-base">—</span><span class="br-montant">${fmt(prime)} MAD</span></div>` : ''}
      ${nbHS > 0 ? `<div class="bul-row positive"><span class="br-label">Heures supplémentaires (${nbHS}h × +${majorHS}%)</span><span class="br-base">${fmt(tauxH)} MAD/h</span><span class="br-montant">${fmt(montantHS)} MAD</span></div>` : ''}
      ${nature > 0 ? `<div class="bul-row positive"><span class="br-label">Avantages en nature</span><span class="br-base">—</span><span class="br-montant">${fmt(nature)} MAD</span></div>` : ''}
      <div class="bul-row subtotal"><span class="br-label">Salaire brut imposable</span><span class="br-base"></span><span class="br-montant">${fmt(brutImposable)} MAD</span></div>
    </div>

    <!-- INDEMNITÉS EXONÉRÉES -->
    <div class="bul-section">
      <div class="bul-section-title">Indemnités exonérées d'IR</div>
      ${transport > 0 ? `<div class="bul-row positive"><span class="br-label">Indemnité de transport</span><span class="br-base">Exo. IR ≤ 1 500 MAD</span><span class="br-montant">${fmt(transport)} MAD</span></div>` : ''}
      ${repas > 0 ? `<div class="bul-row positive"><span class="br-label">Indemnité de repas</span><span class="br-base">Exo. IR ≤ 1 440 MAD</span><span class="br-montant">${fmt(repas)} MAD</span></div>` : ''}
    </div>

    <!-- COTISATIONS SALARIALES -->
    <div class="bul-section">
      <div class="bul-section-title">Cotisations salariales (déductions)</div>
      <div class="bul-row negative"><span class="br-label">CNSS — PSC (4,29%)</span><span class="br-base">Base : ${fmt(assietteCNSS)} MAD</span><span class="br-montant">-${fmt(cnss_sal_psc)} MAD</span></div>
      <div class="bul-row negative"><span class="br-label">CNSS — PSL (3,96%)</span><span class="br-base">Base : ${fmt(assietteCNSS)} MAD</span><span class="br-montant">-${fmt(cnss_sal_psl)} MAD</span></div>
      <div class="bul-row negative"><span class="br-label">AMO (2,26%)</span><span class="br-base">Base : ${fmt(brutTotal)} MAD</span><span class="br-montant">-${fmt(amo_sal)} MAD</span></div>
      ${cimr_sal > 0 ? `<div class="bul-row negative"><span class="br-label">CIMR Salarié (${(cimrPct*100).toFixed(1)}%)</span><span class="br-base">Déductible IR</span><span class="br-montant">-${fmt(cimr_sal)} MAD</span></div>` : ''}
      <div class="bul-row subtotal"><span class="br-label">Total cotisations salariales</span><span class="br-base"></span><span class="br-montant">-${fmt(totalCNSS_sal + cimr_sal)} MAD</span></div>
    </div>

    <!-- IR -->
    <div class="bul-section">
      <div class="bul-section-title">Impôt sur le revenu (IR) salarial</div>
      <div class="bul-row"><span class="br-label">Abattement frais professionnels (20%)</span><span class="br-base">Max 2 500 MAD/mois</span><span class="br-montant" style="color:var(--ok)">-${fmt(abattement)} MAD</span></div>
      <div class="bul-row"><span class="br-label">Revenu Net Imposable mensuel</span><span class="br-base">Base IR</span><span class="br-montant">${fmt(rni_mensuel)} MAD</span></div>
      <div class="bul-row negative"><span class="br-label">IR salarial (barème progressif)</span><span class="br-base">RNI annuel : ${fmt(rni_annuel)} MAD</span><span class="br-montant">-${fmt(ir_mensuel)} MAD</span></div>
    </div>

    <!-- COÛT EMPLOYEUR INFO -->
    <div class="bul-section" style="background:rgba(184,134,42,.03)">
      <div class="bul-section-title">Charges patronales (info employeur)</div>
      <div class="bul-row"><span class="br-label">CNSS patronal total</span><span class="br-base">PSC + PSL + AMO + AT</span><span class="br-montant" style="color:var(--wn)">${fmt(cnss_pat_psc + cnss_pat_psl + amo_pat + at_pat)} MAD</span></div>
      <div class="bul-row"><span class="br-label">TFP (1,6%)</span><span class="br-base">Formation professionnelle</span><span class="br-montant" style="color:var(--wn)">${fmt(tfp_pat)} MAD</span></div>
      ${cimr_pat > 0 ? `<div class="bul-row"><span class="br-label">CIMR Patronal</span><span class="br-base">${(cimrPct*100).toFixed(1)}%</span><span class="br-montant" style="color:var(--wn);">${fmt(cimr_pat)} MAD</span></div>` : ''}
      <div class="bul-row subtotal"><span class="br-label">Coût total employeur</span><span class="br-base"></span><span class="br-montant" style="color:var(--wn);">${fmt(coutEmployeur)} MAD</span></div>
    </div>`;

  document.getElementById('b_net').textContent = fmt(netAPayer) + ' MAD';
  document.getElementById('b_footer_info').textContent =
    `Brut ${fmt(brutImposable)} MAD · Charges sal. ${fmt(totalCNSS_sal + cimr_sal)} MAD · IR ${fmt(ir_mensuel)} MAD · Coût emp. ${fmt(coutEmployeur)} MAD`;
}


// ── MASSE SALARIALE ───────────────────────────────────────────
let salaries = [
  { poste: 'Directeur Général', nb: 1, brut: 25000, cat: 'cadre' },
  { poste: 'Ingénieur', nb: 2, brut: 12000, cat: 'cadre' },
  { poste: 'Technicien', nb: 5, brut: 5500, cat: 'ouvrier' },
  { poste: 'Opérateur', nb: 10, brut: 3500, cat: 'ouvrier' },
];


function calcMasse() {
  const rows = document.querySelectorAll('#masseSalaries input');
  // Re-read values
  let idx = 0;
  salaries.forEach((s, i) => {
    s.poste = rows[idx]?.value || s.poste;
    s.nb    = parseInt(rows[idx+1]?.value) || s.nb;
    s.brut  = parseFloat(rows[idx+2]?.value) || s.brut;
    idx += 3;
  });

  let totalBrut = 0, totalCNSS_pat = 0, totalIR = 0, totalNet = 0, totalCout = 0;
  const lignes = salaries.map(s => {
    const b = s.brut;
    const assiette = Math.min(b, CNSS.plafond);
    const cnss_p = assiette * (CNSS.psc_pat + CNSS.psl_pat) + b * (CNSS.amo_pat + CNSS.at_pat + CNSS.tfp_pat);
    const cnss_s = assiette * (CNSS.psc_sal + CNSS.psl_sal) + b * CNSS.amo_sal;
    const abi = Math.min(b * 0.20, 2500);
    const rni_m = Math.max(0, b - cnss_s - abi);
    const ir_m  = calcIR_annuel(rni_m * 12) / 12;
    const net   = b - cnss_s - ir_m;
    const cout  = b + cnss_p;
    totalBrut    += b * s.nb;
    totalCNSS_pat+= cnss_p * s.nb;
    totalIR      += ir_m * s.nb;
    totalNet     += net * s.nb;
    totalCout    += cout * s.nb;
    return `<div class="ms-row"><span>${s.nb}× ${s.poste}</span><div style="text-align:right;font-family:var(--fm)"><div style="font-size:11px;color:var(--sm)">Brut ${fmt(b)} × ${s.nb}</div><div style="font-weight:600;color:var(--gold)">${fmt(cout * s.nb)} MAD/mois</div></div></div>`;
  }).join('');

  document.getElementById('masseResult').style.display = 'block';
  document.getElementById('masseRows').innerHTML = lignes +
    `<div style="height:1px;background:var(--bd);margin:12px 0"></div>
    <div class="ms-row"><span style="color:var(--sm)">Total salaires bruts</span><span style="font-family:var(--fm);color:var(--is)">${fmt(totalBrut)} MAD</span></div>
    <div class="ms-row"><span style="color:var(--sm)">Total charges patronales</span><span style="font-family:var(--fm);color:var(--wn)">${fmt(totalCNSS_pat)} MAD</span></div>
    <div class="ms-row"><span style="color:var(--sm)">Total IR salarial</span><span style="font-family:var(--fm);color:var(--er)">${fmt(totalIR)} MAD</span></div>
    <div class="ms-row"><span style="color:var(--sm)">Total nets à payer</span><span style="font-family:var(--fm);color:var(--ok)">${fmt(totalNet)} MAD</span></div>`;
  document.getElementById('masseTotalEl').textContent = `Coût total mensuel : ${fmt(totalCout)} MAD`;
  document.getElementById('masseFooter').textContent =
    `Annualisé : ${fmt(totalCout * 12)} MAD · Coût moyen/salarié : ${fmt(totalCout / salaries.reduce((a,s)=>a+s.nb,0))} MAD`;
}

// ── Interface avec api/_calc/runtime.js ─────────────────────────────────
var __SI_ENGINE__ = {
  fns: { genBulletin: genBulletin, calcMasse: calcMasse },
  setState: function (s) { s = s || {}; if ('salaries' in s) salaries = s.salaries; },
  getState: function () { return { salaries: salaries }; }
};
