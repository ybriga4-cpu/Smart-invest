// ═════════════════════════════════════════════════════════════════════════
// MOTEUR SERVEUR — simulateur_fiscal.html  (module "fiscal", plan minimum : gratuit)
// Code de calcul d'origine de la page, déplacé à l'identique côté serveur.
// Exécuté par api/_calc/runtime.js — JAMAIS publié dans le navigateur.
// Pour modifier une formule ou un barème : éditer CE fichier.
// ═════════════════════════════════════════════════════════════════════════
/* ── Formatage ──────────────────────────────────────────────────── */
const fmt  = n => n == null ? '—' : Number(n).toLocaleString('fr-MA',{minimumFractionDigits:0,maximumFractionDigits:0}) + ' MAD';

const fmtd = n => n == null ? '—' : Number(n).toLocaleString('fr-MA',{minimumFractionDigits:2,maximumFractionDigits:2}) + ' MAD';

const pct  = n => n == null ? '—' : Number(n).toLocaleString('fr-MA',{minimumFractionDigits:1,maximumFractionDigits:1}) + ' %';

const set  = (id,v) => { const el=document.getElementById(id); if(el) el.textContent=v; }


/* ══════════════════════════════════════════════════════════════════
   MODULE IS — CGI Art.19 (LF n°50-22/2023)
   Taux : 20% flat pour bénéfice < 100M MAD
          35% pour bénéfice ≥ 100M MAD
          37% banques/assurances
   Cotisation minimale : 0,5% × CA HT
══════════════════════════════════════════════════════════════════ */
function calcIS() {
  const regime   = document.getElementById('is_regime').value;
  const benefice = parseFloat(document.getElementById('is_benefice').value) || 0;
  const ca       = parseFloat(document.getElementById('is_ca').value) || 0;
  const deficit  = document.getElementById('is_deficit').value === 'oui';
  const annee    = parseInt(document.getElementById('is_annee').value) || 1;

  // Afficher/masquer année
  const wrapAnnee = document.getElementById('is_annee_wrap');
  wrapAnnee.style.display = ['export_exo','zai'].includes(regime) ? 'block' : 'none';

  // Hint régime
  const hints = {
    normal:    '→ CGI Art.19-I-A : taux unique 20% · applicable si bénéfice net < 100 000 000 MAD',
    mega:      '→ CGI Art.19-I-B : taux 35% · sociétés dont bénéfice ≥ 100 000 000 MAD',
    banque:    '→ CGI Art.19-II : taux 37% · établissements de crédit, banques, assurances',
    export_exo:'→ CGI Art.6-II-B : exonération 5 ans, taux 20% années 6-10',
    zai:       '→ CGI Art.6-II-B-8° : ZAI — exonération 5 ans, taux 20% années 6-10',
    cfc:       '→ CGI Art.6-I-D (CFC) : taux réduit 15%',
    agri:      '→ CGI Art.46 : taux IS agricole 17,5%',
  };
  document.getElementById('is_regime_hint').textContent = hints[regime] || '';

  // Calcul IS
  let tauxApplique = 0, isCalcule = 0, label = '', tranches = [], exonere = false;
  const beneficeImpo = deficit ? 0 : benefice;

  if(regime === 'normal') {
    label = 'Taux normal 20%';
    tauxApplique = 20;
    isCalcule = beneficeImpo * 0.20;
    tranches = [{label:'Bénéfice net',taux:20,montant:beneficeImpo,is:isCalcule}];
  } else if(regime === 'mega') {
    label = 'Taux 35% (bénéfice ≥ 100M MAD)';
    tauxApplique = 35;
    isCalcule = beneficeImpo * 0.35;
    tranches = [{label:'Bénéfice net',taux:35,montant:beneficeImpo,is:isCalcule}];
  } else if(regime === 'banque') {
    label = 'Banques / Assurances 37%';
    tauxApplique = 37;
    isCalcule = beneficeImpo * 0.37;
    tranches = [{label:'Bénéfice net',taux:37,montant:beneficeImpo,is:isCalcule}];
  } else if(regime === 'export_exo' || regime === 'zai') {
    if(annee <= 5) {
      label = `Exonération totale (année ${annee}/5)`;
      tauxApplique = 0; isCalcule = 0; exonere = true;
    } else if(annee <= 10) {
      label = `Taux réduit 20% (année ${annee}/10)`;
      tauxApplique = 20; isCalcule = beneficeImpo * 0.20;
    } else {
      label = `Taux normal 20% (après année 10)`;
      tauxApplique = 20; isCalcule = beneficeImpo * 0.20;
    }
    tranches = [{label:'Bénéfice net',taux:tauxApplique,montant:beneficeImpo,is:isCalcule}];
  } else if(regime === 'cfc') {
    label = 'CFC — Casablanca Finance City 15%';
    tauxApplique = 15; isCalcule = beneficeImpo * 0.15;
    tranches = [{label:'Bénéfice net',taux:15,montant:beneficeImpo,is:isCalcule}];
  } else if(regime === 'agri') {
    label = 'IS Agricole 17,5%';
    tauxApplique = 17.5; isCalcule = beneficeImpo * 0.175;
    tranches = [{label:'Bénéfice net',taux:17.5,montant:beneficeImpo,is:isCalcule}];
  }

  // Cotisation minimale : 0,5% × CA HT
  const cotisMin = ca * 0.005;
  // IS dû = max(IS calculé, cotisation minimale) — sauf exonération
  const isDu = exonere ? 0 : Math.max(isCalcule, cotisMin);
  const cmAppliquee = isDu === cotisMin && !exonere && cotisMin > isCalcule;
  const resultatNet = benefice - isDu;
  const tauxEff = benefice > 0 ? (isDu / benefice) * 100 : 0;

  // Affichage hero
  set('is_montant_du', exonere ? '0 MAD' : fmt(isDu));
  set('is_regime_lbl', label);

  // Rows
  document.getElementById('is_rows').innerHTML = `
    <div class="r-row"><span class="rl">Régime fiscal</span><span class="rv blue" style="font-size:11px">${label}</span></div>
    <div class="r-row"><span class="rl">Bénéfice fiscal</span><span class="rv">${fmt(beneficeImpo)}</span></div>
    <div class="r-row"><span class="rl">IS calculé (${tauxApplique}%)</span><span class="rv gold">${fmt(isCalcule)}</span></div>
    <div class="r-row"><span class="rl">Cotisation minimale (0,5% × CA)</span><span class="rv ${cmAppliquee?'er':''}">${fmt(cotisMin)}</span></div>
    <div class="r-row tot"><span class="rl">IS effectivement dû</span><span class="rv gold">${fmt(isDu)}</span></div>
    <div class="r-row"><span class="rl">Taux effectif</span><span class="rv">${pct(tauxEff)}</span></div>
    <div class="r-row"><span class="rl">Résultat net après IS</span><span class="rv ok">${fmt(resultatNet)}</span></div>
  `;

  // KPIs
  document.getElementById('is_kpis').style.display = 'grid';
  set('kpi_is_eff', pct(tauxEff));
  set('kpi_is_net', fmt(resultatNet));
  set('kpi_is_cm', fmt(cotisMin));

  // Alertes
  let alerts = '';
  if(exonere) alerts += `<div class="alert ok">✅ Exonération totale IS — Aucun impôt dû pour l'année ${annee}. Cotisation minimale suspendue pendant 36 mois (CGI Art.144-C).</div>`;
  if(cmAppliquee) alerts += `<div class="alert warn">⚠ Cotisation minimale appliquée : ${fmt(cotisMin)} > IS calculé ${fmt(isCalcule)}. L'IS calculé est en dessous du minimum légal.</div>`;
  if(deficit) alerts += `<div class="alert info">ℹ Exercice déficitaire : IS calculé = 0. La cotisation minimale de ${fmt(cotisMin)} reste due (CGI Art.144-A).</div>`;
  if(regime === 'normal' && benefice >= 100000000) alerts += `<div class="alert er">⚠ Bénéfice ≥ 100M MAD détecté — Le taux applicable est 35% (Art.19-I-B), non 20%. Vérifiez le régime.</div>`;
  document.getElementById('is_alert_wrap').innerHTML = alerts;

  // Tableau tranches
  if(tranches.length > 0) {
    document.getElementById('is_tranche_wrap').style.display = 'block';
    document.getElementById('is_tranches').innerHTML = `
      <thead><tr><th>Base imposable</th><th>Taux</th><th>IS</th></tr></thead>
      <tbody>${tranches.map(t=>`<tr><td>${fmt(t.montant)}</td><td style="font-family:var(--fm)">${t.taux}%</td><td style="font-family:var(--fm);color:var(--gold)">${fmt(t.is)}</td></tr>`).join('')}</tbody>
    `;
  }

  // Source
  set('is_src', 'Source : CGI 2026 Art.19 (LF n°50-22/2023) · Art.144 Cotisation minimale');

  // Comparateur multi-régimes
  const regimes = [
    {nom:'Taux normal 20%',         taux:20,   is:beneficeImpo*0.20},
    {nom:'Grandes sociétés 35%',    taux:35,   is:beneficeImpo*0.35},
    {nom:'Banques/Assurances 37%',  taux:37,   is:beneficeImpo*0.37},
    {nom:'Export/ZAI — Exo 5 ans',  taux:0,    is:0},
    {nom:'CFC 15%',                 taux:15,   is:beneficeImpo*0.15},
    {nom:'Agricole 17,5%',          taux:17.5, is:beneficeImpo*0.175},
  ];
  const best = regimes.reduce((a,b)=>a.is<=b.is?a:b);
  document.getElementById('is_comp_grid').innerHTML = `
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">
      ${regimes.map(r=>`
        <div class="cmp-item ${r.nom===best.nom?'best':''}">
          <div>
            <div class="cmp-name">${r.nom}</div>
            <div class="cmp-rate">Taux : ${r.taux}%</div>
          </div>
          <div style="text-align:right">
            <div class="cmp-val">${fmt(Math.max(r.is,cotisMin))}</div>
            ${r.nom===best.nom?'<span class="cmp-badge ok">✓ Optimal</span>':''}
          </div>
        </div>
      `).join('')}
    </div>
    <div class="alert info" style="margin-top:10px">ℹ Base de comparaison : bénéfice de <strong>${fmt(beneficeImpo)}</strong>. Le régime optimal pour votre situation est <strong>${best.nom}</strong> (IS : ${fmt(Math.max(best.is,cotisMin))}).</div>
  `;
}


/* ══════════════════════════════════════════════════════════════════
   MODULE IR — CGI Art.73 (LF n°60-24, barème 2025)
   Barème :
   0%    ≤ 40 000 MAD
   10%   40 001 — 60 000 MAD
   20%   60 001 — 80 000 MAD
   30%   80 001 — 100 000 MAD
   34%   100 001 — 180 000 MAD
   37%   > 180 000 MAD
══════════════════════════════════════════════════════════════════ */
const IR_TRANCHES = [
  {min:0,        max:40000,   taux:0,   lbl:'≤ 40 000 MAD'},
  {min:40001,    max:60000,   taux:10,  lbl:'40 001 — 60 000 MAD'},
  {min:60001,    max:80000,   taux:20,  lbl:'60 001 — 80 000 MAD'},
  {min:80001,    max:100000,  taux:30,  lbl:'80 001 — 100 000 MAD'},
  {min:100001,   max:180000,  taux:34,  lbl:'100 001 — 180 000 MAD'},
  {min:180001,   max:Infinity,taux:37,  lbl:'> 180 000 MAD'},
];


function calcIR_bareme(base) {
  let total = 0;
  const detail = [];
  for(const t of IR_TRANCHES) {
    if(base <= t.min - 1) break;
    const imposable = Math.min(base, t.max) - t.min + 1;
    if(imposable <= 0) continue;
    const ir = imposable * (t.taux / 100);
    detail.push({...t, imposable, ir});
    total += ir;
  }
  return {total, detail};
}


function calcIR() {
  const cat      = document.getElementById('ir_cat').value;
  const revenu   = parseFloat(document.getElementById('ir_revenu').value) || 0;
  const charges  = parseFloat(document.getElementById('ir_charges').value) || 0;
  const personnes= parseInt(document.getElementById('ir_personnes').value) || 0;

  let irDu = 0, label = '', base = 0, detail = [], tauxMarg = 0;

  if(cat === 'foncier_inf') {
    // 10% libératoire sur montant brut
    irDu = revenu * 0.10;
    label = 'Revenus fonciers < 120K MAD — 10% libératoire (CGI Art.73-II-B-5°)';
    document.getElementById('ir_montant_du').textContent = fmt(irDu);
    document.getElementById('ir_regime_lbl').textContent = label;
    document.getElementById('ir_kpis').style.display = 'grid';
    set('kpi_ir_moy', pct(10)); set('kpi_ir_marg', pct(10)); set('kpi_ir_net', fmt(revenu - irDu));
    document.getElementById('ir_rows').innerHTML = `
      <div class="r-row"><span class="rl">Revenu foncier brut</span><span class="rv">${fmt(revenu)}</span></div>
      <div class="r-row tot"><span class="rl">IR libératoire 10%</span><span class="rv gold">${fmt(irDu)}</span></div>
      <div class="r-row"><span class="rl">Revenu net</span><span class="rv ok">${fmt(revenu - irDu)}</span></div>
    `;
    document.getElementById('ir_tranches').innerHTML = '';
    set('ir_src','CGI Art.73-II-B-5° · Retenue libératoire — dispense de déclaration');
    renderIRBarem(revenu, 10);
    return;
  }

  if(cat === 'capitaux') {
    // RAS 10% dividendes libératoire
    irDu = revenu * 0.10;
    label = 'Dividendes / RCM — RAS 10% libératoire (CGI Art.73-II-B-7°)';
    document.getElementById('ir_montant_du').textContent = fmt(irDu);
    document.getElementById('ir_regime_lbl').textContent = label;
    document.getElementById('ir_kpis').style.display = 'grid';
    set('kpi_ir_moy', pct(10)); set('kpi_ir_marg', pct(10)); set('kpi_ir_net', fmt(revenu - irDu));
    document.getElementById('ir_rows').innerHTML = `
      <div class="r-row"><span class="rl">Produits d'actions / dividendes</span><span class="rv">${fmt(revenu)}</span></div>
      <div class="r-row tot"><span class="rl">RAS IR 10% (libératoire)</span><span class="rv gold">${fmt(irDu)}</span></div>
      <div class="r-row"><span class="rl">Net perçu après RAS</span><span class="rv ok">${fmt(revenu - irDu)}</span></div>
    `;
    document.getElementById('ir_tranches').innerHTML = '';
    set('ir_src','CGI Art.73-II-B-7° · RAS libératoire sur dividendes résidents');
    renderIRBarem(revenu, 10);
    return;
  }

  // Salariés / RNR / foncier sup
  const dedPerso = Math.min(personnes * 360, 2160);
  base = Math.max(0, revenu - charges - dedPerso);
  const {total, detail: tranches} = calcIR_bareme(base);
  irDu = total;

  // Cotisation minimale IR : 0,5% × revenu pour RNR/RNS professionnels (hors salariés)
  const cotMinIR = cat === 'foncier_sup' ? revenu * 0.005 : 0;
  irDu = Math.max(irDu, cotMinIR);

  const tauxMoyen = revenu > 0 ? (irDu / revenu) * 100 : 0;
  tauxMarg = tranches.length > 0 ? tranches[tranches.length-1].taux : 0;

  label = cat === 'foncier_sup'
    ? 'Revenus fonciers ≥ 120K MAD — Barème progressif'
    : 'Revenus salariaux / professionnels — Barème progressif';

  document.getElementById('ir_montant_du').textContent = fmt(irDu);
  document.getElementById('ir_regime_lbl').textContent = label;
  document.getElementById('ir_kpis').style.display = 'grid';
  set('kpi_ir_moy', pct(tauxMoyen));
  set('kpi_ir_marg', pct(tauxMarg));
  set('kpi_ir_net', fmt(revenu - irDu));

  document.getElementById('ir_rows').innerHTML = `
    <div class="r-row"><span class="rl">Revenu brut</span><span class="rv">${fmt(revenu)}</span></div>
    <div class="r-row"><span class="rl">Charges déductibles</span><span class="rv">${fmt(charges)}</span></div>
    <div class="r-row"><span class="rl">Déduction personnes à charge (${personnes} × 360)</span><span class="rv">${fmt(dedPerso)}</span></div>
    <div class="r-row"><span class="rl">Base imposable nette</span><span class="rv">${fmt(base)}</span></div>
    <div class="r-row"><span class="rl">IR calculé (barème)</span><span class="rv gold">${fmt(total)}</span></div>
    ${cotMinIR > total ? `<div class="r-row"><span class="rl">Cotisation minimale (0,5%)</span><span class="rv er">${fmt(cotMinIR)}</span></div>` : ''}
    <div class="r-row tot"><span class="rl">IR effectivement dû</span><span class="rv gold">${fmt(irDu)}</span></div>
    <div class="r-row"><span class="rl">Revenu net après IR</span><span class="rv ok">${fmt(revenu - irDu)}</span></div>
  `;

  document.getElementById('ir_tranches').innerHTML = `
    <thead><tr><th>Tranche (CGI Art.73)</th><th>Taux</th><th>Base imposable</th><th>IR / tranche</th></tr></thead>
    <tbody>${IR_TRANCHES.map(t=>{
      const found = tranches.find(d=>d.min===t.min);
      const active = found && found.ir > 0;
      return `<tr class="${active?'active-tranche':''}">
        <td>${t.lbl}</td>
        <td style="font-family:var(--fm)">${t.taux}%</td>
        <td style="font-family:var(--fm)">${found?fmt(found.imposable):'—'}</td>
        <td style="font-family:var(--fm);color:${active?'var(--gold)':'var(--sm)'}">${found?fmt(found.ir):'—'}</td>
      </tr>`;
    }).join('')}</tbody>
  `;

  set('ir_src','Source : CGI 2026 Art.73-I · LF n°60-24 pour 2025 — Barème mis à jour (seuil exo 40 000 MAD, max 37%)');
  renderIRBarem(revenu, tauxMoyen);
}


function renderIRBarem(revenu, tauxMoyen) {
  const barems = IR_TRANCHES;
  const maxRev = Math.max(revenu, 200000);
  const html = barems.map(t=>{
    const colors = ['#E8F5E9','#C5E1A5','#FFF9C4','#FFE0B2','#FFCCBC','#FFCDD2'];
    const idx = barems.indexOf(t);
    const w = Math.min(100, ((Math.min(t.max===Infinity?maxRev:t.max,maxRev))/maxRev)*100);
    return `<div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;font-size:10px">
      <div style="width:55px;font-family:var(--fm);color:var(--sm);text-align:right">${t.taux}%</div>
      <div style="flex:1;height:6px;background:var(--b3);border-radius:3px;overflow:hidden">
        <div style="width:${w}%;height:100%;background:${idx<2?'var(--ok)':idx<4?'var(--gold)':'var(--er)'};border-radius:3px"></div>
      </div>
      <div style="font-family:var(--fm);color:var(--sm);font-size:9px;width:120px">${t.lbl}</div>
    </div>`;
  }).join('');
  document.getElementById('ir_barem_visual').innerHTML = html;
}


/* ══════════════════════════════════════════════════════════════════
   MODULE TVA
══════════════════════════════════════════════════════════════════ */
function calcTVA() {
  const ht      = parseFloat(document.getElementById('tva_ht').value) || 0;
  const type    = document.getElementById('tva_type').value;
  const dedBrut = parseFloat(document.getElementById('tva_ded').value) || 0;
  const droit   = document.getElementById('tva_droit').value;
  const prorata = parseFloat(document.getElementById('tva_prorata').value) || 100;

  document.getElementById('tva_prorata_wrap').style.display = droit === 'partiel' ? 'block' : 'none';

  const tvaMap = {
    '20':20,'14-transport':14,'14-energie':14,'14-btp':14,
    '10-hotel':10,'10-banque':10,'10-eau-ind':10,'10-location':10,
    '7-eau':7,'7-medicament':7,'7-sucre':7,'7-conserves':7,
    '0-export':0,'0-invest':0,'0-zai':0,'0-etat':0,
    'exo-agri':0,'exo-edu':0,'exo-sante':0,
  };
  const exonere = type.startsWith('exo-');
  const taux = tvaMap[type] ?? 20;
  const tvaCollectee = ht * (taux / 100);
  const ttc = ht + tvaCollectee;

  let tvaDedReel = 0;
  if(!exonere && droit === 'oui') tvaDedReel = dedBrut;
  else if(!exonere && droit === 'partiel') tvaDedReel = dedBrut * (prorata / 100);

  const tvaNette = Math.max(0, tvaCollectee - tvaDedReel);
  const creditTVA = tvaCollectee - tvaDedReel < 0 ? tvaDedReel - tvaCollectee : 0;

  const isZeroWithDed = taux === 0 && !exonere;
  const remboursable  = isZeroWithDed && (type === '0-export');

  set('tva_montant', exonere ? '0 MAD' : fmt(tvaNette));
  set('tva_lbl', exonere ? 'Opération exonérée sans TVA' : `Taux ${taux}% · TVA nette à reverser`);

  document.getElementById('tva_rows').innerHTML = `
    <div class="r-row"><span class="rl">Base HT</span><span class="rv">${fmt(ht)}</span></div>
    <div class="r-row"><span class="rl">Taux TVA appliqué</span><span class="rv" style="font-size:20px;font-family:var(--ft)">${taux}%</span></div>
    <div class="r-row"><span class="rl">TVA collectée</span><span class="rv gold">${fmt(tvaCollectee)}</span></div>
    <div class="r-row"><span class="rl">TVA déductible (${droit==='partiel'?prorata+'%':droit==='oui'?'100%':'0%'})</span><span class="rv ok">${fmt(tvaDedReel)}</span></div>
    <div class="r-row tot"><span class="rl">TVA nette à reverser</span><span class="rv gold">${fmt(tvaNette)}</span></div>
    ${creditTVA > 0 ? `<div class="r-row"><span class="rl">Crédit de TVA</span><span class="rv ok">${fmt(creditTVA)}</span></div>` : ''}
    <div class="r-row"><span class="rl">Montant TTC</span><span class="rv">${fmt(ttc)}</span></div>
  `;

  let alerts = '';
  if(exonere) alerts += `<div class="alert ok">✅ Opération exonérée (CGI Art.91) — Aucune TVA collectée ni déductible. Pas de droit à remboursement.</div>`;
  if(isZeroWithDed) alerts += `<div class="alert ok">✅ Taux 0% avec droit à déduction — La TVA sur vos achats est récupérable.</div>`;
  if(remboursable) alerts += `<div class="alert ok">✅ Exportateur — Crédit TVA remboursable (CGI Art.103). Formulaire à déposer auprès de la DGI.</div>`;
  if(creditTVA > 0 && !remboursable) alerts += `<div class="alert info">ℹ Crédit de TVA de ${fmt(creditTVA)} reportable sur la déclaration suivante.</div>`;
  if(droit === 'non' && dedBrut > 0) alerts += `<div class="alert warn">⚠ Activité exonérée sans droit à déduction — La TVA sur achats (${fmt(dedBrut)}) constitue un coût définitif.</div>`;
  document.getElementById('tva_alerts').innerHTML = alerts;

  const articles = {
    '20':'Art.96 CGI','14-transport':'Art.99-2°','14-energie':'Art.99-3°',
    '10-hotel':'Art.99-4°','10-banque':'Art.99-5°','7-eau':'Art.99-6°',
    '7-medicament':'Art.99-6°','0-export':'Art.92-I-1°','0-invest':'Art.92-I-6°',
    '0-zai':'Art.92-I (ZAI)','exo-agri':'Art.91','exo-edu':'Art.91','exo-sante':'Art.91',
  };
  set('tva_src', `Base légale : CGI 2026 ${articles[type]||'Art.96'}`);
}


/* ══════════════════════════════════════════════════════════════════
   MODULE COMPARATEUR IS vs IR
══════════════════════════════════════════════════════════════════ */
function calcComp() {
  const benefice    = parseFloat(document.getElementById('cmp_benefice').value) || 0;
  const remun       = parseFloat(document.getElementById('cmp_remun').value) || 0;
  const chargesFam  = parseInt(document.getElementById('cmp_charges_fam').value) || 0;
  const distPct     = parseFloat(document.getElementById('cmp_dist_pct').value) || 0;

  // ── RÉGIME IS ─────────────────────────────────────────
  // Bénéfice imposable IS = bénéfice total - rémunération dirigeant (déductible)
  const beneficeIS = Math.max(0, benefice - remun);
  const isCalc     = beneficeIS * 0.20;
  const cotMinIS   = (benefice * 0.8) * 0.005; // approx CA = 80% du bénéfice
  const isDu       = Math.max(isCalc, cotMinIS);
  const resNetIS   = beneficeIS - isDu;
  // IR sur rémunération du dirigeant
  const dedPersIS  = Math.min(chargesFam * 360, 2160);
  const baseIRDir  = Math.max(0, remun - dedPersIS);
  const irDir      = calcIR_bareme(baseIRDir).total;
  // RAS sur dividendes distribués
  const dividendes = resNetIS * (distPct / 100);
  const rasDiv     = dividendes * 0.10;
  // Charge totale IS
  const chargeTotIS = isDu + irDir + rasDiv;
  const pctIS       = benefice > 0 ? (chargeTotIS / benefice) * 100 : 0;

  // ── RÉGIME IR ─────────────────────────────────────────
  // Toute le bénéfice est imposé à l'IR du dirigeant
  const dedPersIR = Math.min(chargesFam * 360, 2160);
  const baseIR    = Math.max(0, benefice - dedPersIR);
  const irTotal   = calcIR_bareme(baseIR).total;
  const pctIR     = benefice > 0 ? (irTotal / benefice) * 100 : 0;

  const isWinner  = chargeTotIS <= irTotal;

  document.getElementById('comp_result').innerHTML = `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:14px">
      <div class="${isWinner?'consol-block':'card'}" style="padding:16px">
        <div style="font-size:10px;font-family:var(--fm);color:${isWinner?'rgba(255,255,255,.4)':'var(--sm)'};margin-bottom:6px;text-transform:uppercase">RÉGIME IS</div>
        <div style="font-family:var(--ft);font-size:26px;font-weight:800;color:${isWinner?'var(--gl)':'var(--gold)'}">${fmt(chargeTotIS)}</div>
        <div style="font-size:11px;color:${isWinner?'rgba(255,255,255,.4)':'var(--sm)'}">Charge totale ${pct(pctIS)}</div>
        ${isWinner?'<div style="margin-top:8px;font-size:10px;color:var(--ok);font-family:var(--fm)">✓ OPTIMAL</div>':''}
      </div>
      <div class="${!isWinner?'consol-block':'card'}" style="padding:16px">
        <div style="font-size:10px;font-family:var(--fm);color:${!isWinner?'rgba(255,255,255,.4)':'var(--sm)'};margin-bottom:6px;text-transform:uppercase">RÉGIME IR</div>
        <div style="font-family:var(--ft);font-size:26px;font-weight:800;color:${!isWinner?'var(--gl)':'var(--gold)'}">${fmt(irTotal)}</div>
        <div style="font-size:11px;color:${!isWinner?'rgba(255,255,255,.4)':'var(--sm)'}">Charge totale ${pct(pctIR)}</div>
        ${!isWinner?'<div style="margin-top:8px;font-size:10px;color:var(--ok);font-family:var(--fm)">✓ OPTIMAL</div>':''}
      </div>
    </div>

    <div style="font-size:12px;color:var(--is);margin-bottom:10px">
      <strong>Économie réalisable :</strong> <span style="color:var(--ok);font-family:var(--fm);font-weight:700">${fmt(Math.abs(chargeTotIS - irTotal))}</span>
      en optant pour le régime ${isWinner ? 'IS' : 'IR'}.
    </div>

    <table class="t-table">
      <thead><tr><th>Élément</th><th>Régime IS</th><th>Régime IR</th></tr></thead>
      <tbody>
        <tr><td>IS société</td><td style="font-family:var(--fm);color:var(--gold)">${fmt(isDu)}</td><td style="font-family:var(--fm);color:var(--sm)">—</td></tr>
        <tr><td>IR dirigeant</td><td style="font-family:var(--fm)">${fmt(irDir)}</td><td style="font-family:var(--fm);color:var(--gold)">${fmt(irTotal)}</td></tr>
        <tr><td>RAS dividendes (10%)</td><td style="font-family:var(--fm)">${fmt(rasDiv)}</td><td style="font-family:var(--fm);color:var(--sm)">—</td></tr>
        <tr style="font-weight:700"><td>Charge totale</td><td style="font-family:var(--fm);color:var(--gold)">${fmt(chargeTotIS)}</td><td style="font-family:var(--fm);color:var(--gold)">${fmt(irTotal)}</td></tr>
        <tr><td>Taux effectif global</td><td style="font-family:var(--fm)">${pct(pctIS)}</td><td style="font-family:var(--fm)">${pct(pctIR)}</td></tr>
      </tbody>
    </table>

    <div class="alert info" style="margin-top:10px">
      ℹ <strong>Note :</strong> L'IS permet de piloter la fiscalité via la rémunération du dirigeant.
      L'IR est avantageux en cas de déficit reportable sur le foyer fiscal.
      Ce calcul est indicatif et ne tient pas compte des cotisations sociales (CNSS/CIMR).
    </div>
  `;
}


/* ══════════════════════════════════════════════════════════════════
   MODULE CHARGE CONSOLIDÉE DIRIGEANT
══════════════════════════════════════════════════════════════════ */
function calcConsol() {
  const benefice  = parseFloat(document.getElementById('cons_benefice').value) || 0;
  const remun     = parseFloat(document.getElementById('cons_remun').value) || 0;
  const dividendes= parseFloat(document.getElementById('cons_div').value) || 0;
  const autres    = parseFloat(document.getElementById('cons_autres').value) || 0;
  const chargesFam= parseInt(document.getElementById('cons_charges_fam').value) || 0;

  // IS
  const beneficeIS = Math.max(0, benefice - remun);
  const isDu       = Math.max(beneficeIS * 0.20, benefice * 0.005);

  // RAS dividendes
  const rasDivTot = dividendes * 0.10;

  // IR sur rémunération + autres revenus
  const dedPers   = Math.min(chargesFam * 360, 2160);
  const baseIR    = Math.max(0, remun + autres - dedPers);
  const irPerso   = calcIR_bareme(baseIR).total;

  const totalFisc = isDu + rasDivTot + irPerso;
  const pctGlobal = benefice > 0 ? (totalFisc / benefice) * 100 : 0;
  const netDirig  = remun + dividendes - irPerso - rasDivTot;

  document.getElementById('consol_result').innerHTML = `
    <div class="consol-block">
      <div class="consol-title">💼 Vision Consolidée — Exercice ${new Date().getFullYear()}</div>
      <div class="consol-row"><span class="cl">Bénéfice avant IS</span><span class="cv">${fmt(benefice)}</span></div>
      <div class="consol-row"><span class="cl">IS société payé</span><span class="cv">${fmt(isDu)}</span></div>
      <div class="consol-row"><span class="cl">Rémunération dirigeant</span><span class="cv">${fmt(remun)}</span></div>
      <div class="consol-row"><span class="cl">IR sur rémunération</span><span class="cv">${fmt(irPerso)}</span></div>
      <div class="consol-row"><span class="cl">Dividendes distribués</span><span class="cv">${fmt(dividendes)}</span></div>
      <div class="consol-row"><span class="cl">RAS dividendes (10%)</span><span class="cv">${fmt(rasDivTot)}</span></div>
      <div class="consol-row tot"><span class="cl" style="color:rgba(255,255,255,.7)">CHARGE FISCALE TOTALE</span><span class="cv">${fmt(totalFisc)}</span></div>
      <div style="margin-top:10px;padding:10px;background:rgba(184,134,42,.12);border-radius:8px">
        <div style="font-size:9px;color:rgba(255,255,255,.35);font-family:var(--fm);text-transform:uppercase;margin-bottom:5px">Taux effectif global</div>
        <div style="font-family:var(--ft);font-size:28px;font-weight:800;color:var(--gl)">${pct(pctGlobal)}</div>
        <div style="font-size:10px;color:rgba(255,255,255,.3);margin-top:2px">du bénéfice brut</div>
      </div>
      <div style="margin-top:10px;padding:10px;background:rgba(26,107,60,.12);border-radius:8px">
        <div style="font-size:9px;color:rgba(255,255,255,.35);font-family:var(--fm);text-transform:uppercase;margin-bottom:4px">Net perçu par le dirigeant</div>
        <div style="font-family:var(--ft);font-size:22px;font-weight:800;color:#6FCF97">${fmt(netDirig)}</div>
      </div>
    </div>
  `;

  const taux_moyen_ir = remun > 0 ? (irPerso / remun) * 100 : 0;
  let recomms = '';
  if(pctGlobal > 30) recomms += `<div class="alert warn">⚠ Taux effectif global élevé (${pct(pctGlobal)}). Envisagez une optimisation : arbitrage rémunération/dividendes, avantages en nature, plan épargne retraite (CGI Art.28-IV).</div>`;
  if(pctGlobal <= 20) recomms += `<div class="alert ok">✅ Charge fiscale bien optimisée (${pct(pctGlobal)}). La structure actuelle est efficiente.</div>`;
  if(dividendes > beneficeIS * 0.7) recomms += `<div class="alert info">ℹ Taux de distribution élevé (${pct((dividendes/Math.max(beneficeIS,1))*100)}). Conserver des réserves améliore la capacité d'investissement et réduit la charge fiscale immédiate.</div>`;
  recomms += `<div class="alert info">ℹ Poste IS : ${fmt(isDu)} · RAS div. : ${fmt(rasDivTot)} · IR dirigeant : ${fmt(irPerso)}. La rémunération optimal est de <strong>${fmt(Math.min(remun, 180000))}</strong> (tranche 34%).</div>`;

  document.getElementById('consol_recomm').innerHTML = recomms;
}


/* ══════════════════════════════════════════════════════════════════
   MODULE CHARTE INVESTISSEMENT 2023
══════════════════════════════════════════════════════════════════ */
function calcCharte() {
  const invest   = parseFloat(document.getElementById('ch_invest').value) || 0;
  const secteur  = document.getElementById('ch_secteur').value;
  const region   = document.getElementById('ch_region').value;
  const taille   = document.getElementById('ch_taille').value;
  const emplois  = parseInt(document.getElementById('ch_emplois').value) || 0;
  const zai      = document.getElementById('ch_zai').value === 'oui';

  // Structurant ? ≥ 20M MAD OU ≥ 50 emplois
  const structurant = invest >= 20000000 || emplois >= 50;

  // Prime de base : 10-15% selon montant
  let primeBase = 0;
  if(structurant) {
    if(invest >= 500000000) primeBase = 15;
    else if(invest >= 100000000) primeBase = 12;
    else primeBase = 10;
  }

  // Prime territoriale
  const primesTerrit = {
    casablanca:0, rabat:0, tanger:5,
    marrakech:5, fes:5, souss:10,
    oriental:10, laayoune:15, dakhla:15,
  };
  const primeTerrit = structurant ? (primesTerrit[region] || 5) : 0;

  // Prime sectorielle
  const primesSectoMap = {
    industrie:5, agro:5, tourisme:5, tech:5,
    energie:5, sante:5, logistique:0, immobilier:0, autre:0,
  };
  const primeSectorielle = structurant ? (primesSectoMap[secteur] || 0) : 0;

  // Prime PME
  const primePME = (taille === 'pme' && structurant) ? 5 : 0;

  // Cumul (plafond 30%)
  const totalPct  = Math.min(primeBase + primeTerrit + primeSectorielle + primePME, 30);
  const montantPrime = invest * (totalPct / 100);

  // IS en ZAI
  const isZAIExo = zai ? `Exonération IS 5 ans + taux réduit 20% (années 6-10)` : null;

  if(!structurant) {
    document.getElementById('charte_result').innerHTML = `
      <div class="alert warn">⚠ Projet non éligible : investissement < 20M MAD ET emplois < 50. Le seuil structurant (Charte 2023) n'est pas atteint. Les primes de base ne s'appliquent pas.</div>
      <div style="margin-top:12px;font-size:12px;color:var(--is)">
        Seuils d'éligibilité :<br>
        — Montant : ≥ 20 000 000 MAD <em>(actuel : ${fmt(invest)})</em><br>
        — Emplois : ≥ 50 directs <em>(actuel : ${emplois})</em>
      </div>
    `;
    return;
  }

  document.getElementById('charte_result').innerHTML = `
    <div class="prime-row"><span class="prime-lbl">Prime de base</span><span class="prime-val">${primeBase}%</span></div>
    <div class="prime-row"><span class="prime-lbl">Prime territoriale (${region})</span><span class="prime-val ${primeTerrit===0?'zero':''}">${primeTerrit}%</span></div>
    <div class="prime-row"><span class="prime-lbl">Prime sectorielle (${secteur})</span><span class="prime-val ${primeSectorielle===0?'zero':''}">${primeSectorielle}%</span></div>
    <div class="prime-row"><span class="prime-lbl">Prime PME</span><span class="prime-val ${primePME===0?'zero':''}">${primePME}%</span></div>
    <div style="height:1px;background:var(--bd);margin:4px 0"></div>
    <div class="prime-row" style="font-weight:700">
      <span class="prime-lbl">Cumul des primes</span>
      <span style="font-family:var(--ft);font-size:22px;font-weight:800;color:var(--gold)">${totalPct}% <span style="font-size:12px;color:var(--sm)">/ 30% max</span></span>
    </div>

    <div class="r-hero" style="margin-top:14px">
      <div class="r-label">Prime d'investissement estimée</div>
      <div class="r-amount">${fmt(montantPrime)}</div>
      <div class="r-sub">Sur investissement de ${fmt(invest)}</div>
    </div>

    ${isZAIExo ? `<div class="alert ok">✅ ZAI activée : ${isZAIExo}</div>` : ''}
    <div class="alert info">ℹ Les primes sont versées après validation par la Commission des Investissements. Un cahier des charges est signé avec l'État (engagement sur emplois et montant investi).</div>
  `;
}


/* ══════════════════════════════════════════════════════════════════
   MODULE AUTO-ENTREPRENEUR — CGI Art.42 bis
   Commerce : 0,5% CA encaissé ≤ 500 000 MAD
   Service  : 1% CA encaissé ≤ 200 000 MAD
══════════════════════════════════════════════════════════════════ */
function calcAE() {
  const type    = document.getElementById('ae_type').value;
  const ca      = parseFloat(document.getElementById('ae_ca').value) || 0;
  const charges = parseFloat(document.getElementById('ae_charges').value) || 0;

  const plafond = type === 'commerce' ? 500000 : 200000;
  const taux    = type === 'commerce' ? 0.5 : 1.0;
  const hors_plafond = ca > plafond;
  const cotis   = Math.min(ca, plafond) * (taux / 100);
  const netAE   = ca - cotis;

  // Comparaison régime RNR/RNS (barème progressif)
  const baseRNR   = Math.max(0, ca - charges);
  const irRNR     = calcIR_bareme(baseRNR).total;
  const tauxRNR   = ca > 0 ? (irRNR / ca) * 100 : 0;
  const tauxAE    = ca > 0 ? (cotis / ca) * 100 : 0;
  const aeWinner  = cotis <= irRNR;

  document.getElementById('ae_result').innerHTML = `
    <div class="r-hero">
      <div class="r-label">Cotisation auto-entrepreneur</div>
      <div class="r-amount">${fmt(cotis)}</div>
      <div class="r-sub">Taux ${taux}% sur CA encaissé ≤ ${fmt(plafond)}</div>
    </div>

    <div class="r-row"><span class="rl">CA déclaré</span><span class="rv">${fmt(ca)}</span></div>
    <div class="r-row"><span class="rl">Plafond AE (${type})</span><span class="rv ${hors_plafond?'er':''}">${fmt(plafond)}</span></div>
    <div class="r-row"><span class="rl">Cotisation libératoire ${taux}%</span><span class="rv gold">${fmt(cotis)}</span></div>
    <div class="r-row tot"><span class="rl">Net après cotisation</span><span class="rv ok">${fmt(netAE)}</span></div>

    ${hors_plafond ? `<div class="alert er">⚠ CA de ${fmt(ca)} dépasse le plafond AE (${fmt(plafond)}). Au-delà, sortie obligatoire du régime et passage au régime RNR/RNS. Cotisation calculée sur ${fmt(plafond)} uniquement.</div>` : ''}

    <div style="margin-top:16px">
      <div class="card-title">⚖ Comparaison AE vs Régime Normal (RNR)</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:8px">
        <div class="${aeWinner?'consol-block':'card'}" style="padding:14px">
          <div style="font-size:9px;font-family:var(--fm);color:${aeWinner?'rgba(255,255,255,.4)':'var(--sm)'};text-transform:uppercase;margin-bottom:4px">AE</div>
          <div style="font-family:var(--ft);font-size:22px;font-weight:800;color:${aeWinner?'var(--gl)':'var(--gold)'}">${fmt(cotis)}</div>
          <div style="font-size:10px;color:${aeWinner?'rgba(255,255,255,.35)':'var(--sm)'}">Taux ${pct(tauxAE)}</div>
          ${aeWinner?'<div style="font-size:9px;color:var(--ok);margin-top:6px;font-family:var(--fm)">✓ OPTIMAL</div>':''}
        </div>
        <div class="${!aeWinner?'consol-block':'card'}" style="padding:14px">
          <div style="font-size:9px;font-family:var(--fm);color:${!aeWinner?'rgba(255,255,255,.4)':'var(--sm)'};text-transform:uppercase;margin-bottom:4px">RNR/RNS</div>
          <div style="font-family:var(--ft);font-size:22px;font-weight:800;color:${!aeWinner?'var(--gl)':'var(--gold)'}">${fmt(irRNR)}</div>
          <div style="font-size:10px;color:${!aeWinner?'rgba(255,255,255,.35)':'var(--sm)'}">Taux ${pct(tauxRNR)}</div>
          ${!aeWinner?'<div style="font-size:9px;color:var(--ok);margin-top:6px;font-family:var(--fm)">✓ OPTIMAL</div>':''}
        </div>
      </div>
    </div>

    <div class="src">CGI Art.42 bis · LF n°60-24/2025 · Plafonds : Commerce 500K / Services 200K MAD</div>
  `;
}

// ── Interface avec api/_calc/runtime.js ─────────────────────────────────
var __SI_ENGINE__ = {
  fns: { calcIS: calcIS, calcIR: calcIR, calcTVA: calcTVA, calcComp: calcComp, calcConsol: calcConsol, calcCharte: calcCharte, calcAE: calcAE },
  setState: function (s) { s = s || {};  },
  getState: function () { return {  }; }
};
