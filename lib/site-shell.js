/* lib/site-shell.js — éléments communs du site : menu, pied de page, bouton WhatsApp.
 *
 * Pages publiques :  <header id="siteHead"></header> … <footer id="siteFoot"></footer>
 *                    <script src="lib/site-shell.js"></script>
 * Pages d'outils  :  <script src="lib/site-shell.js" data-mode="outil"></script>
 *                    (ajoute le menu principal, le bouton WhatsApp et une invitation en bas de page)
 *                    data-mode="simple" : menu et WhatsApp ; data-mode="interne" : menu seul
 *
 * Pour changer le numéro, l'e-mail ou le menu : modifier SITE ci-dessous.
 */
(function () {
  'use strict';
  var SITE = {
    whatsapp: '212763712200',
    telAffiche: '07 63 71 22 00',
    email: 'rigorislex@gmail.com',
    menu: [
      ['landing.html#diagnostic', 'Diagnostic'],
      ['landing.html#features', 'Assistant de recherche'],
      ['business_analyse_projet.html', 'Business analyse'],
      ['dossier.html', 'Simulateurs de projets'],
      ['prestations.html', 'Prestations'],
      ['primes-tpme.html', 'Primes du projet'],
      ['outils.html', 'Outils par profil']
    ]
  };
  window.SISite = SITE;
  var mode = document.currentScript && document.currentScript.getAttribute('data-mode');
  var ici = location.pathname.split('/').pop() || 'landing.html';
  if (ici.indexOf('.') < 0) ici += '.html';
  var wa = 'https://wa.me/' + SITE.whatsapp + '?text=' + encodeURIComponent('Bonjour, je souhaite parler de mon projet d’investissement.');
  SITE.lienWhatsapp = wa;
  var marque = '<a class="brand" href="landing.html"><b>Smart-<i>Invest</i>·agency</b><span>Dossiers d’investissement au Maroc</span></a>';

  function entete(el) {
    el.className = 'site-head';
    el.innerHTML = '<div class="wrap">' + marque +
      '<button class="menu-btn" type="button" aria-expanded="false" aria-controls="siteNav">Menu</button>' +
      '<nav class="site-nav" id="siteNav" aria-label="Menu principal">' +
      SITE.menu.map(function (m) { return '<a href="' + m[0] + '"' + (m[0] === ici ? ' aria-current="page"' : '') + '>' + m[1] + '</a>'; }).join('') +
      '<a class="btn" href="eligibilite.html">Tester mon éligibilité</a></nav></div>';
    var b = el.querySelector('.menu-btn'), n = el.querySelector('.site-nav');
    b.addEventListener('click', function () { b.setAttribute('aria-expanded', String(n.classList.toggle('open'))); });
  }

  function pied(el) {
    el.className = 'site-foot';
    el.innerHTML = '<div class="wrap"><div class="cols"><div>' + marque +
      '<p style="margin-top:16px;max-width:34ch">Nous préparons les dossiers d’investissement, du premier avis au suivi des engagements.</p></div>' +
      '<div><h2>Prestations</h2><ul><li><a href="carte-des-services.html">Carte des services</a></li><li><a href="eligibilite.html">Test d’éligibilité</a></li><li><a href="prestations.html#decider">Pack Décider</a></li><li><a href="prestations.html#deposer">Pack Déposer</a></li><li><a href="prestations.html#tenir">Pack Tenir</a></li><li><a href="etude-equipement-hotelier.html">Étude d’équipement hôtelier</a></li><li><a href="etude-unite-industrielle.html">Étude d’unité industrielle</a></li></ul></div>' +
      '<div><h2>Ressources</h2><ul><li><a href="primes-tpme.html">Primes du projet</a></li><li><a href="outils.html">Outils par profil</a></li><li><a href="outils.html#expertise">Expertise</a></li><li><a href="parcours_communaute.html">Communauté</a></li></ul></div>' +
      '<div><h2>Contact</h2><ul><li><a href="' + wa + '" target="_blank" rel="noopener">WhatsApp : ' + SITE.telAffiche + '</a></li><li><a href="mailto:' + SITE.email + '">' + SITE.email + '</a></li><li><a href="contact.html">Formulaire de contact</a></li><li><a href="login.html">Connexion</a></li></ul></div></div>' +
      '<p class="legal">© ' + new Date().getFullYear() + ' Smart-Invest·agency. Informations indicatives, qui ne remplacent pas un avis juridique ou fiscal. <a href="conditions-generales.html" style="text-decoration:underline">Conditions générales et confidentialité</a></p></div>';
  }

  // Chaque outil mène au pack qui répond à la suite logique (« Décider » par défaut).
  var PACKS = {
    decider: ['Décider', 'Pour savoir si votre projet tient et quelles primes viser, faites-le étudier.'],
    deposer: ['Déposer', 'Pour obtenir le financement, faites préparer votre dossier pour le CRI et la banque.'],
    tenir: ['Tenir', 'Pour garder vos primes, faites suivre vos engagements chaque mois.']
  };
  var PACK_OUTIL = { systeme_bancaire: 'deposer', guide_de_creation: 'deposer', reglementation_urbanisme: 'deposer', acceptabilite_environnementale: 'deposer', 'alertes-fiscales': 'tenir' };

  function styleOutil() {
    var s = document.createElement('style');
    s.textContent = '.si-wa{position:fixed;right:18px;bottom:18px;z-index:9000;display:inline-flex;align-items:center;gap:9px;min-height:52px;padding:0 20px 0 16px;border-radius:26px;background:#0B7A4B;color:#fff!important;font:600 16px/1 Geist,system-ui,sans-serif;text-decoration:none!important;box-shadow:0 10px 26px -10px rgba(0,0,0,.55)}' +
      '.si-wa:hover{background:#086039}.si-wa:focus-visible{outline:3px solid #fff;outline-offset:2px}.si-wa svg{width:24px;height:24px;flex:none}@media(max-width:560px){.si-wa{padding:0;width:54px;height:54px;justify-content:center}.si-wa span{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}}@media print{.si-wa,.si-suite{display:none!important}}' +
      '.si-suite{background:#0B1020;color:#fff;padding:36px 24px 96px;font:400 17px/1.55 Geist,system-ui,sans-serif;position:relative;z-index:2}.si-suite div{max-width:1080px;margin:0 auto;display:flex;flex-wrap:wrap;gap:16px 28px;align-items:center}.si-suite p{margin:0;flex:1 1 340px;color:#fff}.si-suite a{color:#fff!important;font-weight:600;text-decoration:underline;padding:12px 0}.si-suite a.p{background:#2455F4;padding:14px 22px;border-radius:10px;text-decoration:none}';
    document.head.appendChild(s);
  }

  function boutonWhatsapp() {
    var a = document.createElement('a');
    a.className = 'si-wa'; a.href = wa; a.target = '_blank'; a.rel = 'noopener';
    a.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.5 8.5 0 0 1-12.6 7.4L3 20.5l1.7-5.2A8.5 8.5 0 1 1 21 11.5z"/><path d="M8.5 11.5h7M8.5 8.5h4"/></svg><span>WhatsApp</span>';
    a.setAttribute('aria-label', 'Écrire sur WhatsApp au ' + SITE.telAffiche);
    document.body.appendChild(a);
  }

  // Pages d'outils : le menu principal reste en haut, isolé des styles de la page (shadow DOM).
  var HAUT = 64;
  function menuOutil() {
    var hote = document.createElement('div');
    hote.id = 'si-menu';
    hote.style.cssText = 'position:sticky;top:0;z-index:900;display:block;flex:none;width:100%;margin:0;padding:0;grid-column:1/-1';
    var actif = mode === 'simple' ? ici : 'outils.html';
    var r = hote.attachShadow({ mode: 'open' });
    r.innerHTML = '<style>:host{font:400 16px/1.4 Geist,Inter,system-ui,sans-serif;color:#0B1020;text-align:left}*{box-sizing:border-box}' +
      '.b{height:' + HAUT + 'px;display:flex;align-items:center;gap:24px;padding:0 24px;background:#fff;border-bottom:1px solid #E2E6EE}' +
      '.m{font-weight:700;font-size:17px;letter-spacing:-.02em;color:#0B1020;text-decoration:none;white-space:nowrap}.m i{font-style:normal;color:#2455F4}' +
      'nav{display:flex;align-items:center;gap:4px;margin-left:auto}nav a{color:#4C566B;text-decoration:none;font-weight:500;font-size:15px;padding:10px 12px;border-radius:8px;white-space:nowrap}' +
      'nav a:hover,nav a[aria-current]{color:#0B1020;background:#F1F3F8}nav a.t{background:#2455F4;color:#fff;font-weight:600;margin-left:8px;padding:10px 16px}nav a.t:hover{background:#1E3FBF;color:#fff}' +
      'button{display:none;margin-left:auto;min-height:44px;padding:8px 14px;border:1px solid #CBD2DF;border-radius:8px;background:#fff;color:#0B1020;font:600 15px Geist,Inter,system-ui,sans-serif;cursor:pointer}' +
      'a:focus-visible,button:focus-visible{outline:3px solid #2455F4;outline-offset:2px}' +
      '@media(max-width:1460px){button{display:block}nav{display:none;position:absolute;left:0;right:0;top:100%;flex-direction:column;align-items:stretch;gap:0;background:#fff;border-bottom:1px solid #E2E6EE;padding:8px 20px 20px;box-shadow:0 18px 30px -20px rgba(16,24,40,.4);max-height:calc(100vh - ' + HAUT + 'px);overflow:auto}nav.o{display:flex}nav a{padding:14px 8px;border-bottom:1px solid #E2E6EE;border-radius:0}nav a.t{margin:16px 0 0;border:0;border-radius:8px;text-align:center}}' +
      '@media print{.b{display:none}}</style>' +
      '<div class="b"><a class="m" href="landing.html">Smart-<i>Invest</i>·agency</a><button type="button" aria-expanded="false" aria-controls="n">Menu</button><nav id="n" aria-label="Menu principal">' +
      SITE.menu.map(function (m) { return '<a href="' + m[0] + '"' + (m[0] === actif ? ' aria-current="page"' : '') + '>' + m[1] + '</a>'; }).join('') +
      '<a class="t" href="eligibilite.html">Tester mon éligibilité</a></nav></div>';
    var b = r.querySelector('button'), n = r.querySelector('nav');
    b.addEventListener('click', function () { b.setAttribute('aria-expanded', String(n.classList.toggle('o'))); });

    // L'en-tête de l'outil défile avec la page ; ses autres blocs collants se placent sous le menu.
    var colles = Array.prototype.filter.call(document.querySelectorAll('body *'), function (e) {
      var c = getComputedStyle(e);
      if ((c.position !== 'sticky' && c.position !== 'fixed') || e.closest('[class*="modal"],[role="dialog"],table')) return false;
      // blocs fixes : seulement les en-têtes et colonnes calés en haut, pas les voiles plein écran
      return c.position === 'sticky' || (c.display !== 'none' && c.top === '0px' && (e.offsetHeight < 160 || e.offsetWidth < innerWidth / 2));
    });
    var tete = colles.filter(function (e) { return parseFloat(getComputedStyle(e).top) === 0 && e.offsetHeight < 260 && e.offsetWidth > innerWidth / 2; })[0];
    var h = tete ? tete.offsetHeight : 0;
    colles.forEach(function (e) {
      if (e === tete) { e.style.position = 'relative'; return; }
      var t = parseFloat(getComputedStyle(e).top);
      if (isNaN(t) || (!tete && t >= HAUT)) return; // sans en-tête propre, la page prévoit déjà la place du menu
      e.style.top = (Math.max(0, t - h) + HAUT) + 'px';
      if (/auto|scroll/.test(getComputedStyle(e).overflowY)) e.style.maxHeight = 'calc(100vh - ' + (Math.max(0, t - h) + HAUT) + 'px)';
    });
    // Le nom du site est déjà dans le menu : on ne le répète pas dans l'en-tête de l'outil.
    if (tete) Array.prototype.forEach.call(tete.querySelectorAll('a,div,span,h1,strong,p'), function (e) {
      if (e.textContent.replace(/\s/g, '') === 'Smart-Invest·agency') e.style.display = 'none';
    });
    document.documentElement.style.scrollPaddingTop = (HAUT + 16) + 'px';
    var corps = getComputedStyle(document.body);
    if (corps.display === 'flex' && corps.flexDirection.indexOf('row') === 0) { // page en colonnes : menu fixe au-dessus
      hote.style.position = 'fixed'; hote.style.left = '0'; hote.style.right = '0';
      document.body.style.paddingTop = HAUT + 'px';
    }
    document.body.insertBefore(hote, document.body.firstChild);
  }

  function init() {
    var h = document.getElementById('siteHead'), f = document.getElementById('siteFoot');
    if (h) entete(h);
    if (f) pied(f);
    if (mode && !h) menuOutil();
    styleOutil();
    if (mode === 'outil') {
      var d = document.createElement('aside');
      d.className = 'si-suite';
      var p = PACK_OUTIL[ici.replace('.html', '')] || 'decider', t = PACKS[p];
      d.innerHTML = '<div><p>Ce résultat est indicatif. ' + t[1] + '</p><a class="p" href="prestations.html#' + p + '">Voir le pack ' + t[0] + '</a><a href="eligibilite.html">Tester mon éligibilité</a></div>';
      document.body.appendChild(d);
    }
    if (mode !== 'interne') boutonWhatsapp();
  }
  if (document.body && document.readyState !== 'loading') init(); else document.addEventListener('DOMContentLoaded', init);
  // Nom de colonne repris dans chaque cellule (lecture sur téléphone, voir site.css)
  document.querySelectorAll('.tbl table').forEach(function (t) {
    var noms = Array.prototype.map.call(t.querySelectorAll('thead th'), function (h) { return h.textContent.trim(); });
    t.querySelectorAll('tbody tr').forEach(function (l) {
      var decal = noms.length - l.children.length; // cellule de titre partagée par plusieurs lignes
      Array.prototype.forEach.call(l.children, function (c, i) { if (c.tagName === 'TD' && noms[i + decal]) c.setAttribute('data-l', noms[i + decal]); });
    });
  });
})();
