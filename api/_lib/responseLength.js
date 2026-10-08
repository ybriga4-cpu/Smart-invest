// api/_lib/responseLength.js
// ============================================================
// Contrôle de longueur des réponses de l'assistant (mode chat) — côté serveur.
// Même règle que Import-eXPert (trans-txp/lib/responseLength.ts) :
//
//   - Cible : 200 mots.
//   - Si la 200e tombe au milieu d'une phrase, on COMPLÈTE la phrase en
//     cours, tant que la réponse ne dépasse pas le plafond `max`.
//   - Plafond configurable : 250 mots (défaut) ou 300 mots.
//   - Si la phrase en cours ferait dépasser le plafond, on s'arrête à la
//     dernière phrase complète avant la cible.
//   - Cas extrême (une seule phrase plus longue que le plafond) : coupe au
//     dernier séparateur de proposition (, ; :) avant le plafond, + « … ».
//
// Réglage sans toucher au code — variables d'environnement Vercel :
//   RESPONSE_TARGET_WORDS (défaut 200)
//   RESPONSE_MAX_WORDS    (défaut 250 — mettre 300 pour l'option large)
// Réglage par palier : LIMITS_BY_PLAN ci-dessous.
// ============================================================

function envInt(name, fallback) {
  const v = parseInt(process.env[name] || '', 10)
  return Number.isFinite(v) && v > 0 ? v : fallback
}

const DEFAULT_LIMITS = {
  target: envInt('RESPONSE_TARGET_WORDS', 200),
  max: envInt('RESPONSE_MAX_WORDS', 250),
}

// Surcharges éventuelles par palier (gratuit / pro / premium). Vide = même
// règle pour tous. Exemple : premium: { target: 200, max: 300 }
const LIMITS_BY_PLAN = {}

function limitsForPlan(plan) {
  const l = LIMITS_BY_PLAN[plan] || DEFAULT_LIMITS
  return { target: l.target, max: Math.max(l.max, l.target) }
}

// Abréviations après lesquelles un point ne termine pas une phrase
// (« art. 6 », « cf. », « réf. »…).
const ABBREVIATIONS = new Set([
  'art', 'arts', 'al', 'cf', 'ex', 'etc', 'n', 'no', 'p', 'pp', 'réf', 'ref',
  'min', 'max', 'env', 'm', 'mme', 'mm', 'dr', 'st', 'vol', 'ch', 'chap',
])

function countWords(s) {
  const t = String(s).trim()
  return t ? t.split(/\s+/).length : 0
}

/** Découpe en phrases, en conservant la ponctuation et les retours à la ligne. */
function splitSentences(text) {
  const out = []
  let start = 0
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (ch === '\n') {
      // une ligne (ex. élément de liste « - … ») est une unité à part entière ;
      // un saut de ligne seul est rattaché à l'unité précédente (sinon perdu)
      const seg = text.slice(start, i + 1)
      if (!seg.trim() && out.length > 0) out[out.length - 1] += seg
      else out.push(seg)
      start = i + 1
      continue
    }
    if (ch === '.' || ch === '!' || ch === '?' || ch === '…') {
      let j = i + 1
      while (j < text.length && /[.!?…»"')\]]/.test(text[j])) j++
      const next = text[j]
      const atBoundary = j >= text.length || next === ' ' || next === '\n' || next === '\t'
      if (!atBoundary) continue // ex. 17.5 %, 8471.30
      if (ch === '.') {
        const prevWord = (text.slice(start, i).split(/\s+/).pop() || '')
          .toLowerCase()
          .replace(/[^a-zà-ÿ]/g, '')
        if (ABBREVIATIONS.has(prevWord)) continue
      }
      out.push(text.slice(start, j))
      start = j
      i = j - 1
    }
  }
  if (start < text.length) out.push(text.slice(start))
  return out.filter((s) => s.trim().length > 0)
}

/** @returns {{ text: string, words: number, wasCut: boolean }} */
function enforceLength(raw, limits) {
  const text = String(raw).trim()
  const total = countWords(text)
  if (total <= limits.target) return { text, words: total, wasCut: false }

  let kept = ''
  let count = 0
  for (const s of splitSentences(text)) {
    const w = countWords(s)
    if (count + w <= limits.target) {
      kept += s
      count += w
      continue
    }
    // Phrase « en cours » au moment où l'on atteint la cible : on la
    // complète si elle tient sous le plafond.
    if (count < limits.target && count + w <= limits.max) {
      kept += s
      count += w
    }
    break
  }

  if (count > 0) {
    return { text: kept.replace(/\n{3,}/g, '\n\n').trim(), words: count, wasCut: true }
  }

  // Phrase-fleuve : coupe au dernier séparateur de proposition avant le plafond.
  const words = text.split(/\s+/).slice(0, limits.max)
  let cutAt = words.length
  for (let k = words.length - 1; k >= limits.target - 1 && k >= 0; k--) {
    if (/[,;:]$/.test(words[k])) {
      cutAt = k + 1
      break
    }
  }
  const head = words.slice(0, cutAt).join(' ').replace(/[,;:]$/, '')
  return { text: head + '…', words: cutAt, wasCut: true }
}

module.exports = { DEFAULT_LIMITS, limitsForPlan, splitSentences, enforceLength }
