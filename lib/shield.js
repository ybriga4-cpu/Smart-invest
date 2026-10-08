/**
 * Smart-Invest.ia — Bouclier anti-copie (injecté automatiquement par scripts/build.mjs)
 *
 * Rôle : dissuader la copie du contenu et des formules par un visiteur ordinaire.
 * Limite assumée : rien de ce qui s'exécute dans un navigateur n'est
 * inviolable. La protection RÉELLE des pages payantes est faite côté serveur
 * (api/page.js) ; ce script n'est qu'une couche de dissuasion supplémentaire.
 *
 * Les champs de saisie (input, textarea, select, contenteditable) restent
 * pleinement utilisables : copier/coller y est autorisé pour ne pas gêner
 * l'utilisation des simulateurs.
 */
(function () {
  'use strict';
  if (window.__SI_SHIELD__) return;
  window.__SI_SHIELD__ = true;

  var doc = document;

  function isEditable(el) {
    if (!el || el.nodeType !== 1) return false;
    var tag = el.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (el.isContentEditable) return true;
    return !!(el.closest && el.closest('[data-allow-copy]'));
  }

  // 1) Styles : pas de sélection hors champs, pas d'impression du contenu.
  var css =
    'html,body{-webkit-user-select:none;-moz-user-select:none;user-select:none;-webkit-touch-callout:none}' +
    'input,textarea,select,[contenteditable],[contenteditable] *,[data-allow-copy],[data-allow-copy] *{-webkit-user-select:text;-moz-user-select:text;user-select:text}' +
    'img{-webkit-user-drag:none;user-drag:none}' +
    // Impression : bloquée depuis le menu du navigateur / Ctrl+P, autorisée
    // quand elle est lancée par un bouton « Imprimer / PDF » de la page
    // (window.print() ci-dessous ajoute la classe si-print-ok le temps de
    // l'impression). Le filigrane reste visible sur le document imprimé.
    '@media print{html:not(.si-print-ok) body>*{display:none!important}html:not(.si-print-ok) body::after{content:"Impression désactivée — utilisez le bouton Imprimer / PDF du module (Smart-Invest.ia).";display:block;padding:40px;font:16px sans-serif}.si-wm{opacity:.08!important}}' +
    '.si-wm{position:fixed;inset:0;pointer-events:none;z-index:2147483646;opacity:.06;overflow:hidden;' +
    'background-repeat:repeat;background-size:360px 180px}';
  var style = doc.createElement('style');
  style.setAttribute('data-si-shield', '');
  style.textContent = css;
  (doc.head || doc.documentElement).appendChild(style);

  // 1bis) Impression autorisée uniquement via les boutons de la page.
  var nativePrint = window.print && window.print.bind(window);
  if (nativePrint) {
    window.print = function () {
      var root = doc.documentElement;
      root.classList.add('si-print-ok');
      var done = function () { root.classList.remove('si-print-ok'); window.removeEventListener('afterprint', done); };
      window.addEventListener('afterprint', done);
      try { nativePrint(); } finally { setTimeout(done, 1000); }
    };
  }

  // 2) Événements : clic droit, sélection, copie, glisser.
  function block(e) {
    if (isEditable(e.target)) return;
    e.preventDefault();
    return false;
  }
  doc.addEventListener('contextmenu', block, true);
  doc.addEventListener('selectstart', block, true);
  doc.addEventListener('dragstart', block, true);
  doc.addEventListener('copy', function (e) {
    if (isEditable(e.target)) return;
    e.preventDefault();
    if (e.clipboardData) {
      e.clipboardData.setData('text/plain', '© Smart-Invest.ia — contenu protégé. ' + location.origin);
    }
  }, true);
  doc.addEventListener('cut', block, true);

  // 3) Raccourcis : code source, enregistrer, imprimer, outils développeur.
  doc.addEventListener('keydown', function (e) {
    var k = (e.key || '').toLowerCase();
    var mod = e.ctrlKey || e.metaKey;
    var editable = isEditable(e.target);
    if (k === 'f12') { e.preventDefault(); return; }
    if (mod && e.shiftKey && (k === 'i' || k === 'j' || k === 'c' || k === 'k')) { e.preventDefault(); return; }
    if (mod && e.altKey && (k === 'i' || k === 'j' || k === 'u')) { e.preventDefault(); return; }
    if (mod && (k === 'u' || k === 's' || k === 'p')) { e.preventDefault(); return; }
    if (!editable && mod && (k === 'c' || k === 'x' || k === 'a')) { e.preventDefault(); return; }
  }, true);

  // 4) Filigrane nominatif sur les pages servies par api/page.js
  //    (le serveur remplace le contenu de <meta name="si-wm"> par l'email de
  //    l'abonné : une capture d'écran qui circule identifie sa source).
  function watermark() {
    var meta = doc.querySelector('meta[name="si-wm"]');
    if (!meta) return;
    try { sessionStorage.removeItem('si_bridge_tries'); } catch (e) {}
    var label = meta.getAttribute('content') || '';
    if (!label || label.indexOf('__SI_WM__') !== -1) return;
    var stamp = label + ' · ' + new Date().toISOString().slice(0, 10);
    var svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="180">' +
      '<text x="20" y="100" transform="rotate(-20 180 90)" font-family="sans-serif" font-size="14" fill="#000">' +
      stamp.replace(/[<>&"]/g, '') + '</text></svg>';
    var wm = doc.createElement('div');
    wm.className = 'si-wm';
    wm.setAttribute('aria-hidden', 'true');
    wm.style.backgroundImage = 'url("data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg) + '")';
    doc.body.appendChild(wm);
    // Si le filigrane est retiré via les outils développeur, on le remet.
    if (window.MutationObserver) {
      new MutationObserver(function () {
        if (!doc.body.contains(wm)) doc.body.appendChild(wm);
      }).observe(doc.body, { childList: true });
    }
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', watermark);
  else watermark();
})();
