/**
 * /api/demandes — suivi des demandes clients (réservé aux administrateurs)
 *   GET   /api/demandes?statut=&source=&q=&limit=&offset=   liste + compteurs par statut
 *   GET   /api/demandes?id=<uuid>                           détail complet (diagnostic, fiche, historique)
 *   GET   /api/demandes?questions=1                         300 dernières questions posées à l'assistant
 *   PATCH /api/demandes?id=<uuid>   { statut?, prix_mad?, notes_internes?, devis_envoye_le?, livre_le? }
 *
 * Accès : jeton de session Supabase (Authorization: Bearer …) ET adresse e-mail présente dans la variable
 * d'environnement ADMIN_EMAILS (liste séparée par des virgules). Sans cette variable, personne n'a accès.
 * Aucune lecture ni écriture directe de la table depuis le navigateur (RLS sans politique).
 */
const { requireAuth } = require('./_lib/requireAuth');
const { getPool } = require('./_lib/memory');
const D = require('./_lib/demandes');

function parseBody(req) {
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = null; } }
  return b && typeof b === 'object' ? b : {};
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!['GET', 'PATCH'].includes(req.method)) {
    res.setHeader('Allow', 'GET, PATCH');
    return res.status(405).json({ ok: false, error: 'Méthode non autorisée' });
  }
  const auth = await requireAuth(req, res, {});
  if (!auth) return; // 401 déjà envoyé
  if (!D.adminEmails().length) {
    return res.status(503).json({ ok: false, error: 'ADMIN_EMAILS non configurée côté serveur', code: 'ADMIN_NOT_CONFIGURED' });
  }
  if (!D.isAdmin(auth.user)) {
    return res.status(403).json({ ok: false, error: 'Accès réservé aux administrateurs', code: 'ADMIN_REQUIRED' });
  }
  // Contrôle d'accès des outils internes (lib/guard.js data-acces="equipe") : aucune donnée renvoyée.
  if (req.method === 'GET' && req.query && req.query.verif) return res.status(200).json({ ok: true });
  if (!process.env.DATABASE_URL) {
    return res.status(503).json({ ok: false, error: 'DATABASE_URL non configurée', code: 'DB_NOT_CONFIGURED' });
  }

  const q = req.query || {};
  try {
    const pool = getPool();
    // Questions posées à l'assistant (page admin/questions.html)
    if (req.method === 'GET' && q.questions) {
      const { rows } = await pool.query(
        `select created_at, niveau, email, page, question, reponse, jetons_entree, jetons_sortie
           from public.assistant_questions order by created_at desc limit 300`);
      return res.status(200).json({ ok: true, items: rows });
    }
    if (req.method === 'GET') {
      if (q.id) {
        if (!/^[0-9a-f-]{36}$/i.test(String(q.id))) return res.status(400).json({ ok: false, error: 'id invalide' });
        const row = await D.getDemande(pool, String(q.id));
        return row ? res.status(200).json({ ok: true, demande: row }) : res.status(404).json({ ok: false, error: 'Introuvable' });
      }
      const out = await D.listDemandes(pool, { statut: q.statut, source: q.source, q: q.q, limit: q.limit, offset: q.offset });
      return res.status(200).json({ ok: true, ...out, statuts: D.STATUTS });
    }
    // PATCH
    const out = await D.updateDemande(pool, String(q.id || ''), parseBody(req), auth.user.email);
    if (out.error) return res.status(out.error === 'introuvable' ? 404 : 400).json({ ok: false, error: out.error });
    return res.status(200).json({ ok: true, demande: out.demande });
  } catch (err) {
    console.error('[demandes]', err && err.message);
    if (err && err.code === '42P01') return res.status(503).json({ ok: false, error: 'La table des questions n’est pas encore créée.', code: 'TABLE_ABSENTE' });
    return res.status(500).json({ ok: false, error: 'Erreur serveur' });
  }
};
