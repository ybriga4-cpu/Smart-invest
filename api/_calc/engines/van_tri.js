// ═════════════════════════════════════════════════════════════════════════
// MOTEUR SERVEUR — van_et_tri.html  (module "van_tri", plan minimum : pro)
// Code de calcul d'origine de la page, déplacé à l'identique côté serveur.
// Exécuté par api/_calc/runtime.js — JAMAIS publié dans le navigateur.
// Pour modifier une formule ou un barème : éditer CE fichier.
// ═════════════════════════════════════════════════════════════════════════
/* ═══════════════════════════════════════════════════
   Smart-Invest — Logique JS autonome (sans Edge Functions)
   Tous les calculs sont faits côté client en local
═══════════════════════════════════════════════════ */

/* ── ÉTAT GLOBAL ── */
const state = {
  cashFlows: [
    { year: 1, amount: 0 },
    { year: 2, amount: 0 },
    { year: 3, amount: 0 },
  ],
  result: null,
  roiResult: null,
  rhEmployes: [
    { poste: 'Directeur', salaire: 15000, idmaj: false },
    { poste: 'Technicien', salaire: 5000, idmaj: true },
  ],
  esgScores: {},
  currentTool: 'financier',
  botMessages: [],
  botLoading: false,
}


/* ── FORMAT ── */
const fmtMAD = n => n === null || isNaN(n) ? '—'
  : new Intl.NumberFormat('fr-MA', { maximumFractionDigits: 0 }).format(n) + ' MAD'

const fmtPct = n => n === null || isNaN(n) ? '—' : (n * 100).toFixed(2) + '%'


/* ═══════════════════════════
   CALCULS FINANCIERS
═══════════════════════════ */
function calcNPV(invest, flows, rate) {
  return flows.reduce((npv, cf, t) => npv + cf.amount / Math.pow(1 + rate, t + 1), -invest)
}


function calcIRR(invest, flows) {
  const all = [-invest, ...flows.map(f => f.amount)]
  let rate = 0.10
  for (let i = 0; i < 100; i++) {
    const npv = all.reduce((s, cf, t) => s + cf / Math.pow(1 + rate, t), 0)
    const d = all.reduce((s, cf, t) => s - t * cf / Math.pow(1 + rate, t + 1), 0)
    if (Math.abs(d) < 1e-10) return null
    const nr = rate - npv / d
    if (Math.abs(nr - rate) < 1e-7) {
      if (nr < -0.99 || nr > 10) return null
      return Math.round(nr * 10000) / 10000
    }
    rate = nr
  }
  return null
}


function calcVigilance(npv, irr, discountRate, cashFlowsCount) {
  let score = 100
  const penalties = []
  if (irr !== null && irr < discountRate) {
    score -= 20
    penalties.push('Rendement (TRI) inférieur au seuil de rentabilité')
  }
  if (npv !== null && npv < 0) {
    score -= 20
    penalties.push('VAN négative — le projet détruit de la valeur')
  }
  if (cashFlowsCount < 3) {
    score -= 10
    penalties.push('Projection sur moins de 3 ans — insuffisant pour un dossier solide')
  }
  return { score: Math.max(0, score), penalties, showExpert: score < 50 }
}


/* ─── Calcul principal ─── */
async function calculerFinancier() {
  const invest = parseFloat(document.getElementById('f-invest').value)
  const rate = parseFloat(document.getElementById('f-rate').value) / 100
  const title = document.getElementById('f-title').value || 'Projet sans titre'
  const sector = document.getElementById('f-sector').value || '—'

  if (!invest || invest <= 0) return showError('Investissement initial requis (> 0)')
  if (!rate || rate <= 0) return showError('Taux d\'actualisation requis')

  // Afficher loading
  document.getElementById('empty-state').style.display = 'none'
  document.getElementById('results-financier').style.display = 'block'
  document.getElementById('loading-state').style.display = 'block'
  document.getElementById('results-content').style.display = 'none'

  await new Promise(r => setTimeout(r, 900)) // simulation délai réseau

  const npv = Math.round(calcNPV(invest, state.cashFlows, rate) * 100) / 100
  const irr = calcIRR(invest, state.cashFlows)
  const { score, penalties, showExpert } = calcVigilance(npv, irr, rate, state.cashFlows.length)

  state.result = { invest, rate, title, sector, npv, irr, score, penalties, showExpert }

  // Stress test
  state.stressScenarios = [0.20, 0.30, 0.50].map(reduction => {
    const stressed = state.cashFlows.map(cf => ({ ...cf, amount: cf.amount * (1 - reduction) }))
    return {
      reduction: `−${reduction * 100}%`,
      npv: Math.round(calcNPV(invest, stressed, rate) * 100) / 100,
      irr: calcIRR(invest, stressed),
    }
  })

  // Afficher résultats
  document.getElementById('loading-state').style.display = 'none'
  document.getElementById('results-content').style.display = 'block'

  // Expert banner
  const eb = document.getElementById('expert-banner')
  eb.style.display = showExpert ? 'flex' : 'none'

  // KPIs
  const npvEl = document.getElementById('r-npv')
  npvEl.textContent = fmtMAD(npv)
  npvEl.className = 'kpi-card-value ' + (npv > 0 ? 'val-positive' : 'val-negative')
  document.getElementById('r-npv-hint').textContent = npv > 0 ? 'Le projet crée de la valeur' : 'Le projet détruit de la valeur'

  const irrEl = document.getElementById('r-irr')
  irrEl.textContent = irr !== null ? fmtPct(irr) : 'Non convergent'
  irrEl.className = 'kpi-card-value ' + (irr !== null && irr >= rate ? 'val-positive' : 'val-negative')
  document.getElementById('r-irr-hint').textContent = `Seuil minimum : ${(rate * 100).toFixed(0)}%`

  const scoreEl = document.getElementById('r-score')
  scoreEl.textContent = `${score}/100`
  const sc = document.getElementById('score-card')
  sc.className = 'kpi-card score-card ' + (score >= 75 ? 'score-good' : score >= 50 ? 'score-medium' : 'score-bad')
  scoreEl.className = 'kpi-card-value ' + (score >= 75 ? 'val-positive' : score >= 50 ? 'val-amber' : 'val-negative')
  document.getElementById('r-score-hint').textContent = score >= 75 ? 'Dossier solide' : score >= 50 ? 'À surveiller' : 'Attention requise'

  // Pénalités
  const pb = document.getElementById('penalties-block')
  const pl = document.getElementById('penalties-list')
  if (penalties.length > 0) {
    pl.innerHTML = penalties.map(p =>
      `<div class="penalty-item"><span class="penalty-dot">◆</span><span>${p}</span></div>`
    ).join('')
    pb.style.display = 'block'
  } else {
    pb.style.display = 'none'
  }

  // Détail
  document.getElementById('d-title').textContent = title
  document.getElementById('d-sector').textContent = sector
  document.getElementById('d-invest').textContent = fmtMAD(invest)
  document.getElementById('d-rate').textContent = (rate * 100).toFixed(0) + '%'
  document.getElementById('d-years').textContent = state.cashFlows.length + ' ans'
  document.getElementById('d-totalcf').textContent = fmtMAD(state.cashFlows.reduce((s, cf) => s + cf.amount, 0))

  // Stress table
  const sb = document.getElementById('stress-tbody')
  sb.innerHTML = state.stressScenarios.map(s => {
    const signal = s.npv > 0 ? '✅ Résistant' : '⚠️ Fragile'
    return `<tr>
      <td><strong>${s.reduction}</strong> des flux</td>
      <td class="${s.npv > 0 ? 'cell-winner' : ''}">${fmtMAD(s.npv)}</td>
      <td>${s.irr !== null ? fmtPct(s.irr) : 'N/A'}</td>
      <td>${signal}</td>
    </tr>`
  }).join('')
}


function calculerScenarioB() {
  const investB = parseFloat(document.getElementById('sb-invest').value) || state.result?.invest
  const rateB = parseFloat(document.getElementById('sb-rate').value) / 100 || state.result?.rate

  if (!state.result) return

  const npvB = Math.round(calcNPV(investB, state.cashFlows, rateB) * 100) / 100
  const irrB = calcIRR(investB, state.cashFlows)
  const { score: scoreB } = calcVigilance(npvB, irrB, rateB, state.cashFlows.length)

  const tbody = document.getElementById('compare-tbody')
  const rows = [
    { label: 'Gain net (VAN)', a: fmtMAD(state.result.npv), b: fmtMAD(npvB), aVal: state.result.npv, bVal: npvB },
    { label: 'Rendement (TRI)', a: fmtPct(state.result.irr), b: fmtPct(irrB), aVal: state.result.irr ?? -Infinity, bVal: irrB ?? -Infinity },
    { label: 'Santé du dossier', a: state.result.score + '/100', b: scoreB + '/100', aVal: state.result.score, bVal: scoreB },
  ]
  tbody.innerHTML = rows.map(r => `<tr>
    <td>${r.label}</td>
    <td class="${r.aVal > r.bVal ? 'cell-winner' : ''}">${r.a}</td>
    <td class="${r.bVal > r.aVal ? 'cell-winner' : ''}">${r.b}</td>
  </tr>`).join('')
  document.getElementById('compare-table').style.display = 'table'
}


/* ═══════════════════════════
   SUBVENTIONS — Charte 2022
═══════════════════════════ */
function calculerSubventions() {
  const montant = parseFloat(document.getElementById('s-montant').value) || 0
  const emplois = parseInt(document.getElementById('s-emplois').value) || 0
  const secteur = document.getElementById('s-sector').value
  const zone = document.getElementById('s-zone').value

  const resultats = []

  if (montant >= 50_000_000) {
    const taux = zone === 'specifique' ? 0.30 : 0.20
    resultats.push({
      type: 'Prime d\'investissement commune',
      montant: montant * taux,
      description: `${taux * 100}% de l'investissement — Zone ${zone}`,
      base: 'Art. 17 Charte Investissement 2022'
    })
  }
  if (emplois >= 50) {
    const primeParEmploi = zone === 'specifique' ? 10000 : 6000
    resultats.push({
      type: 'Prime à la création d\'emploi',
      montant: emplois * primeParEmploi,
      description: `${primeParEmploi.toLocaleString()} MAD × ${emplois} emplois`,
      base: 'Art. 20 Charte Investissement 2022'
    })
  }
  if (zone === 'specifique') {
    const isEstime = montant * 0.08
    resultats.push({
      type: 'Exonération IS 5 ans',
      montant: isEstime * 5,
      description: 'Exonération totale IS pendant 5 ans (zones spécifiques)',
      base: 'Art. 6 CGI — Zones d\'accélération industrielle'
    })
  }
  const secteursStrat = ['Automobile', 'Aéronautique', 'Hydrogène vert', 'Pharma']
  if (secteursStrat.includes(secteur)) {
    resultats.push({
      type: 'Prime sectorielle stratégique',
      montant: montant * 0.05,
      description: `5% supplémentaire — Secteur stratégique : ${secteur}`,
      base: 'Décret d\'application Charte 2022'
    })
  }

  const total = resultats.reduce((s, r) => s + r.montant, 0)

  document.getElementById('empty-state').style.display = 'none'
  document.getElementById('results-financier').style.display = 'none'
  document.getElementById('results-esg').style.display = 'none'
  const subDiv = document.getElementById('results-subventions')
  subDiv.style.display = 'block'

  const list = document.getElementById('sub-results-list')
  if (resultats.length === 0) {
    list.innerHTML = '<div style="text-align:center;color:var(--smoke);padding:32px;font-size:13px">Aucune aide disponible — augmentez le montant (min 50M MAD) ou les emplois (min 50).</div>'
    return
  }

  list.innerHTML = resultats.map(r => `
    <div class="sub-result-item">
      <div>
        <div class="sub-result-name">${r.type}</div>
        <div class="sub-result-desc">${r.description}</div>
        <div class="sub-result-base">${r.base}</div>
      </div>
      <div class="sub-result-amount">${fmtMAD(r.montant)}</div>
    </div>
  `).join('') + `
  <div class="sub-total">
    <span>Total subventions estimées</span>
    <span>${fmtMAD(total)}</span>
  </div>
  <p style="font-size:11px;color:var(--smoke);text-align:center;margin-top:10px">
    Estimation indicative — confirmation auprès de l'AMDIE requise
  </p>
  <div class="disclaimer" style="margin-top:14px">
    <p>Avertissement</p>
    <p>Les montants indiqués sont des estimations basées sur la Charte d'Investissement 2022 (Loi-cadre 03-22). Les décisions définitives relèvent de la Commission Nationale des Investissements et de l'AMDIE.</p>
  </div>`
}


/* ═══════════════════════════
   RH — Masse Salariale
═══════════════════════════ */
const RH = { CNSS_P: 0.2109, AMO_P: 0.0411, TFP: 0.016, CNSS_S: 0.0629, AMO_S: 0.0226 }


function calcRH(e) {
  const cnss = e.salaire * RH.CNSS_P * (e.idmaj ? 0.5 : 1)
  const charges = cnss + e.salaire * RH.AMO_P + e.salaire * RH.TFP
  return { charges, total: e.salaire + charges }
}


function renderRH() {
  const tbody = document.getElementById('rh-tbody')
  tbody.innerHTML = state.rhEmployes.map((e, i) => {
    const c = calcRH(e)
    return `<tr>
      <td><input type="text" value="${e.poste}" placeholder="Intitulé du poste" oninput="state.rhEmployes[${i}].poste=this.value" /></td>
      <td><input type="number" value="${e.salaire||''}" style="text-align:right;width:90px" oninput="state.rhEmployes[${i}].salaire=parseFloat(this.value)||0;renderRH()" /></td>
      <td>${fmtMAD(c.charges)}</td>
      <td style="font-weight:600">${fmtMAD(c.total)}</td>
      <td style="text-align:center"><input type="checkbox" ${e.idmaj ? 'checked' : ''} onchange="state.rhEmployes[${i}].idmaj=this.checked;renderRH()" style="accent-color:var(--gold-light)" /></td>
    </tr>`
  }).join('')

  const mensuel = state.rhEmployes.reduce((s, e) => s + calcRH(e).total, 0)
  document.getElementById('rh-mensuel').textContent = fmtMAD(mensuel)
  document.getElementById('rh-annuel').textContent = fmtMAD(mensuel * 12)
}


/* ═══════════════════════════
   ROI
═══════════════════════════ */
function calculerROI() {
  const invest = parseFloat(document.getElementById('roi-invest').value)
  const years = parseInt(document.getElementById('roi-years').value)
  const caBase = parseFloat(document.getElementById('roi-ca').value)
  const chargesBase = parseFloat(document.getElementById('roi-charges').value)
  const tauxIS = parseFloat(document.getElementById('roi-is').value) / 100 || 0.20
  const residuel = parseFloat(document.getElementById('roi-residuel').value) || 0
  const growthCA = parseFloat(document.getElementById('roi-growth-ca').value) / 100 || 0
  const growthCharges = parseFloat(document.getElementById('roi-growth-charges').value) / 100 || 0

  if (!invest || invest <= 0) { showError('Veuillez renseigner un investissement initial.'); return }
  if (!years || years < 1) { showError('Veuillez renseigner une durée valide.'); return }
  if (!caBase || caBase <= 0) { showError('Veuillez renseigner un chiffre d\'affaires annuel.'); return }

  let caCum = 0, chargesCum = 0, isCum = 0
  let fluxCum = -invest
  let paybackYear = null
  const rows = []

  for (let y = 1; y <= years; y++) {
    const ca = caBase * Math.pow(1 + growthCA, y - 1)
    const charges = chargesBase * Math.pow(1 + growthCharges, y - 1)
    const ebitda = ca - charges
    const isAmt = ebitda > 0 ? ebitda * tauxIS : 0
    const netY = ebitda - isAmt + (y === years ? residuel : 0)
    caCum += ca
    chargesCum += charges
    isCum += isAmt
    fluxCum += netY
    if (paybackYear === null && fluxCum >= 0) paybackYear = y
    rows.push({ year: y, net: netY, cumFlux: fluxCum, roiCum: (fluxCum + invest) / invest * 100 })
  }

  const gainNet = fluxCum + invest
  const roiGlobal = (gainNet / invest) * 100
  const roiAnnuel = roiGlobal / years

  state.roiResult = { roiGlobal, roiAnnuel, gainNet, invest, caCum, chargesCum, isCum, residuel, paybackYear, rows, years }

  // Affichage
  document.getElementById('empty-state').style.display = 'none'
  document.getElementById('results-roi').style.display = 'block'

  const cls = roiGlobal >= 50 ? 'val-positive' : roiGlobal >= 0 ? 'val-amber' : 'val-negative'
  const roiGEl = document.getElementById('roi-r-global')
  roiGEl.textContent = roiGlobal.toFixed(1) + '%'
  roiGEl.className = 'kpi-card-value ' + cls

  document.getElementById('roi-r-global-hint').textContent =
    roiGlobal >= 100 ? 'Excellent — investissement plus que doublé' :
    roiGlobal >= 50 ? 'Bon rendement — mise initiale largement récupérée' :
    roiGlobal >= 0 ? 'ROI positif — rentable sur la période' :
    'ROI négatif — révision du modèle recommandée'

  document.getElementById('roi-r-annuel').textContent = roiAnnuel.toFixed(1) + '%'
  document.getElementById('roi-r-payback').textContent = paybackYear ? paybackYear + ' an' + (paybackYear > 1 ? 's' : '') : '> ' + years + ' ans'
  document.getElementById('roi-r-invest').textContent = fmtMAD(invest)
  document.getElementById('roi-r-gain').textContent = fmtMAD(gainNet)
  document.getElementById('roi-r-ca-cum').textContent = fmtMAD(caCum)
  document.getElementById('roi-r-charges-cum').textContent = fmtMAD(chargesCum)
  document.getElementById('roi-r-is-cum').textContent = fmtMAD(isCum)
  document.getElementById('roi-r-residuel').textContent = fmtMAD(residuel)

  const tbody = document.getElementById('roi-annee-tbody')
  tbody.innerHTML = rows.map(r => `
    <tr>
      <td style="text-align:left;font-family:var(--font-mono);font-size:11px">Année ${r.year}</td>
      <td style="font-weight:600;color:${r.net >= 0 ? 'var(--success)' : 'var(--danger)'}">${fmtMAD(r.net)}</td>
      <td style="color:${r.cumFlux >= -1 ? 'var(--success)' : 'var(--smoke)'}">${fmtMAD(r.cumFlux + invest)}</td>
      <td style="font-weight:700;color:${r.roiCum >= 100 ? 'var(--success)' : r.roiCum >= 0 ? 'var(--gold)' : 'var(--danger)'}">${r.roiCum.toFixed(1)}%</td>
    </tr>
  `).join('')
}


/* ═══════════════════════════
   ESG / RSE
═══════════════════════════ */
const ESG_DATA = {
  environnement: {
    label: 'Environnement', weight: 0.35,
    questions: [
      { id: 'e1', label: 'Le projet mesure et réduit son empreinte carbone', poids: 10 },
      { id: 'e2', label: 'Gestion des déchets conforme aux normes environnementales', poids: 10 },
      { id: 'e3', label: 'Utilisation d\'énergie renouvelable (solaire, éolien)', poids: 10 },
      { id: 'e4', label: 'Plan de gestion de la consommation d\'eau', poids: 5 },
    ]
  },
  social: {
    label: 'Social', weight: 0.40,
    questions: [
      { id: 's1', label: 'Nombre d\'emplois directs créés (>10 = score max)', poids: 15 },
      { id: 's2', label: 'Programme de formation professionnelle', poids: 10 },
      { id: 's3', label: 'Conditions de travail conformes au Code du Travail marocain', poids: 10 },
      { id: 's4', label: 'Politique de diversité et d\'inclusion', poids: 5 },
    ]
  },
  gouvernance: {
    label: 'Gouvernance', weight: 0.25,
    questions: [
      { id: 'g1', label: 'Transparence financière et rapports annuels publics', poids: 10 },
      { id: 'g2', label: 'Conformité fiscale et juridique complète', poids: 10 },
      { id: 'g3', label: 'Charte éthique interne formalisée', poids: 5 },
    ]
  }
}


function updateESGResults() {
  const calcAxe = (axe) => {
    const qs = ESG_DATA[axe].questions
    const total = qs.reduce((s, q) => s + q.poids, 0)
    const got = qs.reduce((s, q) => s + ((state.esgScores[q.id] ?? 0) / 4) * q.poids, 0)
    return Math.round((got / total) * 100)
  }
  const e = calcAxe('environnement')
  const s = calcAxe('social')
  const g = calcAxe('gouvernance')
  const global = Math.round(e * 0.35 + s * 0.40 + g * 0.25)

  document.getElementById('esg-global').textContent = global + '%'
  document.getElementById('esg-e').textContent = e + '%'
  document.getElementById('esg-s').textContent = s + '%'
  document.getElementById('esg-g').textContent = g + '%'

  const niveau = global >= 75 ? '🥇 Éligible Label RSE CGEM Or'
    : global >= 50 ? '🥈 Éligible Label RSE CGEM Argent'
    : global >= 25 ? '📋 En cours de qualification RSE'
    : '🌱 Démarche RSE à initier'
  document.getElementById('esg-niveau').textContent = niveau
}


function showError(msg) {
  alert('⚠️ ' + msg)
}

// ── Interface avec api/_calc/runtime.js ─────────────────────────────────
var __SI_ENGINE__ = {
  fns: { calculerFinancier: calculerFinancier, calculerScenarioB: calculerScenarioB, calculerSubventions: calculerSubventions, renderRH: renderRH, calculerROI: calculerROI, updateESGResults: updateESGResults },
  setState: function (s) { Object.keys(s || {}).forEach(function (k) { state[k] = s[k]; }); },
  getState: function () { return { cashFlows: state.cashFlows, result: state.result, roiResult: state.roiResult, rhEmployes: state.rhEmployes, esgScores: state.esgScores, stressScenarios: state.stressScenarios }; }
};
