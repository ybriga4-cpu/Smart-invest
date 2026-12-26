// api/cours.js — GET /api/cours : cours de l'euro et du dollar en dirhams, pour le bandeau du site.
// Source : cours de virement publiés par Bank Al-Maghrib chaque jour ouvré, lus par l'API publique Frankfurter
// (https://frankfurter.dev/providers/bam/), gratuite et sans clé. Rien n'est inventé : si la source ne répond pas
// ou si ses cours datent de plus de 8 jours, la route renvoie une erreur et le bandeau n'affiche pas de cours.
// Le réseau de Vercel garde la réponse 3 heures : la source reçoit au plus quelques appels par jour.
const DEVISES = { EUR: [5, 25], USD: [5, 25] } // bornes : un cours hors de cette plage est une anomalie
const AGE_MAX = 8, JOUR = 86400000

function lire(lignes, devise, maintenant) {
  const [min, max] = DEVISES[devise]
  const ok = (Array.isArray(lignes) ? lignes : [])
    .filter(l => l && l.base === devise && l.quote === 'MAD' && /^\d{4}-\d{2}-\d{2}$/.test(l.date) && Number.isFinite(l.rate) && l.rate > min && l.rate < max)
    .sort((a, b) => (a.date < b.date ? -1 : 1))
  const d = ok[ok.length - 1], v = ok[ok.length - 2]
  if (!d || maintenant - Date.parse(d.date) > AGE_MAX * JOUR) return null
  return { devise, cours: d.rate, date: d.date, variation: v ? Math.round((d.rate / v.rate - 1) * 10000) / 100 : null }
}

async function handler(req, res) {
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return res.status(405).json({ ok: false }) }
  try {
    const maintenant = Date.now(), depuis = new Date(maintenant - 14 * JOUR).toISOString().slice(0, 10)
    const cours = await Promise.all(Object.keys(DEVISES).map(async devise => {
      const r = await fetch(`https://api.frankfurter.dev/v2/rates?base=${devise}&quotes=MAD&providers=bam&from=${depuis}`, { signal: AbortSignal.timeout(6000) })
      if (!r.ok) throw new Error(`source ${r.status}`)
      return lire(await r.json(), devise, maintenant)
    }))
    if (cours.some(c => !c)) throw new Error('cours absents ou trop anciens')
    res.setHeader('Cache-Control', 'public, max-age=600, s-maxage=10800, stale-while-revalidate=86400')
    return res.status(200).json({ ok: true, source: 'Bank Al-Maghrib', cours })
  } catch (err) {
    console.error('[cours] indisponibles :', err && err.message)
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=600')
    return res.status(503).json({ ok: false })
  }
}
module.exports = handler
module.exports.lire = lire
