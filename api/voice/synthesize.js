// api/voice/synthesize.js
// ─────────────────────────────────────────────────────────────────────────────
// Synthèse vocale (TTS) — porté depuis trans-txp (pages/api/voice/synthesize.ts).
// Utilise ElevenLabs. La dictée (STT) n'a PAS besoin de cette route : elle
// tourne entièrement dans le navigateur via l'API native SpeechRecognition,
// gratuite, sans backend — voir public/assistant-ia.js.
//
// ── VARIABLES D'ENVIRONNEMENT REQUISES (Vercel → Environment Variables) ────
//   ELEVENLABS_API_KEY
//   ELEVENLABS_VOICE_ID
//
// ── COÛT — À SAVOIR ─────────────────────────────────────────────────────────
// ElevenLabs facture au caractère synthétisé. Cette route est limitée à
// 2000 caractères par appel (garde-fou repris de trans-txp) et au même
// rate-limit basique que les autres fonctions (12 requêtes/minute/IP).
// AUTH (2026-10-01) : compte requis — voir api/_lib/requireAuth.js.
// ─────────────────────────────────────────────────────────────────────────────

const { requireAuth } = require('../_lib/requireAuth')

const hits = new Map()
function isRateLimited(ip) {
  const now = Date.now()
  const windowMs = 60_000
  const max = 12
  const entry = hits.get(ip) || { count: 0, reset: now + windowMs }
  if (now > entry.reset) { entry.count = 0; entry.reset = now + windowMs }
  entry.count += 1
  hits.set(ip, entry)
  return entry.count > max
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Méthode non autorisée' })
  }

  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown'
  if (isRateLimited(ip)) {
    return res.status(429).json({ error: 'Trop de requêtes, réessayez dans une minute.' })
  }

  const auth = await requireAuth(req, res, {})
  if (!auth) return

  const { text } = req.body || {}
  if (!text || typeof text !== 'string') {
    return res.status(400).json({ error: 'Texte manquant' })
  }

  if (!process.env.ELEVENLABS_API_KEY || !process.env.ELEVENLABS_VOICE_ID) {
    console.error('ELEVENLABS_API_KEY / ELEVENLABS_VOICE_ID manquantes côté serveur')
    return res.status(500).json({ error: 'Configuration serveur incomplète' })
  }

  const safeText = text.slice(0, 2000)

  try {
    const response = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${process.env.ELEVENLABS_VOICE_ID}`,
      {
        method: 'POST',
        headers: {
          'xi-api-key': process.env.ELEVENLABS_API_KEY,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          text: safeText,
          model_id: 'eleven_multilingual_v2',
          voice_settings: { stability: 0.5, similarity_boost: 0.75 },
        }),
      }
    )

    if (!response.ok) {
      const errText = await response.text()
      console.error('Erreur ElevenLabs :', errText)
      return res.status(502).json({ error: 'Échec de la synthèse vocale' })
    }

    const audioBuffer = await response.arrayBuffer()
    res.setHeader('Content-Type', 'audio/mpeg')
    res.setHeader('Cache-Control', 'no-store')
    return res.send(Buffer.from(audioBuffer))
  } catch (err) {
    console.error('Erreur /api/voice/synthesize :', err)
    return res.status(500).json({ error: 'Erreur serveur TTS' })
  }
}
