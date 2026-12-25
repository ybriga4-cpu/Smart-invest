/* lib/menu.js — ouvre et ferme le menu principal sur les écrans étroits (voir menu.css). */
(function () {
  'use strict';
  var b = document.querySelector('.menu-mobile'), n = document.getElementById('menuPrincipal');
  if (!b || !n) return;
  function etat(o) { n.classList.toggle('ouvert', o); b.setAttribute('aria-expanded', String(o)); }
  b.addEventListener('click', function () { etat(!n.classList.contains('ouvert')); });
  n.addEventListener('click', function (e) { if (e.target.closest('a')) etat(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && n.classList.contains('ouvert')) { etat(false); b.focus(); } });
  document.addEventListener('click', function (e) { if (!n.contains(e.target) && !b.contains(e.target)) etat(false); });
})();
