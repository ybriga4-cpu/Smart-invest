// api/_lib/demandes.js
// Accès à la table public.demandes (suivi des demandes clients). Requêtes paramétrées.
// Les fonctions reçoivent un `pool` pg (voir getPool() dans ./memory.js) pour rester testables.
// Le préfixe "_lib" exclut ce fichier du routage automatique de Vercel.

const STATUTS = ['nouvelle', 'qualifiee', 'devis_envoye', 'acceptee', 'en_cours', 'livree', 'perdue', 'annulee'];
const SOURCES = ['prestations', 'diagnostic', 'business_analyse', 'contact'];
const PACKS = ['eligibilite', 'faisabilite', 'dossier'];
const MAX_JSON_BYTES = 1024 * 1024;

const clean = (v, n) => String(v == null ? '' : v).replace(/[\r\n]+/g, ' ').trim().slice(0, n);
const text = (v, n) => String(v == null ? '' : v).trim().slice(0, n);

// Résultat du diagnostic : liste blanche de clés, valeurs bornées (le champ vient du navigateur).
function sanitizeDiagnostic(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
  const rep = {};
  ['m1', 'm2', 'm3', 'm4', 'm5', 'm6'].forEach((k) => {
    const n = Number(d.reponses && d.reponses[k]);
    if (n >= 1 && n <= 3) rep[k] = n;
  });
  const score = Number(d.score);
  return {
    version: 1,
    score: Number.isFinite(score) ? Math.max(0, Math.min(100, Math.round(score))) : null,
    etape: clean(d.etape, 20),
    pack_recommande: PACKS.includes(d.pack_recommande) ? d.pack_recommande : (d.pack_recommande === 'pilotage' ? 'pilotage' : null),
    profil: clean(d.profil, 40),
    secteur: clean(d.secteur, 40),
    montant: clean(d.montant, 60),
    reponses: rep,
    points_faibles: Array.isArray(d.points_faibles) ? d.points_faibles.slice(0, 6).map((x) => clean(x, 60)) : [],
    at: clean(d.at, 40),
  };
}

async function nextReference(pool, now = new Date()) {
  const r = await pool.query("select nextval('public.demandes_ref_seq') as n");
  return `SI-${now.getUTCFullYear()}-${String(r.rows[0].n).padStart(5, '0')}`;
}

async function insertDemande(pool, d) {
  const source = SOURCES.includes(d.source) ? d.source : 'prestations';
  const pack = PACKS.includes(d.pack) ? d.pack : null;
  const reference = d.reference ? clean(d.reference, 40) : await nextReference(pool);
  const diagnostic = sanitizeDiagnostic(d.diagnostic);
  let fiche = null;
  if (d.fiche && typeof d.fiche === 'object' && Buffer.byteLength(JSON.stringify(d.fiche)) <= MAX_JSON_BYTES) fiche = d.fiche;
  const historique = [{ statut: 'nouvelle', at: new Date().toISOString(), par: 'système' }];
  const r = await pool.query(
    `insert into public.demandes
       (reference, source, pack, profil, secteur, montant, nom, email, telephone, societe, projet, message,
        diagnostic, fiche, historique, consentement_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
     returning id, reference`,
    [
      reference, source, pack,
      clean(d.profil, 80) || null, clean(d.secteur, 80) || null, clean(d.montant, 60) || null,
      clean(d.nom, 120), clean(d.email, 160).toLowerCase(), clean(d.telephone, 40) || null, clean(d.societe, 160) || null,
      clean(d.projet, 160) || null, text(d.message, 5000) || null,
      diagnostic ? JSON.stringify(diagnostic) : null, fiche ? JSON.stringify(fiche) : null,
      JSON.stringify(historique), d.consentement ? new Date().toISOString() : null,
    ]
  );
  return r.rows[0];
}

const LIST_COLS = `id, reference, source, statut, pack, profil, secteur, montant, nom, email, telephone, societe, projet,
  prix_mad, devis_envoye_le, livre_le, created_at, updated_at`;

async function listDemandes(pool, { statut, source, q, limit = 100, offset = 0 } = {}) {
  const where = [], params = [];
  if (statut && STATUTS.includes(statut)) { params.push(statut); where.push(`statut = $${params.length}`); }
  if (source && SOURCES.includes(source)) { params.push(source); where.push(`source = $${params.length}`); }
  if (q && String(q).trim()) {
    params.push('%' + String(q).trim().slice(0, 80).toLowerCase() + '%');
    const i = params.length;
    where.push(`(lower(nom) like $${i} or lower(email) like $${i} or lower(coalesce(societe,'')) like $${i} or lower(reference) like $${i} or lower(coalesce(projet,'')) like $${i})`);
  }
  const w = where.length ? 'where ' + where.join(' and ') : '';
  const lim = Math.max(1, Math.min(200, parseInt(limit, 10) || 100));
  const off = Math.max(0, parseInt(offset, 10) || 0);
  const items = await pool.query(`select ${LIST_COLS} from public.demandes ${w} order by created_at desc limit ${lim} offset ${off}`, params);
  const total = await pool.query(`select count(*)::int as n from public.demandes ${w}`, params);
  const counts = await pool.query('select statut, count(*)::int as n from public.demandes group by statut');
  const parStatut = {}; STATUTS.forEach((s) => { parStatut[s] = 0; });
  counts.rows.forEach((r) => { parStatut[r.statut] = r.n; });
  return { items: items.rows, total: total.rows[0].n, counts: parStatut };
}

async function getDemande(pool, id) {
  const r = await pool.query('select * from public.demandes where id = $1', [id]);
  return r.rows[0] || null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// patch : { statut?, prix_mad?, notes_internes?, devis_envoye_le?, livre_le? } ; par : e-mail de l'administrateur
async function updateDemande(pool, id, patch, par) {
  if (!UUID_RE.test(String(id))) return { error: 'id_invalide' };
  const cur = await getDemande(pool, id);
  if (!cur) return { error: 'introuvable' };
  const sets = [], params = [];
  const add = (col, val) => { params.push(val); sets.push(`${col} = $${params.length}`); };
  if (patch.statut !== undefined) {
    if (!STATUTS.includes(patch.statut)) return { error: 'statut_invalide' };
    if (patch.statut !== cur.statut) {
      add('statut', patch.statut);
      const h = Array.isArray(cur.historique) ? cur.historique.slice(-49) : [];
      h.push({ statut: patch.statut, at: new Date().toISOString(), par: clean(par, 160) });
      add('historique', JSON.stringify(h));
    }
  }
  if (patch.prix_mad !== undefined) {
    if (patch.prix_mad === null || patch.prix_mad === '') add('prix_mad', null);
    else { const n = Number(patch.prix_mad); if (!Number.isInteger(n) || n < 0 || n > 100000000) return { error: 'prix_invalide' }; add('prix_mad', n); }
  }
  if (patch.notes_internes !== undefined) add('notes_internes', text(patch.notes_internes, 5000) || null);
  for (const col of ['devis_envoye_le', 'livre_le']) {
    if (patch[col] !== undefined) {
      if (patch[col] === null || patch[col] === '') add(col, null);
      else if (DATE_RE.test(String(patch[col]))) add(col, String(patch[col]));
      else return { error: 'date_invalide' };
    }
  }
  if (!sets.length) return { demande: cur, inchange: true };
  add('updated_at', new Date().toISOString());
  params.push(id);
  const r = await pool.query(`update public.demandes set ${sets.join(', ')} where id = $${params.length} returning *`, params);
  return { demande: r.rows[0] };
}

// ADMIN_EMAILS : adresses séparées par des virgules (variable d'environnement Vercel)
function adminEmails() {
  return String(process.env.ADMIN_EMAILS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
}
function isAdmin(user) {
  const list = adminEmails();
  return !!(user && user.email && list.includes(String(user.email).toLowerCase()));
}

module.exports = { STATUTS, SOURCES, PACKS, sanitizeDiagnostic, insertDemande, listDemandes, getDemande, updateDemande, adminEmails, isAdmin, nextReference };
