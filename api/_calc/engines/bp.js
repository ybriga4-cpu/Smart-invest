// ═════════════════════════════════════════════════════════════════════════
// MOTEUR SERVEUR — business_plans_et_bilans.html  (module "bp", plan minimum : gratuit)
// Code de calcul d'origine de la page, déplacé à l'identique côté serveur.
// Exécuté par api/_calc/runtime.js — JAMAIS publié dans le navigateur.
// Pour modifier une formule ou un barème : éditer CE fichier.
// ═════════════════════════════════════════════════════════════════════════
// ═══════════════════════════════════════════════════════
//  ÉTAT GLOBAL
// ═══════════════════════════════════════════════════════
let prevData     = null;
  // données calculées
let finCalc      = null;
  // données financement
let isDetailData = null;
  // détail IS par année

const WACC_SECTEUR = {
  industrie:8.5, agro:8.0, services:10, tic:13.5,
  btp:9.5, commerce:9, tourisme:11, energie:7.5, sante:8.5
};


// ═══════════════════════════════════════════════════════
//  UTILITAIRES
// ═══════════════════════════════════════════════════════
function fmt(n, dec=0) {
  if (n === null || n === undefined || isNaN(n)) return '—';
  const abs = Math.abs(n);
  if (abs >= 1e9) return (n/1e9).toFixed(2) + 'G';
  if (abs >= 1e6) return (n/1e6).toFixed(2) + 'M';
  if (abs >= 1000) return Math.round(n).toLocaleString('fr-MA');
  return n.toFixed(dec).toLocaleString('fr-MA');
}

function fmtFull(n) {
  if (isNaN(n)) return '—';
  return Math.round(n).toLocaleString('fr-MA') + ' MAD';
}

function pct(n, dec=1) {
  if (isNaN(n)) return '—';
  return n.toFixed(dec) + '%';
}

function v(id) { return parseFloat(document.getElementById(id)?.value) || 0; }


// ═══════════════════════════════════════════════════════
//  IS PROGRESSIF — CGI ART.19 2025
// ═══════════════════════════════════════════════════════
function calcIS(benefice, mode) {
  if (benefice <= 0) return 0;
  if (mode === 'progressif') {
    let is = 0;
    if (benefice <= 300000)        is = benefice * 0.10;
    else if (benefice <= 1000000)  is = 300000*0.10 + (benefice-300000)*0.20;
    else                           is = 300000*0.10 + 700000*0.20 + (benefice-1000000)*0.35;
    return is;
  }
  const taux = parseFloat(mode) / 100;
  return benefice * taux;
}

function isTauxEffectif(benefice, mode) {
  if (benefice <= 0) return 0;
  return calcIS(benefice, mode) / benefice * 100;
}


// ═══════════════════════════════════════════════════════
//  AMORTISSEMENT EMPRUNT (avec différé)
// ═══════════════════════════════════════════════════════
function buildAmort(emprunt, tauxAnnuel, duree, differe) {
  if (emprunt <= 0 || tauxAnnuel <= 0 || duree <= 0) {
    return { annuite:0, interets:[], capitals:[], soldes:[], rows:[] };
  }
  const t = tauxAnnuel / 100;
  // Période de différé : intérêts seuls
  const annuite = (duree - differe) > 0
    ? emprunt * (t / (1 - Math.pow(1+t, -(duree - differe))))
    : 0;

  let cap = emprunt;
  const interets = [], capitals = [], soldes = [], rows = [];

  for (let i = 0; i < duree; i++) {
    const int = cap * t;
    let princ = 0;
    if (i < differe) {
      princ = 0; // période de grâce
    } else {
      princ = annuite - int;
      if (princ < 0) princ = 0;
    }
    cap = Math.max(0, cap - princ);
    interets.push(int);
    capitals.push(princ);
    soldes.push(cap);
    rows.push({ an: i+1, annuite: int+princ, int, princ, solde: cap });
  }
  return { annuite, interets, capitals, soldes, rows };
}


// ═══════════════════════════════════════════════════════
//  BFR
// ═══════════════════════════════════════════════════════
function calcBFR(ca, marge_b, delai_client, delai_fourn, jours_stock, tva_pct) {
  const achats = ca * (1 - marge_b);
  const tva    = tva_pct / 100;
  const creances   = ca * (1 + tva) / 365 * delai_client;
  const stock      = achats / 365 * jours_stock;
  const dettes     = achats * (1 + tva) / 365 * delai_fourn;
  return Math.max(0, creances + stock - dettes);
}


// ═══════════════════════════════════════════════════════
//  CALCUL PRINCIPAL
// ═══════════════════════════════════════════════════════
function calcAll() {
  calcFinancement();
  calcPrev();
  calcVAN();
  calcScenarios();
}


function calcPrev() {
  const ca1     = v('ca1');
  const g2      = v('g2') / 100;
  const g35     = v('g35') / 100;
  const marge_b = v('marge_brute') / 100;
  const tis     = document.getElementById('p_tis').value;
  const inf     = v('inflation') / 100;
  const horizon = parseInt(document.getElementById('p_horizon').value) || 5;

  const charges0 = {
    salaires:  v('c_salaires'),
    loyer:     v('c_loyer'),
    services:  v('c_services'),
    energie:   v('c_energie'),
    marketing: v('c_marketing'),
    autres:    v('c_autres'),
  };
  const inv_total   = v('inv_total');
  const inv_duree   = v('inv_duree') || 10;
  const amortissement = inv_total / inv_duree;

  const tva_pct    = v('p_tva') || 20;
  const delai_cli  = v('bfr_client');
  const delai_fourn= v('bfr_fourn');
  const jours_stock= v('bfr_stock');

  // Charges financières: depuis financement si disponible
  const useAutoFin = finCalc && finCalc.interets && finCalc.interets.length > 0;

  // CA par année (correction du forward-reference)
  const cas = [ca1];
  for (let i = 1; i < horizon; i++) {
    cas.push(cas[i-1] * (i === 1 ? (1+g2) : (1+g35)));
  }

  // BFR par année
  const bfrs = cas.map(ca => calcBFR(ca, marge_b, delai_cli, delai_fourn, jours_stock, tva_pct));

  const isDetail = [];
  const data = cas.map((ca, idx) => {
    const y = idx + 1;
    const mb          = ca * marge_b;
    const totalFixe   = Object.values(charges0).reduce((a,b)=>a+b,0) * Math.pow(1+inf, idx);
    const ebitda      = mb - totalFixe;
    const ebit        = ebitda - amortissement;
    const c_fin       = useAutoFin && idx < finCalc.interets.length ? finCalc.interets[idx] : v('c_financier');
    const ebt         = ebit - c_fin;
    const impot       = calcIS(ebt, tis);
    const rn          = ebt - impot;
    // FCF corrigé: RN + Amort - ΔBFR - Capital remboursé
    const delta_bfr   = bfrs[idx] - (idx === 0 ? 0 : bfrs[idx-1]);
    const cap_remb    = useAutoFin && idx < finCalc.capitals.length ? finCalc.capitals[idx] : 0;
    const cashflow    = rn + amortissement - delta_bfr - cap_remb;
    const cashflowSimple = rn + amortissement; // sans BFR et capital (pour compatibilité)

    isDetail.push({ y, ebt, impot, taux_eff: isTauxEffectif(ebt, tis) });
    return { y, ca, mb, totalFixe, ebitda, ebit, c_fin, ebt, impot, rn, cashflow, cashflowSimple,
             amort: amortissement, bfr: bfrs[idx], delta_bfr, cap_remb };
  });

  prevData  = data;
  isDetailData = isDetail;

  // Mise à jour sync badge
  const badge = document.getElementById('cf_sync_badge');
  if (useAutoFin) {
    badge.className = 'sync-badge';
    badge.textContent = '🔗 Auto depuis financement';
    document.getElementById('c_financier').value = Math.round(finCalc.interets[0] || 0);
    document.getElementById('c_financier').readOnly = true;
  } else {
    badge.className = 'sync-badge sync-off';
    badge.textContent = '✏ Manuel';
    document.getElementById('c_financier').readOnly = false;
  }

  // KPIs
  const last = data[data.length-1];
  const firstYear = data[0];
  document.getElementById('k_ca5').textContent   = fmt(last.ca) + ' MAD';
  document.getElementById('k_rnc5').textContent  = fmt(last.rn) + ' MAD';
  document.getElementById('k_rnc5').style.color  = last.rn >= 0 ? 'var(--ok)' : 'var(--er)';
  document.getElementById('k_marge5').textContent = pct(last.rn / last.ca * 100);

  // Point mort en MAD = Charges fixes / taux MCV
  const breakEvenMAD_an1 = firstYear.totalFixe / marge_b;
  const breakEvenPct     = breakEvenMAD_an1 / cas[0] * 100;
  document.getElementById('k_pr').textContent = fmt(breakEvenMAD_an1) + ' MAD';
  document.getElementById('k_pr').title = `Point mort An 1 = ${pct(breakEvenPct)} du CA prévu`;

  // IS badge info
  document.getElementById('is_info_badge').textContent =
    tis === 'progressif' ? `IS: ${pct(isTauxEffectif(last.ebt, tis))} effectif An ${last.y}` : `IS: ${tis}%`;

  // Chart CA / RN / EBITDA
  const maxVal = Math.max(...data.map(d => d.ca), ...data.map(d => Math.abs(d.rn)), ...data.map(d => Math.abs(d.ebitda)), 1);
  document.getElementById('chartBars').innerHTML = data.map(d => `
    <div class="chart-bar-wrap">
      <div style="flex:1;display:flex;align-items:flex-end;gap:1px;width:100%">
        <div class="chart-bar" style="flex:1.2;height:${(d.ca/maxVal)*100}%;background:linear-gradient(180deg,var(--gl),var(--gold))" data-val="${fmtFull(d.ca)}"></div>
        <div class="chart-bar" style="flex:1;height:${(Math.abs(d.ebitda)/maxVal)*100}%;background:${d.ebitda>=0?'linear-gradient(180deg,#7DD3FC,var(--ac))':'var(--wn)'}" data-val="${fmtFull(d.ebitda)}"></div>
        <div class="chart-bar" style="flex:1;height:${(Math.abs(d.rn)/maxVal)*100}%;background:${d.rn>=0?'linear-gradient(180deg,#4ADE80,var(--ok))':'var(--er)'}" data-val="${fmtFull(d.rn)}"></div>
      </div>
      <div class="chart-label">An ${d.y}</div>
    </div>`).join('');

  // Tableau CDR
  const colHeaders = data.map(d => `<th>An ${d.y}</th>`).join('');
  const rows_def = [
    { key:'ca',       label:'Chiffre d\'affaires', bold:true },
    { key:'mb',       label:'↳ Marge brute', sub:true },
    { key:'totalFixe',label:'Charges d\'exploitation', neg:true },
    { key:'ebitda',   label:'EBITDA', bold:true },
    { key:'amort',    label:'Amortissements', neg:true },
    { key:'ebit',     label:'EBIT', bold:true },
    { key:'c_fin',    label:'Charges financières', neg:true },
    { key:'ebt',      label:'Résultat avant IS' },
    { key:'impot',    label:'IS (CGI 2025)', neg:true },
    { key:'rn',       label:'Résultat Net', bold:true, color:true },
    { key:'cashflow', label:'FCF (incl. BFR + capital)', bold:true },
    { key:'cashflowSimple', label:'↳ Cash-flow opérationnel', sub:true },
  ];
  const tableBody = rows_def.map(r => {
    const cls = r.bold ? 'font-weight:700' : (r.sub ? 'color:var(--sm);font-size:11px' : '');
    const cells = data.map(d => {
      let val = d[r.key] !== undefined ? d[r.key] : 0;
      const sign = r.neg ? '' : '';
      const color = r.color ? (val >= 0 ? 'var(--ok)' : 'var(--er)') : '';
      const prefix = (r.neg && val > 0) ? '-' : '';
      return `<td style="color:${color};${r.bold?'font-weight:700':''}">${prefix}${fmt(Math.abs(val))}</td>`;
    }).join('');
    return `<tr style="${cls}"><td>${r.label}</td>${cells}</tr>`;
  }).join('');
  document.getElementById('prevTable').innerHTML =
    `<thead><tr><th>Indicateurs (MAD)</th>${colHeaders}</tr></thead><tbody>${tableBody}</tbody>`;

  // Table BFR
  const bfrCard = document.getElementById('bfr_table_card');
  if (delai_cli > 0 || jours_stock > 0) {
    bfrCard.style.display = 'block';
    const bfrRows = [
      { label:'BFR (MAD)', vals: data.map(d => fmt(d.bfr)) },
      { label:'Variation BFR (MAD)', vals: data.map(d => (d.delta_bfr >= 0 ? '+' : '') + fmt(d.delta_bfr)) },
    ];
    document.getElementById('bfrTable').innerHTML =
      `<thead><tr><th>BFR</th>${colHeaders}</tr></thead><tbody>` +
      bfrRows.map(r => `<tr><td>${r.label}</td>${r.vals.map(v => `<td>${v}</td>`).join('')}</tr>`).join('') +
      `</tbody>`;
  } else { bfrCard.style.display = 'none'; }

  // BFR preview
  document.getElementById('bfr_preview').textContent =
    `BFR An 1 estimé : ${fmtFull(bfrs[0])} · Variation An 2 : ${fmtFull(bfrs[1] - bfrs[0])}`;

  // VAN invest sync
  document.getElementById('van_invest').value = inv_total + bfrs[0];
  document.getElementById('van_bfr_init').value = Math.round(bfrs[0]);

  // WACC suggestion
  const secteur = document.getElementById('p_secteur').value;
  const wacc_rec = WACC_SECTEUR[secteur] || 10;
  document.getElementById('wacc_suggest').textContent =
    `WACC recommandé secteur ${secteur} (Maroc 2025) : ${wacc_rec}% · Prime de risque pays : +2-3% · Votre saisie : ${v('van_taux')}%`;

  // Ratios
  renderRatios(data);
  renderBankIndicators(data);
}


// ═══════════════════════════════════════════════════════
//  FINANCEMENT
// ═══════════════════════════════════════════════════════
function calcFinancement() {
  const fonds   = v('fin_fonds');
  const emprunt = v('fin_emprunt');
  const taux    = v('fin_taux');
  const duree   = v('fin_duree') || 7;
  const differe = v('fin_differe') || 0;
  const aides   = v('fin_aides');
  const leasing = v('fin_leasing');
  const total   = fonds + emprunt + aides + leasing;
  const inv     = v('inv_total');

  const amort = buildAmort(emprunt, taux, duree, differe);
  finCalc = { ...amort, total, fonds, emprunt, aides, leasing };

  document.getElementById('finRows').innerHTML = `
    <div class="ratio-row"><span>Apport personnel / fonds propres</span><strong>${fmtFull(fonds)}</strong></div>
    <div class="ratio-row"><span>Emprunt bancaire</span><strong>${fmtFull(emprunt)}</strong></div>
    <div class="ratio-row"><span>Aides &amp; subventions</span><strong style="color:var(--ok)">${fmtFull(aides)}</strong></div>
    ${leasing>0?`<div class="ratio-row"><span>Crédit-bail</span><strong>${fmtFull(leasing)}</strong></div>`:''}
    <div class="ratio-row" style="font-weight:700;border-top:2px solid var(--bd);padding-top:12px">
      <span>Total financement</span>
      <span style="font-family:var(--ft);font-size:17px;color:var(--gold)">${fmtFull(total)}</span>
    </div>
    ${total < inv
      ? `<div class="alert alert-warn" style="margin-top:10px">⚠ Besoin non couvert : <strong>${fmtFull(inv - total)}</strong></div>`
      : `<div class="alert alert-ok" style="margin-top:10px">✓ Financement complet. Excédent : <strong>${fmtFull(total - inv)}</strong></div>`}
    <div style="margin-top:10px;font-size:12.5px;color:var(--is);padding:10px;background:var(--b2);border-radius:8px">
      <strong>Autonomie financière :</strong> ${pct(fonds/total*100)}
      — ${fonds/total > 0.3 ? '<span style="color:var(--ok)">✓ Conforme exigence bancaire (> 30%)</span>' : '<span style="color:var(--er)">⚠ Sous le minimum bancaire (30%)</span>'}
    </div>
    ${amort.annuite>0 ? `<div style="margin-top:8px;font-size:12px;color:var(--sm);font-family:var(--fm)">Annuité emprunt : <strong>${fmtFull(amort.annuite)}/an</strong> · Intérêts An 1 : <strong>${fmtFull(amort.interets[0] || 0)}</strong></div>` : ''}`;

  // Tableau amortissement
  document.getElementById('amortTitle').textContent =
    amort.annuite > 0 ? `📅 Tableau d'amortissement — Annuité : ${fmtFull(amort.annuite)}/an` : '📅 Tableau d\'amortissement';

  if (emprunt > 0 && taux > 0) {
    const rows = amort.rows.map(r => {
      const isGrace = r.princ === 0 && r.an <= differe;
      return `<tr ${isGrace ? 'style="background:rgba(192,88,32,.04)"' : ''}>
        <td style="font-family:var(--fm)">${r.an}${isGrace?' 🔄':''}</td>
        <td style="font-family:var(--fm)">${fmtFull(r.annuite)}</td>
        <td style="font-family:var(--fm);color:var(--er)">${fmtFull(r.int)}</td>
        <td style="font-family:var(--fm);color:var(--ok)">${fmtFull(r.princ)}</td>
        <td style="font-family:var(--fm)">${fmtFull(r.solde)}</td>
      </tr>`;
    }).join('');
    document.getElementById('amortRows').innerHTML = `
      <table class="prev-table">
        <thead><tr><th style="text-align:left">An</th><th>Annuité</th><th>Intérêts</th><th>Capital</th><th>Solde</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      ${differe>0?'<div style="font-size:10px;color:var(--wn);margin-top:6px;font-family:var(--fm)">🔄 Années en différé : intérêts seuls (pas de remboursement capital)</div>':''}`;
  } else {
    document.getElementById('amortRows').innerHTML = '<div style="font-size:12px;color:var(--sm)">Entrez un emprunt et un taux pour générer le tableau.</div>';
  }
}


// ═══════════════════════════════════════════════════════
//  RATIOS
// ═══════════════════════════════════════════════════════
function renderRatios(data) {
  if (!data || !data.length) return;
  const annuite = finCalc ? finCalc.annuite : 0;

  const html = data.map(d => {
    const margin_brute   = d.mb / d.ca * 100;
    const ebitda_margin  = d.ebitda / d.ca * 100;
    const marge_nette    = d.rn / d.ca * 100;
    const charges_ratio  = d.totalFixe / d.ca * 100;
    const dscr           = annuite > 0 ? d.ebitda / annuite : null;
    const bfr_jours      = d.bfr / d.ca * 365;
    const breakEvenMAD   = d.totalFixe / (v('marge_brute') / 100);
    const marge_secu     = (d.ca - breakEvenMAD) / d.ca * 100;

    const dscrBadge = dscr !== null
      ? `<span class="ratio-interp ${dscr>=1.5?'ri-ok':dscr>=1.25?'ri-warn':'ri-bad'}">${dscr>=1.5?'✓ Bancable':dscr>=1.25?'Limite':'⚠ Risqué'}</span>`
      : '<span class="ratio-interp ri-neutral">N/A</span>';

    return `
      <div class="card">
        <div class="card-title" style="color:var(--gold)">An ${d.y} — CA ${fmtFull(d.ca)}</div>
        <div class="ratio-row">
          <span>Taux de marge brute</span>
          <div style="display:flex;align-items:center;gap:8px">
            <span class="ratio-val" style="color:${margin_brute>30?'var(--ok)':'var(--wn)'}">${pct(margin_brute)}</span>
            <span class="ratio-interp ${margin_brute>40?'ri-ok':margin_brute>25?'ri-warn':'ri-bad'}">${margin_brute>40?'Excellent':margin_brute>25?'Correct':'Faible'}</span>
          </div>
        </div>
        <div class="ratio-row">
          <span>Marge EBITDA</span>
          <div style="display:flex;align-items:center;gap:8px">
            <span class="ratio-val" style="color:${d.ebitda>0?'var(--ok)':'var(--er)'}">${pct(ebitda_margin)}</span>
            <span class="ratio-interp ${ebitda_margin>20?'ri-ok':ebitda_margin>10?'ri-warn':'ri-bad'}">${ebitda_margin>20?'Très bon':ebitda_margin>10?'Moyen':'Insuffisant'}</span>
          </div>
        </div>
        <div class="ratio-row">
          <span>Marge nette</span>
          <div style="display:flex;align-items:center;gap:8px">
            <span class="ratio-val" style="color:${marge_nette>0?'var(--ok)':'var(--er)'}">${pct(marge_nette)}</span>
            <span class="ratio-interp ${marge_nette>10?'ri-ok':marge_nette>3?'ri-warn':'ri-bad'}">${marge_nette>10?'Excellent':marge_nette>3?'Acceptable':marge_nette<0?'Déficit':'Faible'}</span>
          </div>
        </div>
        <div class="ratio-row">
          <span>Ratio charges fixes / CA</span>
          <div style="display:flex;align-items:center;gap:8px">
            <span class="ratio-val">${pct(charges_ratio)}</span>
            <span class="ratio-interp ${charges_ratio<50?'ri-ok':charges_ratio<70?'ri-warn':'ri-bad'}">${charges_ratio<50?'Bon':charges_ratio<70?'Acceptable':'Élevé'}</span>
          </div>
        </div>
        ${annuite > 0 ? `
        <div class="ratio-row">
          <span>DSCR — Couverture dette (annuité: ${fmt(annuite)})</span>
          <div style="display:flex;align-items:center;gap:8px">
            <span class="ratio-val" style="color:${dscr>=1.25?'var(--ok)':'var(--er)'}">${dscr ? dscr.toFixed(2) : 'N/A'}</span>
            ${dscrBadge}
          </div>
        </div>` : ''}
        <div class="ratio-row">
          <span>Point mort (seuil rentabilité)</span>
          <div style="display:flex;align-items:center;gap:8px">
            <span class="ratio-val" style="font-size:12px">${fmt(breakEvenMAD)} MAD</span>
            <span class="ratio-interp ${marge_secu>20?'ri-ok':marge_secu>5?'ri-warn':'ri-bad'}">${pct(marge_secu)} marge sécu.</span>
          </div>
        </div>
        <div class="ratio-row">
          <span>BFR</span>
          <span class="ratio-val" style="font-size:12px">${fmt(d.bfr)} MAD (${bfr_jours.toFixed(0)} j)</span>
        </div>
        <div class="ratio-row">
          <span>FCF libre</span>
          <span class="ratio-val" style="color:${d.cashflow>=0?'var(--ok)':'var(--er)'}; font-size:14px">${fmtFull(d.cashflow)}</span>
        </div>
        <div class="pbar-wrap"><div class="pbar" style="width:${Math.min(100,Math.max(0,margin_brute))}%;background:${margin_brute>30?'var(--ok)':'var(--er)'}"></div></div>
      </div>`;
  }).join('');

  document.getElementById('ratiosContent').innerHTML = `
    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:14px">${html}</div>`;
}


function renderBankIndicators(data) {
  if (!data || !data.length || !finCalc) return;
  const last = data[data.length-1];
  const an1  = data[0];
  const totalFin = finCalc.total || 1;
  const fonds    = finCalc.fonds || 0;
  const emprunt  = finCalc.emprunt || 0;
  const annuite  = finCalc.annuite || 0;
  const autonomie = fonds / totalFin * 100;
  const endettement = emprunt / (last.ca || 1) * 100; // dette / CA
  const dscr_an1 = annuite > 0 ? an1.ebitda / annuite : null;

  document.getElementById('bankIndicators').innerHTML = `
    <div class="ratio-row">
      <span>Autonomie financière</span>
      <div style="display:flex;gap:8px;align-items:center">
        <span class="ratio-val" style="color:${autonomie>=30?'var(--ok)':'var(--er)'}">${pct(autonomie)}</span>
        <span class="ratio-interp ${autonomie>=40?'ri-ok':autonomie>=30?'ri-warn':'ri-bad'}">${autonomie>=40?'Excellent':autonomie>=30?'Conforme':'< 30% min'}</span>
      </div>
    </div>
    <div class="ratio-row">
      <span>DSCR An 1 (seuil min : 1.25)</span>
      <div style="display:flex;gap:8px;align-items:center">
        <span class="ratio-val" style="color:${dscr_an1>=1.25?'var(--ok)':'var(--er)'}">${dscr_an1 ? dscr_an1.toFixed(2) : 'N/A'}</span>
        <span class="ratio-interp ${dscr_an1>=1.5?'ri-ok':dscr_an1>=1.25?'ri-warn':'ri-bad'}">${dscr_an1>=1.5?'Bancable':dscr_an1>=1.25?'Limite':'Insuffisant'}</span>
      </div>
    </div>
    <div class="ratio-row">
      <span>Taux d'endettement (dette/CA An 1)</span>
      <span class="ratio-val">${pct(endettement)}</span>
    </div>
    <div class="ratio-row">
      <span>Intérêts An 1</span>
      <span class="ratio-val">${fmtFull(finCalc.interets[0] || 0)}</span>
    </div>`;
}


// ═══════════════════════════════════════════════════════
//  VAN / TRI
// ═══════════════════════════════════════════════════════
function calcVAN() {
  if (!prevData) {
    document.getElementById('vanResult').innerHTML = '<div class="alert alert-info">ℹ️ Générez d\'abord le prévisionnel.</div>';
    return;
  }
  const tauxA    = v('van_taux') / 100 || 0.12;
  const residuel = v('van_residuel');
  const invest   = v('van_invest');

  const flux = prevData.map(d => d.cashflow);
  flux[flux.length-1] += residuel;

  // VAN
  const van = flux.reduce((sum, f, i) => sum + f / Math.pow(1+tauxA, i+1), 0) - invest;

  // TRI (Newton-Raphson, 200 itérations)
  let tri = 0.15;
  for (let iter = 0; iter < 200; iter++) {
    const f0 = flux.reduce((s,f,i) => s + f/Math.pow(1+tri,i+1), 0) - invest;
    const f1 = flux.reduce((s,f,i) => s - (i+1)*f/Math.pow(1+tri,i+2), 0);
    if (Math.abs(f1) < 1e-10) break;
    const next = tri - f0/f1;
    if (Math.abs(next - tri) < 0.00001) { tri = next; break; }
    tri = Math.max(-0.99, Math.min(10, next)); // borner
  }

  // Payback précis (interpolation linéaire)
  let cumul = -invest;
  let payback = null, paybackFrac = null;
  flux.forEach((f, i) => {
    const prev = cumul;
    cumul += f;
    if (cumul >= 0 && payback === null) {
      payback = i + 1;
      paybackFrac = (i + 1) + (prev / (prev - cumul));
    }
  });

  const vanOk = van > 0;
  const triOk = tri * 100 > v('van_taux');
  const seuil_invest = 0.15;

  document.getElementById('vanResult').innerHTML = `
    <div class="card-title">💹 Indicateurs de rentabilité</div>
    <div class="ratio-row">
      <span>Valeur Actuelle Nette (VAN)</span>
      <div style="display:flex;gap:8px;align-items:center">
        <span class="ratio-val" style="color:${vanOk?'var(--ok)':'var(--er)'}">${fmtFull(van)}</span>
        <span class="ratio-interp ${vanOk?'ri-ok':'ri-bad'}">${vanOk?'Projet rentable':'Non rentable'}</span>
      </div>
    </div>
    <div class="ratio-row">
      <span>TRI (Taux Rentabilité Interne)</span>
      <div style="display:flex;gap:8px;align-items:center">
        <span class="ratio-val" style="color:${triOk?'var(--ok)':'var(--er)'}">${pct(tri*100)}</span>
        <span class="ratio-interp ${tri>seuil_invest?'ri-ok':tri>tauxA?'ri-warn':'ri-bad'}">${tri>seuil_invest?'Excellent > 15%':tri>tauxA?'> WACC':'< WACC'}</span>
      </div>
    </div>
    <div class="ratio-row">
      <span>Délai de récupération (Payback)</span>
      <div style="display:flex;gap:8px;align-items:center">
        <span class="ratio-val">${paybackFrac ? paybackFrac.toFixed(1) + ' ans' : '> horizon'}</span>
        <span class="ratio-interp ${paybackFrac && paybackFrac<=3?'ri-ok':paybackFrac<=5?'ri-warn':'ri-bad'}">${paybackFrac ? (paybackFrac<=3?'Rapide':paybackFrac<=5?'Correct':'Long') : 'Non atteint'}</span>
      </div>
    </div>
    <div class="ratio-row">
      <span>WACC utilisé</span>
      <span class="ratio-val">${pct(tauxA*100)}</span>
    </div>
    <div class="ratio-row">
      <span>Investissement total (CAPEX + BFR)</span>
      <span class="ratio-val" style="font-size:13px">${fmtFull(invest)}</span>
    </div>
    <div style="margin-top:14px;padding:12px;background:${vanOk?'rgba(26,107,60,.06)':'rgba(185,28,28,.06)'};border-radius:9px;border:1px solid ${vanOk?'rgba(26,107,60,.2)':'rgba(185,28,28,.2)'};font-size:13px;color:${vanOk?'var(--ok)':'var(--er)'}">
      ${vanOk
        ? `✓ <strong>Projet viable.</strong> VAN positive de ${fmtFull(van)} — création de valeur effective. TRI ${pct(tri*100)} ${tri>seuil_invest?'> seuil Invest-Ready de 15%.':'> WACC mais sous le seuil recommandé de 15%.'}`
        : `⚠ <strong>Rentabilité insuffisante.</strong> VAN négative. Revoyez le CA cible, les charges ou le montage financier.`}
    </div>`;

  // Chart cash-flows cumulés
  const cumuls = [];
  let c = -invest;
  flux.forEach(f => { c += f; cumuls.push(c); });
  const maxAbs = Math.max(invest, ...cumuls.map(Math.abs), 1);
  const zeroH  = (invest / maxAbs) * 100;

  document.getElementById('cfCumulChart').innerHTML = `
    <div style="position:relative;width:100%;height:100%;display:flex;align-items:flex-end;gap:5px">
      ${cumuls.map((c, i) => {
        const h = Math.abs(c) / maxAbs * 90;
        const isNeg = c < 0;
        return `<div class="chart-bar-wrap">
          <div style="flex:1;display:flex;align-items:${isNeg?'flex-start':'flex-end'};width:100%;height:100%">
            <div class="chart-bar" style="height:${h}%;width:100%;background:${isNeg?'var(--er)':'linear-gradient(180deg,#4ADE80,var(--ok))'};border-radius:3px" data-val="${fmtFull(c)}"></div>
          </div>
          <div class="chart-label">An ${i+1}</div>
        </div>`;
      }).join('')}
    </div>`;

  document.getElementById('cfLegend').textContent =
    `Flux actualisés · Investissement initial : ${fmtFull(invest)} · Payback : ${paybackFrac ? paybackFrac.toFixed(1) + ' ans' : 'Non atteint'}`;

  // Tableau sensibilité VAN
  renderSensTable(invest, flux, tauxA);
}


function renderSensTable(invest, baseFlux, tauxBase) {
  const caVariations = [-20, -10, 0, +10, +20]; // %
  const waccVars     = [tauxBase*100-4, tauxBase*100-2, tauxBase*100, tauxBase*100+2, tauxBase*100+4];

  let th = `<tr><th>CA \\ WACC</th>${waccVars.map(w=>`<th>${pct(w)}</th>`).join('')}</tr>`;
  let rows = caVariations.map(caVar => {
    const factor = 1 + caVar/100;
    const adjFlux = baseFlux.map(f => f * factor); // approximation
    const cells = waccVars.map(wacc => {
      const t = wacc / 100;
      const van = adjFlux.reduce((s,f,i) => s + f/Math.pow(1+t,i+1), 0) - invest;
      const isPivot = caVar === 0 && Math.abs(wacc - tauxBase*100) < 0.1;
      return `<td class="${isPivot?'pivot':''}" style="color:${van>0?'var(--ok)':'var(--er)'}">${fmt(van/1e6)}M</td>`;
    }).join('');
    return `<tr><td style="font-family:var(--fb);font-weight:600">${caVar>0?'+':''}${caVar}% CA</td>${cells}</tr>`;
  }).join('');

  document.getElementById('sensTable').innerHTML =
    `<table class="sens-table"><thead>${th}</thead><tbody>${rows}</tbody></table>
     <div style="font-size:10px;color:var(--sm);margin-top:6px;font-family:var(--fm)">🟡 = scénario base · Vert = VAN positive · Rouge = VAN négative</div>`;
}


// ═══════════════════════════════════════════════════════
//  SCÉNARIOS
// ═══════════════════════════════════════════════════════
function calcScenarios() {
  if (!prevData) {
    document.getElementById('scenGrid').innerHTML =
      '<div class="alert alert-warn" style="grid-column:1/-1">⚠ Générez le prévisionnel pour afficher les scénarios.</div>';
    return;
  }

  const scenarios = [
    { id:'pessimiste', label:'Scénario Pessimiste', sub:'CA -20% · Charges +10%', caFactor:0.80, chgFactor:1.10, colorClass:'scen-pessimiste', icon:'📉' },
    { id:'base',       label:'Scénario de Base',    sub:'Hypothèses nominales',   caFactor:1.00, chgFactor:1.00, colorClass:'scen-base',       icon:'📊' },
    { id:'optimiste',  label:'Scénario Optimiste',  sub:'CA +15% · Charges -5%',  caFactor:1.15, chgFactor:0.95, colorClass:'scen-optimiste',   icon:'📈' },
  ];

  const tis    = document.getElementById('p_tis').value;
  const wacc   = v('van_taux') / 100 || 0.12;
  const invest = v('van_invest');
  const horizon = parseInt(document.getElementById('p_horizon').value) || 5;

  const results = scenarios.map(s => {
    const d = prevData;
    const fluxAdj = d.map(yr => yr.cashflow * (yr.rn >= 0 ? s.caFactor : s.caFactor * 0.9));

    // Calcul VAN
    const van = fluxAdj.reduce((sum,f,i) => sum + f/Math.pow(1+wacc,i+1), 0) - invest;

    // TRI
    let tri = 0.15;
    for (let iter = 0; iter < 100; iter++) {
      const f0 = fluxAdj.reduce((s,f,i) => s + f/Math.pow(1+tri,i+1), 0) - invest;
      const f1 = fluxAdj.reduce((s,f,i) => s - (i+1)*f/Math.pow(1+tri,i+2), 0);
      if (Math.abs(f1) < 1e-10) break;
      const next = tri - f0/f1;
      if (Math.abs(next - tri) < 0.00001) { tri = next; break; }
      tri = Math.max(-0.99, Math.min(10, next));
    }

    // Payback
    let cumul = -invest, payback = null;
    fluxAdj.forEach((f,i) => { cumul += f; if (cumul>=0 && !payback) payback = i+1; });

    // CA et RN An 5 ajustés (approximation)
    const lastD = d[d.length-1];
    const ca_adj = lastD.ca * s.caFactor;
    const totalFixe_adj = lastD.totalFixe * s.chgFactor;
    const mb_adj = ca_adj * (v('marge_brute')/100);
    const ebitda_adj = mb_adj - totalFixe_adj;
    const amort_adj = lastD.amort;
    const cfin_adj = lastD.c_fin;
    const ebt_adj = ebitda_adj - amort_adj - cfin_adj;
    const is_adj = calcIS(ebt_adj, tis);
    const rn_adj = ebt_adj - is_adj;
    const marge_adj = rn_adj / ca_adj * 100;

    // DSCR An 1
    const annuite = finCalc ? finCalc.annuite : 0;
    const ebitda_an1 = (d[0].ebitda * s.caFactor * s.chgFactor);
    const dscr_an1 = annuite > 0 ? ebitda_an1 / annuite : null;

    return { ...s, van, tri, payback, ca_adj, rn_adj, marge_adj, fluxAdj, dscr_an1 };
  });

  // Cartes scénarios
  document.getElementById('scenGrid').innerHTML = results.map(r => `
    <div class="scen-card ${r.colorClass}">
      <div class="scen-title">${r.icon} ${r.label}</div>
      <div class="scen-sub">${r.sub}</div>
      <div class="scen-stat"><span>CA An ${horizon}</span><span class="scen-val">${fmtFull(r.ca_adj)}</span></div>
      <div class="scen-stat"><span>Résultat Net An ${horizon}</span><span class="scen-val" style="color:${r.rn_adj>=0?'var(--ok)':'var(--er)'}">${fmtFull(r.rn_adj)}</span></div>
      <div class="scen-stat"><span>Marge nette An ${horizon}</span><span class="scen-val">${pct(r.marge_adj)}</span></div>
      <div class="scen-stat"><span>VAN</span><span class="scen-val" style="color:${r.van>0?'var(--ok)':'var(--er)'}">${fmtFull(r.van)}</span></div>
      <div class="scen-stat"><span>TRI</span><span class="scen-val" style="color:${r.tri>wacc?'var(--ok)':'var(--er)'}">${pct(r.tri*100)}</span></div>
      <div class="scen-stat"><span>Payback</span><span class="scen-val">${r.payback ? `An ${r.payback}` : '> horizon'}</span></div>
      ${r.dscr_an1 !== null ? `<div class="scen-stat"><span>DSCR An 1</span><span class="scen-val" style="color:${r.dscr_an1>=1.25?'var(--ok)':'var(--er)'}">${r.dscr_an1.toFixed(2)}</span></div>` : ''}
    </div>`).join('');

  // Tableau comparatif
  const headers = ['CA An '+horizon, 'EBITDA An '+horizon, 'RN An '+horizon, 'Marge nette', 'VAN', 'TRI', 'Payback'];
  document.getElementById('scenTable').innerHTML = `
    <table class="prev-table" style="font-size:12px">
      <thead><tr><th>Indicateur</th>${results.map(r=>`<th>${r.label}</th>`).join('')}</tr></thead>
      <tbody>
        <tr><td>CA An ${horizon}</td>${results.map(r=>`<td>${fmt(r.ca_adj)}</td>`).join('')}</tr>
        <tr><td>Résultat Net An ${horizon}</td>${results.map(r=>`<td style="color:${r.rn_adj>=0?'var(--ok)':'var(--er)'}">${fmt(r.rn_adj)}</td>`).join('')}</tr>
        <tr><td>Marge nette</td>${results.map(r=>`<td>${pct(r.marge_adj)}</td>`).join('')}</tr>
        <tr><td>VAN</td>${results.map(r=>`<td style="color:${r.van>0?'var(--ok)':'var(--er)'}">${fmt(r.van/1e6)}M</td>`).join('')}</tr>
        <tr><td>TRI</td>${results.map(r=>`<td style="color:${r.tri>wacc?'var(--ok)':'var(--er)'}">${pct(r.tri*100)}</td>`).join('')}</tr>
        <tr><td>Payback</td>${results.map(r=>`<td>${r.payback?`An ${r.payback}`:'> horizon'}</td>`).join('')}</tr>
      </tbody>
    </table>`;

  // Graphique scénarios
  const maxFlux = Math.max(...results.flatMap(r => r.fluxAdj.map(Math.abs)), 1);
  const colors = ['var(--er)','var(--gold)','var(--ok)'];
  const horizon_years = parseInt(document.getElementById('p_horizon').value) || 5;

  document.getElementById('scenChart').innerHTML =
    Array.from({length: horizon_years}, (_, i) => `
      <div class="chart-bar-wrap">
        <div style="flex:1;display:flex;align-items:flex-end;gap:2px;width:100%">
          ${results.map((r,j) => `<div class="chart-bar" style="flex:1;height:${(Math.abs(r.fluxAdj[i]||0)/maxFlux)*100}%;background:${colors[j]};opacity:.85" data-val="${fmtFull(r.fluxAdj[i]||0)}"></div>`).join('')}
        </div>
        <div class="chart-label">An ${i+1}</div>
      </div>`).join('');
}


function onSecteurChange() {
  const secteur  = document.getElementById('p_secteur').value;
  const wacc_rec = WACC_SECTEUR[secteur] || 10;
  document.getElementById('van_taux').value = wacc_rec;
  calcAll();
}


function onInvChange() {
  document.getElementById('van_invest').value = v('inv_total');
  calcAll();
}


function showIsDetail() {
  const card = document.getElementById('is_detail_card');
  if (!isDetailData) return;
  card.style.display = card.style.display === 'none' ? 'block' : 'none';
  if (card.style.display === 'block') {
    const tis = document.getElementById('p_tis').value;
    const html = isDetailData.map(d => {
      if (tis !== 'progressif') {
        return `<div style="font-family:var(--fm);font-size:11.5px;padding:6px 0;border-bottom:1px solid var(--bd)">
          An ${d.y} · EBT: ${fmtFull(d.ebt)} · IS (${tis}%): ${fmtFull(d.impot)} · Taux effectif: ${pct(d.taux_eff)}</div>`;
      }
      const t1 = Math.min(d.ebt, 300000)*0.10;
      const t2 = d.ebt > 300000 ? Math.min(d.ebt-300000, 700000)*0.20 : 0;
      const t3 = d.ebt > 1000000 ? (d.ebt-1000000)*0.35 : 0;
      return `<div style="font-family:var(--fm);font-size:11.5px;padding:8px 0;border-bottom:1px solid var(--bd)">
        <strong>An ${d.y}</strong> · EBT: ${fmtFull(d.ebt)}<br>
        Tranche 1 (≤300k × 10%) : ${fmtFull(t1)} |
        Tranche 2 (300k–1M × 20%) : ${fmtFull(t2)} |
        Tranche 3 (>1M × 35%) : ${fmtFull(t3)}<br>
        IS total: ${fmtFull(d.impot)} · Taux effectif: <strong>${pct(d.taux_eff)}</strong></div>`;
    }).join('');
    document.getElementById('is_detail_content').innerHTML = html;
  }
}

// ── Interface avec api/_calc/runtime.js ─────────────────────────────────
var __SI_ENGINE__ = {
  fns: { calcAll: calcAll, calcVAN: calcVAN, onSecteurChange: onSecteurChange, onInvChange: onInvChange, showIsDetail: showIsDetail },
  setState: function (s) { s = s || {}; if ('prevData' in s) prevData = s.prevData; if ('finCalc' in s) finCalc = s.finCalc; if ('isDetailData' in s) isDetailData = s.isDetailData; },
  getState: function () { return { prevData: prevData, finCalc: finCalc, isDetailData: isDetailData }; }
};
