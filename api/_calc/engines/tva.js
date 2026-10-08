// ═════════════════════════════════════════════════════════════════════════
// MOTEUR SERVEUR — simulateur_tva_avance.html  (module "tva", plan minimum : gratuit)
// Code de calcul d'origine de la page, déplacé à l'identique côté serveur.
// Exécuté par api/_calc/runtime.js — JAMAIS publié dans le navigateur.
// Pour modifier une formule ou un barème : éditer CE fichier.
// ═════════════════════════════════════════════════════════════════════════
// ── ÉTAT ─────────────────────────────────────────────────
let tauxTVA = 20;


function fmt(n) {
  return n.toLocaleString('fr-MA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' MAD';
}

function fmtPct(n) { return n.toFixed(0) + '%'; }


// ── CALCUL TVA PRINCIPAL ──────────────────────────────────────
function calcTVA() {
  const ca_ht      = parseFloat(document.getElementById('ca_ht').value) || 0;
  const achats_ht  = parseFloat(document.getElementById('achats_ht').value) || 0;
  const taux_achat = parseFloat(document.getElementById('taux_achat').value) || 20;
  const prorata    = parseFloat(document.getElementById('prorata').value) / 100 || 1;
  const credit_ant = parseFloat(document.getElementById('credit_ant').value) || 0;
  const autoLiq    = document.getElementById('chk_autoliq').checked;

  // Pour exonéré sans droit (tauxTVA = -1) : collecte = 0
  const taux_eff = tauxTVA < 0 ? 0 : tauxTVA;

  const tva_coll   = ca_ht * (taux_eff / 100);
  const ca_ttc     = ca_ht + tva_coll;
  const tva_achats = achats_ht * (taux_achat / 100);
  const tva_ded    = tva_achats * prorata + (autoLiq ? tva_achats * (1 - prorata) : 0);
  const solde      = tva_coll - tva_ded - credit_ant;

  document.getElementById('r_taux_label').textContent = taux_eff + '%';
  document.getElementById('r_ca_ht').textContent      = fmt(ca_ht);
  document.getElementById('r_tva_coll').textContent   = fmt(tva_coll);
  document.getElementById('r_ca_ttc').textContent     = fmt(ca_ttc);
  document.getElementById('r_tva_ach').textContent    = fmt(tva_achats);
  document.getElementById('r_prorata_val').textContent= fmtPct(prorata * 100);
  document.getElementById('r_tva_ded').textContent    = fmt(tva_ded);
  document.getElementById('r_credit_ant').textContent = credit_ant > 0 ? fmt(credit_ant) : '—';

  const netEl  = document.getElementById('r_net');
  const subEl  = document.getElementById('r_net_sub');
  const finEl  = document.getElementById('r_final');
  const absNet = Math.abs(solde);

  if (solde > 0) {
    netEl.textContent = fmt(solde);
    netEl.style.color = '#F0C460';
    subEl.textContent = 'TVA à reverser à la DGI';
    finEl.className = 'rr-val debit';
    finEl.textContent = fmt(solde) + ' ← à payer';
  } else if (solde < 0) {
    netEl.textContent = fmt(absNet);
    netEl.style.color = '#4ADE80';
    subEl.textContent = 'Crédit de TVA — remboursable si exportateur (Art. 103)';
    finEl.className = 'rr-val credit';
    finEl.textContent = fmt(absNet) + ' ← crédit';
  } else {
    netEl.textContent = '0,00 MAD';
    netEl.style.color = 'rgba(255,255,255,.6)';
    subEl.textContent = 'TVA équilibrée';
    finEl.textContent = '0,00 MAD';
    finEl.className = 'rr-val';
  }

  // Alertes contextuelles
  const alertBox = document.getElementById('alertBox');
  let alerts = [];
  const periode = document.getElementById('periode').value;
  const caAnnuel = periode === 'mensuel' ? ca_ht * 12 : periode === 'trimestriel' ? ca_ht * 4 : ca_ht;

  if (caAnnuel >= 1000000 && periode !== 'mensuel') {
    alerts.push({ type: 'warn', msg: '⚠ CA taxable ≥ 1 000 000 MAD/an : déclaration mensuelle obligatoire (Art. 108-I CGI).' });
  }
  if (solde < 0 && absNet >= 5000) {
    alerts.push({ type: 'ok', msg: '✓ Crédit TVA ≥ 5 000 MAD : demande de remboursement possible à la DGI (Art. 103 CGI). Délai de traitement : 3 mois (exportateurs), 30 jours (investissements — Art. 103 bis).' });
  }
  if (prorata < 1 && prorata > 0) {
    alerts.push({ type: 'info', msg: `ℹ️ Prorata de ${fmtPct(prorata*100)} appliqué (Art. 104 CGI). Prorata arrondi au % supérieur. À recalculer en fin d'exercice pour le prorata définitif.` });
  }
  if (tauxTVA === -1) {
    alerts.push({ type: 'info', msg: 'ℹ️ Activité exonérée sans droit à déduction (Art. 91) : aucune TVA collectée ni déductible sur les achats liés. Si activité mixte, appliquer le prorata de l\'onglet dédié.' });
  }
  if (tauxTVA === 0) {
    alerts.push({ type: 'ok', msg: '✓ Export/suspension (Art. 92-94) : TVA collectée nulle. Vous conservez le droit à déduction et au remboursement du crédit TVA (Art. 103 CGI).' });
  }
  if (autoLiq) {
    alerts.push({ type: 'info', msg: 'ℹ️ Auto-liquidation activée (Art. 115 bis CGI) : applicable aux achats auprès de prestataires étrangers non résidents n\'ayant pas d\'établissement au Maroc. Déclaration spéciale mensuelle requise.' });
  }

  if (alerts.length > 0) {
    alertBox.style.display = 'block';
    alertBox.innerHTML = alerts.map(a => `<div class="alert alert-${a.type}" style="margin-bottom:8px">${a.msg}</div>`).join('');
  } else {
    alertBox.style.display = 'none';
  }

  // Échéances
  const now = new Date();
  const mois = ['Jan','Fév','Mar','Avr','Mai','Jun','Jul','Aoû','Sep','Oct','Nov','Déc'];
  const m = now.getMonth();
  const y = now.getFullYear();
  const next1 = `20 ${mois[(m+1)%12]} ${(m+1) >= 12 ? y+1 : y}`;
  const next2 = `20 ${mois[(m+2)%12]} ${(m+2) >= 12 ? y+1 : y}`;
  document.getElementById('echeances').innerHTML = `
    <div class="ech-row"><span class="ech-dot"></span>Prochaine déclaration : <strong>${next1}</strong></div>
    <div class="ech-row"><span class="ech-dot" style="background:var(--sm)"></span>Suivante : <strong>${next2}</strong></div>
    <div class="ech-row" style="color:var(--sm);font-size:11.5px;font-family:var(--fm)">Régime ${periode} · Dépôt en ligne sur Simpl-TVA (DGI)</div>`;

  // Sync champ TTC
  if (taux_eff > 0) document.getElementById('ca_ttc').placeholder = fmt(ca_ttc);
}


function calcFromTTC() {
  const ttc = parseFloat(document.getElementById('ca_ttc').value) || 0;
  const taux_eff = tauxTVA < 0 ? 0 : tauxTVA;
  if (ttc > 0 && taux_eff > 0) {
    const ht = ttc / (1 + taux_eff / 100);
    document.getElementById('ca_ht').value = Math.round(ht);
    calcTVA();
  }
}


// ── PRORATA ──────────────────────────────────────────────
function calcProrata() {
  const taxable   = parseFloat(document.getElementById('ca_taxable').value) || 0;
  const exo_avec  = parseFloat(document.getElementById('ca_exo').value) || 0;
  const exo_sans  = parseFloat(document.getElementById('ca_exo_sans').value) || 0;
  const hors      = parseFloat(document.getElementById('ca_hors').value) || 0;
  const tva_immo  = parseFloat(document.getElementById('tva_immo').value) || 0;

  // Art. 104 CGI : numérateur = taxable + exo avec droit / dénominateur = tout le CA
  const num   = taxable + exo_avec;
  const total = taxable + exo_avec + exo_sans + hors;
  const rawPct = total > 0 ? (num / total) * 100 : 0;
  const prorata = Math.ceil(rawPct); // arrondi au % supérieur (Art. 104)

  document.getElementById('p_total').textContent   = fmt(total);
  document.getElementById('p_num').textContent     = fmt(num);
  document.getElementById('p_den').textContent     = fmt(total);
  document.getElementById('p_prorata').textContent = prorata + '%';
  document.getElementById('p_final').textContent   = prorata + '%';

  const tva100k_ded = Math.round(100000 * prorata / 100);
  const tva100k_nd  = 100000 - tva100k_ded;

  document.getElementById('p_impact').innerHTML = `
    <div style="padding:7px 0;border-bottom:1px solid var(--bd)">🔹 Sur 100 000 MAD de TVA sur achats : <strong style="color:var(--ok)">${tva100k_ded.toLocaleString('fr-MA')} MAD déductibles</strong></div>
    <div style="padding:7px 0;border-bottom:1px solid var(--bd)">🔹 TVA non déductible : <strong style="color:var(--er)">${tva100k_nd.toLocaleString('fr-MA')} MAD</strong> (charge définitive)</div>
    ${tva_immo > 0 ? `<div style="padding:7px 0;border-bottom:1px solid var(--bd)">🔹 TVA immobilisations : <strong>${fmt(tva_immo)}</strong> — déductible à 100% hors prorata (Art. 102 CGI)</div>` : ''}
    <div style="padding:7px 0;font-size:11px;color:var(--sm);font-family:var(--fm)">Art. 104 CGI : prorata arrondi au % supérieur. Régularisation possible si variation &gt; 5 centièmes (Art. 104-II).</div>`;
}

// ── Interface avec api/_calc/runtime.js ─────────────────────────────────
var __SI_ENGINE__ = {
  fns: { calcTVA: calcTVA, calcFromTTC: calcFromTTC, calcProrata: calcProrata },
  setState: function (s) { s = s || {}; if ('tauxTVA' in s) tauxTVA = s.tauxTVA; },
  getState: function () { return { tauxTVA: tauxTVA }; }
};
