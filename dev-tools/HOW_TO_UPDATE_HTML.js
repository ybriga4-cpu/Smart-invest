/**
 * PATCH — Remplacer les appels directs à api.anthropic.com
 * par des appels au proxy Netlify dans tous les HTML.
 *
 * Exécuter UNE SEULE FOIS dans C:\invdemo\ :
 *   node HOW_TO_UPDATE_HTML.js
 */

const fs   = require('fs')
const path = require('path')

const dir     = __dirname
const files   = fs.readdirSync(dir).filter(f => f.endsWith('.html'))
const OLD_URL = 'https://api.anthropic.com/v1/messages'
const NEW_URL = '/.netlify/functions/claude-proxy'

let patched = 0
files.forEach(file => {
  const full    = path.join(dir, file)
  const content = fs.readFileSync(full, 'utf8')
  if (content.includes(OLD_URL)) {
    const updated = content.replaceAll(OLD_URL, NEW_URL)
    fs.writeFileSync(full, updated, 'utf8')
    console.log(`✓ Patché : ${file}`)
    patched++
  }
})

console.log(`\nTerminé — ${patched} fichier(s) mis à jour.`)
console.log('Tu peux supprimer ce fichier après exécution.')
