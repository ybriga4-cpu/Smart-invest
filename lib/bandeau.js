/* Bandeau défilant (#tickerTrack) : accueil, Business analyse, Simulateurs de projets.
   Cours de change : /api/cours, mis à jour chaque jour ouvré. Sans réponse, aucun cours n'est affiché.
   Rappels : saisis ici, vérifiés le 26 décembre 2026. Chacun disparaît seul après la date « fin » : le vérifier, puis la repousser.
     - taux directeur : prochain Conseil de Bank Al-Maghrib le 23 mars 2027
     - impôt sur les sociétés : article 19 du CGI, taux normal inchangé par la loi de finances 2027 (Bulletin officiel n° 7568 bis)
     - impôt sur le revenu : article 247-XXXXVII du CGI, loi de finances 2027
     - primes : loi-cadre 03-22 formant charte de l'investissement */
(function () {
  'use strict';
  var RAPPELS = [
    { l: 'Taux directeur de Bank Al-Maghrib', v: '2,25 %', fin: '2027-03-23' },
    { l: 'Impôt sur les sociétés, taux normal', v: '20 % sous 100 millions MAD de bénéfice', fin: '2027-12-31' },
    { l: 'Impôt sur le revenu 2027', v: 'exonéré jusqu’à 60 000 MAD par an', fin: '2027-12-31' },
    { l: 'Charte de l’investissement', v: 'primes cumulées jusqu’à 30 % du montant primable', fin: '2027-12-31' }
  ];
  var piste = document.getElementById('tickerTrack'); if (!piste) return;
  var st = document.createElement('style');
  st.textContent = '.ticker-track{flex:none;width:max-content;padding:0 44px 0 0!important;animation:bandeau 70s linear infinite!important}.ticker-bar:hover .ticker-track,.ticker-bar:focus-within .ticker-track{animation-play-state:paused!important}@keyframes bandeau{to{transform:translateX(-25%)}}' +
    '.ticker-item{font-size:13px!important}@media(prefers-reduced-motion:reduce){.ticker-bar{overflow-x:auto!important}.ticker-track{animation:none!important;padding-left:16px!important}.ticker-item[aria-hidden]{display:none!important}}';
  document.head.appendChild(st);
  var jour = new Date().toISOString().slice(0, 10), nf = function (n, d) { return n.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }); };
  function item(l, v, suite, cache) { return '<span class="ticker-item"' + (cache ? ' aria-hidden="true"' : '') + '>' + l + ' <strong>' + v + '</strong>' + (suite || '') + '</span>'; }
  function afficher(cours) {
    var L = cours.map(function (c) {
      var x = c.variation, sens = x > 0 ? 'up' : 'down';
      return [c.devise === 'EUR' ? '1 euro' : '1 dollar', nf(c.cours, 3) + ' MAD', x ? ' <span class="' + sens + '">' + (x > 0 ? '+' : '−') + nf(Math.abs(x), 2) + ' %</span>' : ''];
    });
    if (cours.length) L.push(['Cours Bank Al-Maghrib du', new Date(cours[0].date + 'T12:00:00Z').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }), '']);
    RAPPELS.forEach(function (r) { if (jour <= r.fin) L.push([r.l, r.v, '']); });
    var h = ''; for (var i = 0; i < 4; i++) h += L.map(function (x) { return item(x[0], x[1], x[2], i > 0); }).join('');
    piste.innerHTML = h;
  }
  function valide(j) { return j && j.ok && Array.isArray(j.cours) && j.cours.length === 2 && j.cours.every(function (c) { return (c.devise === 'EUR' || c.devise === 'USD') && typeof c.cours === 'number' && /^\d{4}-\d\d-\d\d$/.test(c.date) && (c.variation === null || typeof c.variation === 'number'); }); }
  afficher([]);
  fetch('/api/cours').then(function (r) { return r.json(); }).then(function (j) { if (valide(j)) afficher(j.cours); }).catch(function () {});
})();
