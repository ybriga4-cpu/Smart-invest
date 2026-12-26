/* Carte des services : dessin isométrique animé, partagé par l'accueil et carte-des-services.html.
   var carte = SICarte(svg, { nuit: true, seuil: 480 });
   options : nuit (fond sombre), seuil (largeur sous laquelle la vue se rapproche), interligne, surChoix(n)
   carte.aller(n)          place la carte à l'étape n (1 à 6) ; aller(n, true) sans animation
   carte.cadrer(n, net)    sur petit écran, rapproche la vue du lieu n
   SICarte.ETAPES          textes des six services
   Styles : lib/carte-services.css */
(function () {
  'use strict';
  var ETAPES = [
    { t: 'Recherche immobilière', c: ['Recherche', 'immobilière'], q: 'Où installer mon projet ?', l: ['Terrain, local, bureau ou entrepôt, selon votre activité et votre budget', 'Comparaison des zones : prix, accès, primes de la province', 'Contrôle du titre foncier et des règles d’urbanisme', 'Visites et négociation'],
      r: 'Une sélection de sites comparés, avec les points à vérifier avant de signer.', s: 'Une adresse, nécessaire pour créer la société', e: ['Le terrain est choisi', 'Ses limites et son titre sont contrôlés.'] },
    { t: 'Constitution de la société', c: ['Constitution', 'de la société'], q: 'Sous quelle forme, et avec qui ?', l: ['Choix de la forme juridique et répartition du capital', 'Certificat négatif, statuts, registre du commerce', 'Identifiant fiscal, ICE et affiliation à la CNSS', 'Ouverture du compte bancaire'],
      r: 'Une société immatriculée, avec toutes ses pièces classées.', s: 'Un nom pour signer le bail et déposer les demandes', e: ['Un nom sur le terrain', 'La société existe et peut signer.'] },
    { t: 'Autorisations', c: ['Autorisations'], q: 'Ai-je le droit de construire et d’ouvrir ?', l: ['Liste des autorisations propres à votre activité', 'Permis de construire, changement d’usage, exploitation', 'Étude d’impact sur l’environnement si elle est exigée', 'Dépôt, relances et réponses aux remarques'],
      r: 'Un calendrier des autorisations, et le suivi de chaque demande jusqu’à la réponse.', s: 'Le chantier peut commencer', e: ['Le chantier s’ouvre', 'Le permis est affiché, la dalle est coulée.'] },
    { t: 'Constitution des dossiers', c: ['Constitution', 'des dossiers'], q: 'Comment financer et obtenir les primes ?', l: ['Business plan et plan de financement', 'Dossier de primes pour le CRI', 'Dossier de crédit pour la banque', 'Les mêmes chiffres dans tous les documents'],
      r: 'Des dossiers complets, prêts à déposer, et votre entretien préparé.', s: 'De quoi demander le financement du chantier et des machines', e: ['Le bâtiment monte', 'Le financement est en place.'] },
    { t: 'Gestion des importations', c: ['Gestion des', 'importations'], q: 'Comment faire venir mes équipements ?', l: ['Commandes, devis et codes douaniers', 'Engagement d’importation sur PortNet et domiciliation à la banque', 'Contrôle des documents et de la conformité', 'Transport international et assurance'],
      r: 'Un tableau de vos commandes : documents, dates, coût rendu.', s: 'Les équipements arrivent au port', e: ['Le bâtiment attend ses machines', 'Le navire est à quai.'] },
    { t: 'Comptes en douane et logistique', c: ['Comptes en douane', 'et logistique'], q: 'Comment dédouaner et rester en règle ?', l: ['Dédouanement avec un transitaire agréé', 'Comptes sous régimes économiques en douane', 'Alerte avant chaque date limite d’apurement', 'Transport, entreposage et livraison sur le site'],
      r: 'Un état mensuel : comptes ouverts, échéances, livraisons.', s: 'Le site tourne, et la route recommence à chaque commande', e: ['Le site est en activité', 'La route est bouclée.'] }
  ];

  window.SICarte = function (svg, o) {
  o = o || {};
  var nuit = !!o.nuit, calme = matchMedia('(prefers-reduced-motion:reduce)').matches;
  function q(s) { return svg.querySelector(s); }
  svg.classList.add('si-carte'); if (nuit) svg.classList.add('nuit');

  // ================= dessin isométrique : x descend vers la droite, y vers la gauche, z monte
  var C = 34, S = 17, Z = 34, OX = 530, OY = 128;
  function P(x, y, z) { return [OX + (x - y) * C, OY + (x + y) * S - (z || 0) * Z]; }
  function pts(a) { return a.map(function (p) { var q = P(p[0], p[1], p[2]); return q[0].toFixed(1) + ',' + q[1].toFixed(1); }).join(' '); }
  function poly(a, f, plus) { return '<polygon points="' + pts(a) + '" fill="' + f + '"' + (plus || '') + '/>'; }
  function sol(x, y, w, d, f, z, plus) { z = z || 0; return poly([[x, y, z], [x + w, y, z], [x + w, y + d, z], [x, y + d, z]], f, plus); }
  function boite(x, y, z, w, d, h, c) { // c = [dessus, face gauche, face droite]
    return poly([[x, y + d, z], [x + w, y + d, z], [x + w, y + d, z + h], [x, y + d, z + h]], c[1]) + poly([[x + w, y, z], [x + w, y + d, z], [x + w, y + d, z + h], [x + w, y, z + h]], c[2]) + sol(x, y, w, d, c[0], z + h);
  }
  function fg(x1, x2, y, z1, z2, f) { return poly([[x1, y, z1], [x2, y, z1], [x2, y, z2], [x1, y, z2]], f); } // panneau sur une face gauche
  function fd(x, y1, y2, z1, z2, f) { return poly([[x, y1, z1], [x, y2, z1], [x, y2, z2], [x, y1, z2]], f); } // panneau sur une face droite
  function arcG(x1, x2, y, z, h, f) { var a = [[x1, y, z], [x1, y, z + h]], r = (x2 - x1) / 2, m = (x1 + x2) / 2; for (var i = 0; i <= 8; i++) { var t = Math.PI - Math.PI * i / 8; a.push([m + r * Math.cos(t), y, z + h + r * Math.sin(t)]); } a.push([x2, y, z]); return poly(a, f); }
  function texteG(x, y, z, t, taille, f) { var p = P(x, y, z); return '<text transform="matrix(1 .5 0 1 ' + p[0].toFixed(1) + ' ' + p[1].toFixed(1) + ')" style="font-weight:700;font-size:' + taille + 'px" fill="' + f + '">' + t + '</text>'; }
  function trait(a, c, l, plus) { return '<polyline points="' + pts(a) + '" fill="none" stroke="' + c + '" stroke-width="' + l + '" stroke-linecap="round" stroke-linejoin="round"' + (plus || '') + '/>'; }
  function arbre(x, y, k) { k = k || 1; var p = P(x, y), r = 11 * k; return '<ellipse cx="' + p[0] + '" cy="' + p[1] + '" rx="' + r * .9 + '" ry="' + r * .42 + '" fill="#0B1020" opacity=".12"/><path d="M' + p[0] + ' ' + p[1] + 'v' + (-14 * k) + '" stroke="#7A5B3A" stroke-width="' + 3 * k + '"/><circle cx="' + p[0] + '" cy="' + (p[1] - 20 * k) + '" r="' + r + '" fill="#3E9B72"/><circle cx="' + (p[0] - 3 * k) + '" cy="' + (p[1] - 23 * k) + '" r="' + r * .62 + '" fill="#5DB78D"/>'; }
  function palmier(x, y, h) { var p = P(x, y), t = P(x, y, h || 1.7), s = '<path d="M' + p + ' Q' + (p[0] + 5) + ' ' + ((p[1] + t[1]) / 2) + ' ' + t + '" stroke="#8A6A45" stroke-width="4.5" fill="none" stroke-linecap="round"/>'; [[-22, 6], [-17, -9], [0, -15], [17, -9], [22, 6]].forEach(function (d) { s += '<path d="M' + t + ' q' + d[0] * .55 + ' ' + (d[1] - 9) + ' ' + d[0] + ' ' + (d[1] + 5) + '" stroke="#2F8A63" stroke-width="6" fill="none" stroke-linecap="round"/>'; }); return s; }
  var BLANC = ['#FFFFFF', '#E4EAF8', '#C8D3EE'], BLEU = ['#5C82F8', '#2455F4', '#1B41C4'], NUIT = ['#33405F', '#1A2440', '#0F1830'], OCRE = ['#F4C46B', '#E5A53A', '#C7862A'], BRIQUE = ['#EB8C6C', '#D4623F', '#B34B2C'], VERT = ['#5DB78D', '#2F9468', '#22754F'], BETON = ['#DDE2EC', '#C2CAD9', '#A7B1C4'];
  function conteneur(x, y, z, c) { var s = boite(x, y, z, 1.5, .62, .6, c); for (var i = 1; i < 6; i++) s += trait([[x + i * .25, y + .62, z + .06], [x + i * .25, y + .62, z + .54]], 'rgba(11,16,32,.2)', 1); return s; }
  function camion(x, y, c, sens) { // sens « x » : roule vers la droite ; « y » : vers la gauche
    return sens === 'y' ? boite(x, y, .12, .62, 1.35, .72, c) + boite(x, y + 1.42, .12, .62, .5, .55, BLANC) + fg(x + .1, x + .52, y + 1.92, .36, .6, '#33405F') + roue(x + .62, y + .3) + roue(x + .62, y + 1.05) + roue(x + .62, y + 1.65)
      : boite(x, y, .12, 1.35, .62, .72, c) + boite(x + 1.42, y, .12, .5, .62, .55, BLANC) + fd(x + 1.92, y + .1, y + .52, .36, .6, '#33405F') + roue(x + .3, y + .62) + roue(x + 1.05, y + .62) + roue(x + 1.65, y + .62);
  }
  function roue(x, y) { var p = P(x, y, .1); return '<ellipse cx="' + p[0] + '" cy="' + p[1] + '" rx="4.6" ry="5" fill="#0B1020"/>'; }
  function drapeau(x, y, z, h) { var a = P(x, y, z + h), b = P(x, y, z + h - .55); return trait([[x, y, z], [x, y, z + h]], '#33405F', 2.5) + '<path d="M' + a + ' l30 9 l0 18 L' + b + 'z" fill="#C1272D"/><path d="M' + (a[0] + 15) + ' ' + (a[1] + 7.5) + 'l3 8 l-7.5-5 h9 l-7.5 5z" fill="none" stroke="#1F7A4C" stroke-width="1.5"/>'; }

  // ---- fond : mer, île, routes
  var fond = sol(7.4, -4.3, 9.8, 4.6, nuit ? '#1E3677' : '#A9C6FA', -.35) + [[9, -3.7, 2.2], [13.2, -3.9, 1.6], [15.2, -.9, 1.5], [8.2, -1.1, 1.2]].map(function (v) { return trait([[v[0], v[1], -.35], [v[0] + v[2], v[1], -.35]], nuit ? '#4F6CBF' : '#D8E6FF', 3); }).join('') +
    poly([[0, 15, 0], [16.4, 15, 0], [16.4, 15, -.6], [0, 15, -.6]], '#B9C6DD') + poly([[16.4, 0, 0], [16.4, 15, 0], [16.4, 15, -.6], [16.4, 0, -.6]], '#A3B2CD') + sol(0, 0, 16.4, 15, '#EDF3EA') +
    sol(8.6, 0, 7.8, 2.7, '#D3DAE8') + sol(13.3, 4.1, 3.1, 4.2, '#D3DAE8');
  var R = 'M', A = [[10.5, 9], [4.8, 9], [4.8, 3.5], [12.4, 3.5], [12.4, 9], [10.5, 9]];
  fond += trait(A.concat([]), '#C3CCDD', 34) + trait(A, '#FFFFFF', 28) + trait([[10.5, 9], [10.5, 10.2]], '#FFFFFF', 26) + trait(A, '#C3CCDD', 2, ' stroke-dasharray="10 12"');
  // place centrale : étoile à huit branches
  function etoile(x, y, r, f) { var a = []; for (var i = 0; i < 16; i++) { var k = i % 2 ? r * .7 : r, t = i * Math.PI / 8; a.push([x + k * Math.cos(t), y + k * Math.sin(t), 0]); } return poly(a, f); }
  fond += sol(5.9, 4.6, 5.4, 3.3, '#DCEBDA') + etoile(8.6, 6.25, 1.25, '#FFFFFF') + etoile(8.6, 6.25, .95, '#2455F4') + etoile(8.6, 6.25, .55, '#8FAEFF') + arbre(6.4, 5) + arbre(6.5, 7.3, .9) + arbre(10.7, 5.1, .9) + arbre(10.6, 7.4) + arbre(7.1, 6.1, .75);
  fond += arbre(.8, 1, 1.1) + arbre(1.9, .7, .9) + arbre(3.2, 1.6) + arbre(.7, 2.4, .9) + arbre(.8, 13.9) + arbre(2.4, 13.4, 1.1) + arbre(4.4, 14.1, .9) + arbre(1.4, 12.4, .8) + arbre(15.4, 13.9, 1.1) + arbre(15.2, 12, .85);

  // ---- 2 · société : immeuble de bureaux avec son enseigne
  var d2 = sol(1, 7.9, 3, 3, '#D3DAE8') + boite(1.3, 8.2, 0, 2.3, 2.3, 2.7, BLEU);
  for (var e = 0; e < 4; e++) for (var i = 0; i < 4; i++) { d2 += fg(1.5 + i * .52, 1.86 + i * .52, 10.5, .35 + e * .58, .7 + e * .58, (e + i) % 3 ? '#C9D8FD' : '#FFFFFF') + fd(3.6, 8.4 + i * .52, 8.76 + i * .52, .35 + e * .58, .7 + e * .58, (e + i) % 4 ? '#8FAEFF' : '#E4EAF8'); }
  d2 += boite(1.35, 10.1, 2.7, 2.2, .16, .85, BLANC) + texteG(1.5, 10.27, 2.98, 'MA SARL', 14.5, '#0B1020');
  // ---- 3 · autorisations : bâtiment public à arcades, et son tampon
  var d3 = sol(.9, 3, 3.2, 3.3, '#D3DAE8') + boite(1, 3.2, 0, 2.3, 2.6, 1.45, ['#FFFFFF', '#F3E7D3', '#E0CFB4']) + boite(.9, 3.1, 1.45, 2.5, 2.8, .16, VERT) + boite(1.5, 3.8, 1.61, 1.2, 1.3, .6, ['#FFFFFF', '#F3E7D3', '#E0CFB4']) + boite(1.42, 3.72, 2.21, 1.36, 1.46, .12, VERT);
  for (i = 0; i < 3; i++) d3 += arcG(1.18 + i * .72, 1.62 + i * .72, 5.8, 0, .72, '#7A5B3A');
  for (i = 0; i < 4; i++) d3 += fd(3.3, 3.4 + i * .6, 3.75 + i * .6, .4, 1.05, '#7A5B3A');
  d3 += drapeau(2.1, 4.4, 2.33, 1.35);
  var tp = P(4, 6.1); d3 += '<ellipse cx="' + tp[0] + '" cy="' + tp[1] + '" rx="25" ry="12.5" fill="#0B1020" opacity=".13"/><path d="M' + (tp[0] - 22) + ' ' + (tp[1] - 4) + 'v-9a22 11 0 0 1 44 0v9a22 11 0 0 1-44 0z" fill="#1B41C4"/><ellipse cx="' + tp[0] + '" cy="' + (tp[1] - 13) + '" rx="22" ry="11" fill="#5C82F8"/><path d="M' + (tp[0] - 6) + ' ' + (tp[1] - 13) + 'l-1-22h14l-1 22z" fill="#A9682C"/><circle cx="' + tp[0] + '" cy="' + (tp[1] - 41) + '" r="12" fill="#C7862A"/>';
  // ---- 4 · dossiers : banque et pile de dossiers
  var d4 = sol(5.3, .3, 3.1, 2.6, '#D3DAE8') + boite(5.4, .5, 0, 1.75, 1.9, .16, BETON) + boite(5.55, .6, .16, 1.45, 1.6, 1.35, ['#FFFFFF', '#D6DEF2', '#BCC8E6']);
  for (i = 0; i < 4; i++) d4 += boite(5.56 + i * .42, 2.2, .16, .16, .14, 1.35, BLANC);
  d4 += boite(5.45, .5, 1.51, 1.65, 1.9, .16, BLANC) + poly([[5.45, 2.4, 1.67], [7.1, 2.4, 1.67], [6.275, 2.4, 2.25]], '#D6DEF2') + poly([[7.1, .5, 1.67], [7.1, 2.4, 1.67], [6.275, 2.4, 2.25], [6.275, .5, 2.25]], '#8FAEFF');
  [OCRE, BLEU, VERT, BRIQUE, OCRE].forEach(function (c, k) { var x = 7.35 + (k % 2) * .06, y = 1.4 - (k % 3) * .05; d4 += boite(x, y, k * .2, .95, 1.2, .16, c) + boite(x + .03, y + .03, k * .2 + .16, .9, 1.12, .04, BLANC); });
  // ---- 5 · port : navire, portique, conteneurs
  function navire() {
    var z0 = -.35, z1 = .45, g = poly([[9.2, -1.1, z0], [15, -1.1, z0], [16.2, -1.85, z0], [16.5, -1.85, z1], [15.1, -1.1, z1], [9.1, -1.1, z1]], '#1A2440') + poly([[9.2, -1.1, z0], [15, -1.1, z0], [15.02, -1.1, z0 + .2], [9.18, -1.1, z0 + .2]], '#D4623F') +
      poly([[9.1, -2.6, z1], [15.1, -2.6, z1], [16.5, -1.85, z1], [15.1, -1.1, z1], [9.1, -1.1, z1]], '#5B6885') + boite(9.3, -2.4, z1, .8, 1.15, 1.5, BLANC) + fd(10.1, -2.3, -1.35, 1.45, 1.75, '#33405F') + boite(9.45, -2.05, z1 + 1.5, .35, .4, .4, BRIQUE);
    [[10.4, -2.45, 0], [12, -2.45, 0], [13.6, -2.45, 0], [10.4, -2.45, 1], [12, -2.45, 1], [10.4, -1.78, 0], [12, -1.78, 0], [13.6, -1.78, 0], [12, -1.78, 1]].forEach(function (k, n) { g += conteneur(k[0], k[1], z1 + k[2] * .62, [OCRE, BLEU, BRIQUE, VERT, OCRE][(n * 2) % 5]); });
    return g;
  }
  var d5 = '<g class="navire">' + navire() + '</g>';
  function portique(x) { var c = '#D4623F', l = 6; return trait([[x, 1.5, 0], [x, 1.5, 2.7]], c, l) + trait([[x + 1, 1.5, 0], [x + 1, 1.5, 2.7]], c, l) + trait([[x, .25, 0], [x, .25, 2.7]], c, l) + trait([[x + 1, .25, 0], [x + 1, .25, 2.7]], c, l) + trait([[x, 1.5, 2.7], [x + 1, 1.5, 2.7]], c, l) + trait([[x + .5, 2.2, 2.7], [x + .5, -2.5, 2.7]], '#EB8C6C', 8) + trait([[x + .5, .4, 3.6], [x + .5, -2.4, 2.75]], c, 2.5) + trait([[x + .5, .4, 3.6], [x + .5, 2.2, 2.75]], c, 2.5) + trait([[x + .5, .4, 2.7], [x + .5, .4, 3.6]], c, 4) + trait([[x + .5, -1.5, 2.7], [x + .5, -1.5, 1.95]], '#0B1020', 2); }
  d5 += portique(10.7) + conteneur(12.7, .5, 0, BLEU) + conteneur(12.7, .5, .62, OCRE) + conteneur(12.7, 1.35, 0, BRIQUE) + conteneur(14.4, .5, 0, VERT) + conteneur(14.4, 1.35, 0, BLEU) + conteneur(14.4, 1.35, .62, BRIQUE) + conteneur(8.8, 1.3, 0, VERT);
  // ---- 6 · douane : entrepôt sous douane, guérite, barrière
  var d6 = boite(14, 4.4, 0, 2.1, 2.5, 1.35, ['#F4F6FB', '#D6DEF2', '#BCC8E6']) + boite(13.95, 4.35, 1.35, 2.2, 2.6, .14, BLEU) + fg(14.25, 14.95, 6.9, 0, .85, '#33405F') + fg(15.15, 15.85, 6.9, 0, .85, '#33405F') + texteG(14.2, 6.91, 1.02, 'DOUANE', 14.5, '#1B41C4') + boite(13.45, 7.15, 0, .55, .6, .85, BLANC) + fg(13.53, 13.92, 7.75, .4, .72, '#8FAEFF') + boite(13.38, 7.08, .85, .69, .74, .1, NUIT);
  var bp = P(13.35, 8.05, .55), bq = P(11.75, 8.05, .55); d6 += trait([[13.35, 8.05, 0], [13.35, 8.05, .62]], '#33405F', 6) + '<g class="barriere" style="transform-origin:' + bp[0] + 'px ' + bp[1] + 'px"><path d="M' + bp + 'L' + bq + '" stroke="#fff" stroke-width="7" stroke-linecap="round"/><path d="M' + bp + 'L' + bq + '" stroke="#C1272D" stroke-width="7" stroke-dasharray="11 11"/></g>';
  d6 += conteneur(14.2, 7.5, 0, OCRE);

  // ---- 1 · le terrain, qui change à chaque étape
  var X = 7.6, Y = 10.3, W = 5.6, D = 3.9;
  function phase(de, a, s) { return '<g class="ph" data-de="' + de + '" data-a="' + a + '">' + s + '</g>'; }
  var d1 = sol(X, Y, W, D, '#D9C9A6') + poly([[X, Y, 0], [X + W, Y, 0], [X + W, Y + D, 0], [X, Y + D, 0]], 'none', ' stroke="#2455F4" stroke-width="3.5" stroke-dasharray="11 8"');
  [[X, Y], [X + W, Y], [X, Y + D], [X + W, Y + D]].forEach(function (p) { d1 += trait([[p[0], p[1], 0], [p[0], p[1], .5]], '#2455F4', 5); });
  var chant = sol(X + .5, Y + .5, 4.4, 2.7, '#C2CAD9', .02) + boite(X + .5, Y + .5, 0, 4.4, 2.7, .18, BETON);
  function grue() { var x = X + 5.15, y = Y + .55, c = '#E5A53A'; return trait([[x, y, 0], [x, y, 4.1]], c, 7) + trait([[x + 1, y, 3.7], [x - 4.2, y, 3.7]], c, 5) + trait([[x, y, 4.1], [x - 3.8, y, 3.75]], c, 2) + trait([[x, y, 4.1], [x + .95, y, 3.75]], c, 2) + boite(x + .6, y - .15, 3.25, .45, .3, .4, BETON) + trait([[x - 3, y, 3.7], [x - 3, y, 2.5]], '#0B1020', 1.8); }
  function ossature() { var g = chant, x, y, c = '#5B6885'; for (y = 0; y <= 2; y++) for (x = 0; x <= 3; x++) g += trait([[X + .65 + x * 1.36, Y + .65 + y * 1.2, .18], [X + .65 + x * 1.36, Y + .65 + y * 1.2, 1.55]], c, 4.5); for (y = 0; y <= 2; y++) g += trait([[X + .65, Y + .65 + y * 1.2, 1.55], [X + 4.73, Y + .65 + y * 1.2, 1.55]], c, 4.5); for (x = 0; x <= 3; x++) g += trait([[X + .65 + x * 1.36, Y + .65, 1.55], [X + .65 + x * 1.36, Y + 3.05, 1.55]], c, 4.5); return g + fg(X + .65, X + 2, Y + 3.05, .18, 1.1, '#E4EAF8'); }
  function usine(vive) {
    var x = X + .5, y = Y + .5, w = 4.4, d = 2.7, h = 1.5, g = boite(X + .4, Y + .4, 0, 4.6, 2.9, .12, BETON) + boite(x, y, .12, w, d, h, BLANC), t = h + .12, k;
    for (k = 0; k < 3; k++) { var a = x + k * w / 3, b = a + w / 3; g += poly([[a, y + d, t], [b, y + d, t], [a, y + d, t + .75]], '#E4EAF8') + poly([[a, y, t + .75], [b, y, t], [b, y + d, t], [a, y + d, t + .75]], vive ? '#2455F4' : '#A7B1C4'); if (vive) for (var m = 0; m < 4; m++) { var y1 = y + .2 + m * .62, f = function (u) { return t + .75 * (1 - u); }; g += poly([[a + w / 3 * .18, y1, f(.18)], [a + w / 3 * .82, y1, f(.82)], [a + w / 3 * .82, y1 + .46, f(.82)], [a + w / 3 * .18, y1 + .46, f(.18)]], '#5C82F8'); } }
    for (k = 0; k < 4; k++) g += fg(x + .25 + k * .72, x + .75 + k * .72, y + d, .85, 1.25, vive ? '#FFD977' : '#B9C6DD');
    g += fg(x + 3.25, x + 4.1, y + d, .12, 1.15, vive ? '#33405F' : '#8E9AB3') + fd(x + w, y + .3, y + 1.1, .7, 1.2, vive ? '#FFD977' : '#A7B1C4') + fd(x + w, y + 1.5, y + 2.3, .7, 1.2, vive ? '#FFD977' : '#A7B1C4');
    return g;
  }
  var panneau = trait([[X + .2, Y + 3.72, 0], [X + .2, Y + 3.72, .7]], '#33405F', 4) + trait([[X + 1.75, Y + 3.72, 0], [X + 1.75, Y + 3.72, .7]], '#33405F', 4) + fg(X + .05, X + 1.95, Y + 3.74, .6, 1.2, '#2455F4') + texteG(X + .2, Y + 3.75, .78, 'MA SARL', 12.5, '#fff');
  d1 += phase(3, 3, chant + grue()) + phase(4, 4, ossature() + grue()) + phase(5, 5, usine(false) + boite(X + 4.2, Y + 3.35, 0, .5, .45, .4, OCRE) + boite(X + 4.85, Y + 3.3, 0, .55, .5, .55, OCRE)) + phase(6, 6, usine(true) + camion(X + 3.5, Y + 3.2, BLEU) + palmier(X + 5.35, Y + .4, 1.5) + palmier(X + .1, Y + .3, 1.6)) + phase(2, 6, panneau);
  var circulation = phase(6, 6, camion(12.1, 4.7, OCRE, 'y') + camion(5.8, 8.7, BRIQUE));

  // ---- étiquettes : numéro au-dessus de chaque lieu
  var ANCRE = [[7.65, 15.95, 0], [2.4, 9.3, 4.6], [2.2, 4.4, 4.75], [6.6, 1.4, 3.45], [13.4, .3, 4.55], [17.1, 10.1, 0]], ARRETS = [[10.5, 9], [4.8, 9], [4.8, 4.8], [6.9, 3.5], [11.6, 3.5], [12.4, 6.2]];
  function lieu(n, dessin) {
    var a = P(ANCRE[n][0], ANCRE[n][1], ANCRE[n][2]), noms = ETAPES[n].c, li = o.interligne || 21, dy = n === 0 || n === 5 ? 21 + li : -10 - noms.length * li;
    return ['<g class="dessin">' + dessin + '</g>', '<circle class="rond" cx="' + a[0] + '" cy="' + a[1] + '" r="19"/><text class="num" x="' + a[0] + '" y="' + (a[1] + 7) + '">' + (n + 1) + '</text>' + noms.map(function (t, i) { return '<text class="nom" x="' + a[0] + '" y="' + (a[1] + dy + i * li) + '">' + t + '</text>'; }).join('')];
  }
  var L = [d1, d2, d3, d4, d5, d6].map(function (d, n) { return lieu(n, d); });
  function st(n, s) { return '<g class="st" data-n="' + (n + 1) + '">' + s + '</g>'; }
  var chemin = 'M' + A.map(function (p) { return P(p[0], p[1]).map(function (v) { return v.toFixed(1); }).join(' '); }).join('L');
  svg.innerHTML = fond + '<path class="route" d="' + chemin + '"/>' + st(4, L[4][0]) + st(3, L[3][0]) + st(2, L[2][0]) + st(5, L[5][0]) + st(1, L[1][0]) + circulation + st(0, L[0][0]) + '<g class="repere"><ellipse cx="0" cy="0" rx="13" ry="6.5" fill="#0B1020" opacity=".25"/><path d="M0 0C-5-13-17-19-17-33a17 17 0 1 1 34 0C17-19 5-13 0 0z" fill="#2455F4" stroke="#fff" stroke-width="3"/><circle cy="-33" r="6.5" fill="#fff"/></g>' +
    L.map(function (l, n) { return '<g class="st" data-n="' + (n + 1) + '" role="button" tabindex="0" aria-label="Étape ' + (n + 1) + ' : ' + ETAPES[n].t + '">' + l[1] + '</g>'; }).join('');

  // ================= route : longueur jusqu'à chaque arrêt
  var route = q('.route'), total = route.getTotalLength(), LONG = [], ici = 0, repere = q('.repere');
  (function () { var c = 0, k = 1, q = [0]; for (var i = 1; i < A.length; i++) { var a = P(A[i - 1][0], A[i - 1][1]), b = P(A[i][0], A[i][1]); q.push(q[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
    LONG = ARRETS.map(function (p) { var m = P(p[0], p[1]), best = [1e9, 0]; for (var d = 0; d <= total; d += 2) { var r = route.getPointAtLength(d), e = Math.hypot(r.x - m[0], r.y - m[1]); if (e < best[0] - .5) best = [e, d]; } return best[1]; }); LONG[0] = 0; LONG[6] = total; })();
  route.style.strokeDasharray = total;
  function placer(d) { var p = route.getPointAtLength(d); repere.setAttribute('transform', 'translate(' + p.x.toFixed(1) + ' ' + p.y.toFixed(1) + ')'); }
  var anim = 0;
  function rouler(vers) { cancelAnimationFrame(anim); var de = ici, t0 = null; if (calme || document.hidden) { ici = vers; placer(vers); return; } (function pas(t) { if (t0 === null) t0 = t || performance.now(); var k = Math.min(1, ((t || t0) - t0) / 1100), e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; ici = de + (vers - de) * e; placer(ici); if (k < 1) anim = requestAnimationFrame(pas); })(); }

  // ---- cadrage : toute la carte sur grand écran, le lieu en cours sur téléphone
  var ENT = [0, 20, 1270, 700], vue = ENT.slice(), animV = 0;
  function cadre(n) {
    if (svg.parentNode.clientWidth > (o.seuil || 700)) return ENT;
    var f = [[10, 12.2, .8], [2.6, 9.4, 1.8], [2.4, 4.8, 2.2], [6.8, 1.8, 1.6], [12.6, -.2, 1.5], [13.6, 8, 0]][n - 1], a = P(f[0], f[1], f[2]), w = 540, h = 520; return [Math.max(0, Math.min(1270 - w, a[0] - w / 2)), Math.max(-20, Math.min(740 - h, a[1] - h / 2)), w, h]; }
  function cadrer(n, net) { cancelAnimationFrame(animV); var de = vue.slice(), vers = cadre(n), t0 = null; if (net || calme || document.hidden) { vue = vers.slice(); svg.setAttribute('viewBox', vue.join(' ')); return; } (function pas(t) { if (t0 === null) t0 = t || performance.now(); var k = Math.min(1, ((t || t0) - t0) / 900), e = 1 - Math.pow(1 - k, 3); vue = de.map(function (v, i) { return v + (vers[i] - v) * e; }); svg.setAttribute('viewBox', vue.map(function (v) { return v.toFixed(1); }).join(' ')); if (k < 1) animV = requestAnimationFrame(pas); })(); }

  // ================= passage d'une étape à l'autre
  function aller(n, net) {
    [].forEach.call(svg.querySelectorAll('.st'), function (g) { var k = +g.dataset.n; g.classList.toggle('on', k <= n); g.classList.toggle('ici', k === n); });
    [].forEach.call(svg.querySelectorAll('.ph'), function (g) { g.classList.toggle('vu', +g.dataset.de <= n && n <= +g.dataset.a); });
    var d = P(5.5, 0), z = P(0, 0), nav = q('.navire'); nav.style.transform = n >= 5 ? 'none' : 'translate(' + (d[0] - z[0]) + 'px,' + (d[1] - z[1]) + 'px)'; nav.style.opacity = n >= 5 ? 1 : 0; q('.barriere').style.transform = n >= 6 ? 'rotate(62deg)' : 'none';
    var arrivee = n === 6 ? total : LONG[n - 1]; route.style.strokeDashoffset = total - arrivee; if (net) { cancelAnimationFrame(anim); ici = arrivee; placer(ici); } else rouler(arrivee); cadrer(n, net);
  }
  // clic ou touche Entrée sur un lieu de la carte
  function choisi(e) { var g = e.target.closest('.st'); if (g && o.surChoix) { if (e.type === 'keydown') { if (e.key !== 'Enter' && e.key !== ' ') return; e.preventDefault(); } o.surChoix(+g.dataset.n); } }
  svg.addEventListener('click', choisi); svg.addEventListener('keydown', choisi);
  return { aller: aller, cadrer: cadrer, calme: calme };
  };
  window.SICarte.ETAPES = ETAPES;
})();
