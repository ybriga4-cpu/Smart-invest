// api/_lib/memoryTriggers.js
// ─────────────────────────────────────────────────────────────────────────
// Détection explicite de demandes de mémorisation dans un message utilisateur.
// Même logique que lib/memoryTriggers.ts livré pour Import-IA : on ne
// mémorise JAMAIS automatiquement un fait déduit de la conversation — on
// capture uniquement une demande explicite ("retiens que...", "mémorise
// que...", etc.), pour rester prévisible et éviter de stocker du bruit.
// ─────────────────────────────────────────────────────────────────────────

const TRIGGER_RE = /(?:retiens|m[ée]morise|note|n['’]oublie pas)\s+(?:bien\s+)?(?:que|:)\s*(.+)/i

function extractMemoryFromMessage(message) {
  if (!message || typeof message !== 'string') return null
  const match = message.match(TRIGGER_RE)
  if (!match || !match[1]) return null
  const content = match[1].trim().replace(/\s+/g, ' ')
  if (content.length < 3) return null
  return content.slice(0, 2000)
}

function generateMemoryKey(content) {
  const slug = content
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '') // accents
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  return `${slug || 'memo'}-${Date.now()}`
}

module.exports = { extractMemoryFromMessage, generateMemoryKey }
