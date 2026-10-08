// api/_calc/runtime.js
// ─────────────────────────────────────────────────────────────────────────────
// Exécution SERVEUR des moteurs de calcul des simulateurs.
//
// Principe : le code de calcul d'origine de chaque page (formules, barèmes,
// règles d'affichage des résultats) a été déplacé SANS MODIFICATION dans
// api/_calc/engines/<module>.js. Ce fichier n'est jamais publié : le
// navigateur ne reçoit plus que les résultats.
//
// Comme ce code lit les champs du formulaire et écrit les résultats dans la
// page via `document.getElementById(...)`, on l'exécute contre un « document
// simulé » :
//   - les lectures (value, checked, style.display) renvoient ce que le
//     navigateur a envoyé ;
//   - les écritures (textContent, innerHTML, style, classList, value…) sont
//     enregistrées dans une liste d'opérations, rejouée telle quelle par
//     lib/calc-client.js dans la vraie page.
// Résultat : affichage strictement identique à l'ancien calcul local.
//
// Sécurité : exécution dans un contexte vm isolé, avec délai maximal (une
// saisie extrême ne peut pas bloquer le serveur), sans accès à require,
// process, au réseau ni au système de fichiers.
// ─────────────────────────────────────────────────────────────────────────────

const fs = require('fs')
const path = require('path')
const vm = require('vm')

const ENGINES_DIR = path.join(__dirname, 'engines')
const TIMEOUT_MS = 1500
const MAX_OPS = 5000
const scriptCache = new Map()
const PRELUDE = new vm.Script(
  'var setTimeout = function (fn) { Promise.resolve().then(function () { fn(); }); return 0; };' +
  'var clearTimeout = function () {};'
)

function getScript(module) {
  if (!scriptCache.has(module)) {
    const file = path.join(ENGINES_DIR, `${module}.js`)
    const code = fs.readFileSync(file, 'utf8')
    scriptCache.set(module, new vm.Script(code, { filename: `engine:${module}` }))
  }
  return scriptCache.get(module)
}

// ── Sérialisation qui préserve NaN / Infinity / undefined (JSON les perd) ───
const SPECIAL = '__si_num__'
function encode(value) {
  return JSON.parse(JSON.stringify(value, (k, v) => {
    if (typeof v === 'number' && !Number.isFinite(v)) return { [SPECIAL]: String(v) }
    if (v === undefined) return { [SPECIAL]: 'undefined' }
    return v
  }))
}
function decode(value) {
  if (Array.isArray(value)) return value.map(decode)
  if (value && typeof value === 'object') {
    if (Object.keys(value).length === 1 && SPECIAL in value) {
      const s = value[SPECIAL]
      return s === 'NaN' ? NaN : s === 'Infinity' ? Infinity : s === '-Infinity' ? -Infinity : undefined
    }
    const out = {}
    for (const k of Object.keys(value)) out[k] = decode(value[k])
    return out
  }
  return value
}

// ── Document simulé ─────────────────────────────────────────────────────────
function createDocument({ fields = {}, ids = [], displays = {}, selectors = {} }, ops) {
  const known = new Set(ids)
  const elements = new Map()
  const push = (op) => {
    if (ops.length >= MAX_OPS) throw new Error('Trop d’opérations d’affichage')
    ops.push(op)
  }
  const registerIds = (html) => {
    const re = /\bid\s*=\s*["']([^"']+)["']/g
    let m
    while ((m = re.exec(String(html)))) known.add(m[1])
  }

  function makeElement(id) {
    const f = fields[id] || {}
    const props = {}
    if ('v' in f) props.value = String(f.v)
    if ('c' in f) props.checked = !!f.c
    if ('ro' in f) props.readOnly = !!f.ro
    const styleStore = {}
    if (displays[id] !== undefined) styleStore.display = displays[id]
    const style = new Proxy(styleStore, {
      get: (t, k) => (typeof k === 'string' ? (t[k] ?? '') : undefined),
      set: (t, k, v) => { t[k] = v == null ? '' : String(v); push([id, 's', k, t[k]]); return true },
    })
    const classes = new Set()
    const classList = {
      add: (...c) => { c.forEach((x) => classes.add(x)); push([id, 'ca', c]) },
      remove: (...c) => { c.forEach((x) => classes.delete(x)); push([id, 'cr', c]) },
      toggle: (c, force) => { push([id, 'ct', c, force]); return force === undefined ? !classes.has(c) : !!force },
      contains: (c) => classes.has(c),
    }
    const STRINGY = new Set(['value', 'textContent', 'innerHTML', 'innerText', 'className', 'placeholder', 'title'])
    return new Proxy(props, {
      get(t, k) {
        if (k === 'style') return style
        if (k === 'classList') return classList
        if (k === 'id') return id
        if (k === 'remove') return () => push([id, 'rm'])
        if (k === 'scrollHeight' || k === 'scrollTop') return 0
        if (k === 'focus' || k === 'blur' || k === 'scrollIntoView') return () => {}
        if (k in t) return t[k]
        if (STRINGY.has(k)) return ''
        return undefined
      },
      set(t, k, v) {
        const val = STRINGY.has(k) ? (v == null ? '' : String(v)) : v
        t[k] = val
        if (k === 'innerHTML') registerIds(val)
        push([id, 'p', k, val])
        return true
      },
    })
  }

  return {
    getElementById(id) {
      if (!known.has(id)) return null
      if (!elements.has(id)) elements.set(id, makeElement(id))
      return elements.get(id)
    },
    querySelectorAll(sel) {
      const vals = selectors[sel]
      if (!vals) return []
      return vals.map((v) => ({ value: v == null ? '' : String(v) }))
    },
    querySelector(sel) {
      const all = this.querySelectorAll(sel)
      return all[0] || null
    },
  }
}

/**
 * Exécute la série d'appels `payload.calls` ([{fn, args}]) du moteur `module`
 * et renvoie { ops, state } (opérations d'affichage + état de la page).
 */
async function runEngine(module, payload) {
  const ops = []
  const document = createDocument(payload, ops)
  const sandbox = {
    document,
    alert: (msg) => ops.push(['__alert', String(msg)]),
    console: { log() {}, warn() {}, error() {} },
    __SI_STATE_IN__: decode(payload.state || {}),
    __SI_CALLS__: decode(payload.calls),
  }
  sandbox.window = sandbox
  const context = vm.createContext(sandbox, {
    codeGeneration: { strings: false, wasm: false },
    microtaskMode: 'afterEvaluate',
  })
  // Les délais « cosmétiques » des pages (ex : simulation de chargement) sont
  // exécutés immédiatement, avec les promesses PROPRES au contexte isolé : tout
  // le calcul (y compris asynchrone) se termine pendant l'évaluation, sous la
  // limite de temps (microtaskMode: 'afterEvaluate').
  PRELUDE.runInContext(context, { timeout: TIMEOUT_MS })
  getScript(module).runInContext(context, { timeout: TIMEOUT_MS })

  // Le moteur définit __SI_ENGINE__ = { fns, setState, getState } (fin du fichier moteur).
  // Les appels sont exécutés dans l'ordre, chacun attendant la fin du précédent
  // (certaines fonctions des pages sont asynchrones).
  const runner = new vm.Script(`
    (function () {
      __SI_ENGINE__.setState(__SI_STATE_IN__);
      var p = Promise.resolve();
      __SI_CALLS__.forEach(function (c) {
        p = p.then(function () {
          var fn = Object.prototype.hasOwnProperty.call(__SI_ENGINE__.fns, c.fn) ? __SI_ENGINE__.fns[c.fn] : null;
          if (typeof fn !== 'function') throw new Error('Fonction inconnue : ' + c.fn);
          return fn.apply(null, Array.isArray(c.args) ? c.args : []);
        });
      });
      // Une erreur dans une formule (valeur extrême…) : comme dans le
      // navigateur, on garde l'affichage produit avant l'erreur.
      p.then(
        function () { __SI_OUT__ = { state: __SI_ENGINE__.getState() }; },
        function (e) { __SI_OUT__ = { state: __SI_ENGINE__.getState(), error: String((e && e.message) || e) }; }
      );
    })()
  `)
  runner.runInContext(context, { timeout: TIMEOUT_MS })
  const outcome = context.__SI_OUT__
  if (!outcome) throw new Error('Calcul non terminé')
  const state = outcome.state
  if (outcome.error) console.warn(`[calc:${module}] erreur dans le moteur :`, outcome.error)
  return { ops, state: encode(state || {}) }
}

module.exports = { runEngine, encode, decode, createDocument }
