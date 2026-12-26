// api/_lib/etudeHotel.js — commande d'une étude d'équipement hôtelier (etude-equipement-hotelier.html).
// Convertit les réponses du client en scénario que l'équipe charge dans son simulateur (« Importer (JSON) »,
// versions 3.1 et 3.2). Le champ vient du navigateur : seuls des nombres bornés et des choix connus sont gardés.
const TYPE = { // valeurs de départ quand le client ne répond pas
  3: { occ: 70, par: 3, lits: 1.25, banq: 0.3, emp: 0.45, sdb: 5, m2ch: 22, salon: 22, boud: 6, comm: 8 },
  4: { occ: 72, par: 4, lits: 1.3, banq: 0.6, emp: 0.8, sdb: 7, m2ch: 28, salon: 30, boud: 8, comm: 10 },
  5: { occ: 72, par: 5, lits: 1.3, banq: 1, emp: 1.3, sdb: 11, m2ch: 38, salon: 45, boud: 12, comm: 15 },
}
const SURF = ['S_CH', 'S_COUL', 'S_HALL', 'S_BAR', 'S_RESTO', 'S_CUI', 'S_BANQ', 'S_FIT', 'S_SPA', 'S_ADM', 'S_TECH', 'S_TOT', 'S_PISC']
const CAP = ['PL_SALLE', 'PL_BAR', 'PL_BANQ', 'CAB', 'TRANSAT']
const LITS = { doubles: 1, melange: 1.3, simples: 1.7 }
const nb = (v, min, max) => (v === '' || v === null || v === undefined || typeof v === 'object' || !Number.isFinite(+v)) ? undefined : Math.min(max, Math.max(min, +v))
const nom = (v, n) => String(v == null ? '' : v).replace(/[<>"'&\r\n]+/g, ' ').trim().slice(0, n)

function scenarioHotel(h, titre) {
  if (!h || typeof h !== 'object' || Array.isArray(h)) return null
  const ch = nb(h.ch, 1, 3000)
  if (ch === undefined) return null
  const st = ['3', '4', '5'].includes(String(h.st)) ? String(h.st) : '4', t = TYPE[st]
  const surf = {}, cap = {}
  SURF.forEach(k => { const n = nb((h.surf || {})[k], 0, 500000); if (n) surf[k] = n })
  CAP.forEach(k => { const n = nb((h.cap || {})[k], 0, 20000); if (n) cap[k] = n })
  // un espace que l'hôtel n'aura pas vaut zéro, sauf si le client a donné sa surface ou sa capacité
  if (h.bar === false && !surf.S_BAR && !cap.PL_BAR) surf.S_BAR = 0
  if (h.sport === false && !surf.S_FIT) surf.S_FIT = 0
  const rows = (Array.isArray(h.suites) ? h.suites : []).slice(0, 12).map((r, i) => {
    r = r && typeof r === 'object' ? r : {}
    return { name: nom(r.name, 60) || `Suite type ${i + 1}`, n: Math.round(nb(r.n, 0, 3000) || 0), nch: Math.round(nb(r.nch, 1, 8) || 1), lits: 1, pers: nb(r.pers, 1, 20) || 2,
      m2ch: t.m2ch, sdb: t.sdb, salon: r.salon ? t.salon : 0, boud: r.boud ? t.boud : 0, comm: r.comm ? t.comm : 0 }
  }).filter(r => r.n > 0)
  const oui = (k) => h[k] !== false
  const v = { ch: String(Math.round(ch)), pers: String(nb(h.pers, 1, 4) || 2), occ: String(nb(h.occ, 30, 100) || t.occ), par: String(t.par), lits: String(LITS[h.lits] || t.lits),
    banq: h.banquet ? String(t.banq) : '0', suites: '0', budget: nb(h.budget, 0, 1e10) ? String(nb(h.budget, 0, 1e10)) : '', fx: '9.80', fxe: '10.80', hon: '3',
    mode: ['mixte', 'gamme', 'qte'].includes(h.mode) ? h.mode : 'mixte', niv: String(Math.round(nb(h.niv, 0, 60) ?? 3)), emp: String(t.emp), jst: '60', occp: '95', cext: '0', evtp: '50',
    pisc: h.piscine === true, spa: h.spa === true, kids: h.kids === true, provIn: true, impOn: true, poseOn: oui('pose'), exo: h.exo === true, pk: true, norm: true,
    asc: true, blan: h.blanchisserie === true, it: true, pso: true, sec: true, exterieur: true, stk: true, lotFFE: true, lotOSE: true, lotPRO: true, lotSO: true, lotLT: true }
  return [{ name: nom(titre, 80) || 'Commande client', date: new Date().toISOString().slice(0, 10), ver: '3.2', st, v, ov: { surf, cap, ratio: {}, price: {} }, sprog: { on: rows.length > 0, rows: rows.length ? rows : [{ name: 'Suite 2 chambres', n: 0, nch: 2, lits: 1.5, pers: 4, m2ch: t.m2ch, sdb: t.sdb, salon: t.salon, boud: t.boud, comm: t.comm }] } }]
}
module.exports = { scenarioHotel }
