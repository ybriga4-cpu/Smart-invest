/**
 * Smart-Invest.ia — Relais des calculs serveur (simulateurs)
 *
 * Les formules des simulateurs ne sont plus dans le navigateur : elles
 * s'exécutent sur le serveur (api/calc/<module>). Ce script :
 *   1. crée dans la page des fonctions portant les mêmes noms qu'avant
 *      (calcIS, calcTVA…), appelées par les mêmes boutons et champs ;
 *   2. envoie au serveur les valeurs saisies (aucune formule) ;
 *   3. rejoue dans la page les résultats renvoyés.
 *
 * Les appels rapprochés (frappe au clavier) sont regroupés en une seule
 * requête. Sans compte connecté, un bandeau invite à se connecter.
 */
(function () {
  'use strict';

  var SPECIAL = '__si_num__';
  function encode(value) {
    return JSON.parse(JSON.stringify(value === undefined ? null : value, function (k, v) {
      if (typeof v === 'number' && !isFinite(v)) return { __si_num__: String(v) };
      if (v === undefined) return { __si_num__: 'undefined' };
      return v;
    }));
  }
  function decode(value) {
    if (Array.isArray(value)) return value.map(decode);
    if (value && typeof value === 'object') {
      var keys = Object.keys(value);
      if (keys.length === 1 && keys[0] === SPECIAL) {
        var s = value[SPECIAL];
        return s === 'NaN' ? NaN : s === 'Infinity' ? Infinity : s === '-Infinity' ? -Infinity : undefined;
      }
      var out = {};
      keys.forEach(function (k) { out[k] = decode(value[k]); });
      return out;
    }
    return value;
  }

  var cfg = null;
  var queue = [];          // [{fn, args, resolve}]
  var inFlight = false;
  var timer = null;
  var BATCH_DELAY_MS = 120;

  function collect() {
    var fields = {}, ids = [], displays = {}, selectors = {};
    var all = document.querySelectorAll('[id]');
    var seen = {};
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      // Identifiant en double : comme getElementById, seul le premier compte.
      if (seen[el.id]) continue;
      seen[el.id] = true;
      ids.push(el.id);
      var tag = el.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') {
        var f = { v: el.value };
        if (el.type === 'checkbox' || el.type === 'radio') f.c = el.checked;
        if (el.readOnly) f.ro = true;
        fields[el.id] = f;
      }
      if (el.style && el.style.display) displays[el.id] = el.style.display;
    }
    (cfg.selectors || []).forEach(function (sel) {
      selectors[sel] = Array.prototype.map.call(document.querySelectorAll(sel), function (e) { return e.value; });
    });
    return { fields: fields, ids: ids, displays: displays, selectors: selectors };
  }

  function apply(ops) {
    for (var i = 0; i < ops.length; i++) {
      var op = ops[i];
      if (op[0] === '__alert') { window.alert(op[1]); continue; }
      var el = document.getElementById(op[0]);
      if (!el) continue;
      switch (op[1]) {
        case 'p': el[op[2]] = op[3]; break;
        case 's': el.style[op[2]] = op[3]; break;
        case 'ca': el.classList.add.apply(el.classList, op[2]); break;
        case 'cr': el.classList.remove.apply(el.classList, op[2]); break;
        case 'ct': op[3] === undefined || op[3] === null ? el.classList.toggle(op[2]) : el.classList.toggle(op[2], !!op[3]); break;
        case 'rm': el.remove(); break;
      }
    }
  }

  // ── Bandeau (connexion requise, plan insuffisant, limite atteinte) ──────
  function notice(kind, message) {
    var id = 'si-calc-notice';
    var box = document.getElementById(id);
    if (!box) {
      box = document.createElement('div');
      box.id = id;
      box.setAttribute('role', 'status');
      box.style.cssText = 'position:fixed;left:50%;bottom:20px;transform:translateX(-50%);z-index:2147483000;' +
        'max-width:min(640px,calc(100% - 32px));background:#14120E;color:#F3EBDA;border:1px solid rgba(184,134,42,.55);' +
        'border-radius:12px;padding:14px 18px;font:14px/1.5 system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.35);' +
        'display:flex;gap:14px;align-items:center;flex-wrap:wrap';
      document.body.appendChild(box);
    }
    var here = encodeURIComponent(location.pathname);
    var actions = '';
    if (kind === 'auth') {
      actions = '<a href="/login.html?return=' + here + '" style="background:#B8862A;color:#14120E;padding:7px 14px;border-radius:8px;font-weight:700;text-decoration:none">Se connecter</a>' +
        '<a href="/sign_in_register.html" style="color:#F0C460;text-decoration:underline">Créer un compte gratuit</a>';
    } else if (kind === 'plan') {
      actions = '<a href="/abonnements.html?from=' + here + '" style="background:#B8862A;color:#14120E;padding:7px 14px;border-radius:8px;font-weight:700;text-decoration:none">Voir les abonnements</a>';
    }
    box.innerHTML = '<span style="flex:1;min-width:220px">🔒 ' + message + '</span>' + actions +
      '<button type="button" aria-label="Fermer" style="background:none;border:0;color:#F3EBDA;font-size:18px;cursor:pointer">×</button>';
    box.lastChild.onclick = function () { box.remove(); };
  }

  async function getToken() {
    try {
      if (window.AuthService && window.AuthService.getAccessToken) return await window.AuthService.getAccessToken();
    } catch (e) {}
    return null;
  }

  function schedule() {
    if (timer || inFlight) return;
    timer = setTimeout(flush, BATCH_DELAY_MS);
  }

  async function flush() {
    timer = null;
    if (inFlight || !queue.length) return;
    inFlight = true;
    var batch = queue.splice(0, 20);
    try {
      var token = await getToken();
      if (!token) {
        notice('auth', 'Les calculs de ce simulateur sont effectués sur nos serveurs sécurisés. Connectez-vous (compte gratuit) pour obtenir vos résultats.');
        return;
      }
      var snap = collect();
      var sentState = encode(cfg.getState ? cfg.getState() : {});
      var sentJson = {};
      Object.keys(sentState).forEach(function (k) { sentJson[k] = JSON.stringify(sentState[k]); });
      var res = await fetch('/api/calc/' + encodeURIComponent(cfg.module), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
        body: JSON.stringify({
          calls: batch.map(function (c) { return { fn: c.fn, args: encode(c.args) }; }),
          fields: snap.fields, ids: snap.ids, displays: snap.displays, selectors: snap.selectors,
          state: sentState,
        }),
      });
      var data = null;
      try { data = await res.json(); } catch (e) {}
      if (res.status === 401) { notice('auth', (data && data.error) || 'Connectez-vous pour lancer le calcul.'); return; }
      if (res.status === 403) { notice('plan', (data && data.error) || 'Ce simulateur est réservé à un abonnement supérieur.'); return; }
      if (res.status === 429) {
        notice('limit', (data && data.error) || 'Trop de calculs — patientez quelques secondes.');
        if (!data || data.code !== 'RATE_LIMIT_DAY') {
          // Nouvel essai automatique : les calculs en attente ne sont pas perdus.
          batch.forEach(function (c) { if (!queue.some(function (q) { return q.fn === c.fn; })) queue.unshift(c); });
          batch = [];
          setTimeout(function () { schedule(); }, 4000);
        }
        return;
      }
      if (!res.ok || !data) { notice('error', (data && data.error) || 'Calcul momentanément indisponible. Réessayez.'); return; }
      var existing = document.getElementById('si-calc-notice');
      if (existing) existing.remove();
      // État : on n'applique que ce que le serveur a modifié ET que
      // l'utilisateur n'a pas changé entre-temps (saisie pendant le calcul).
      if (data.state && cfg.setState) {
        var now = encode(cfg.getState ? cfg.getState() : {});
        var upd = {}, any = false;
        Object.keys(data.state).forEach(function (k) {
          var srv = JSON.stringify(data.state[k]);
          if (srv !== sentJson[k] && JSON.stringify(now[k]) === sentJson[k]) { upd[k] = data.state[k]; any = true; }
        });
        if (any) cfg.setState(decode(upd));
      }
      apply(data.ops || []);
    } catch (e) {
      notice('error', 'Connexion au serveur de calcul impossible. Vérifiez votre connexion internet.');
    } finally {
      batch.forEach(function (c) { c.resolve(); });
      inFlight = false;
      if (queue.length) schedule();
    }
  }

  function call(fn, args) {
    return new Promise(function (resolve) {
      // Regroupement : un appel identique déjà en attente est remplacé.
      for (var i = queue.length - 1; i >= 0; i--) {
        if (queue[i].fn === fn) {
          var prev = queue[i];
          queue.splice(i, 1);
          var r0 = prev.resolve;
          prev.resolve = function () { r0(); };
          queue.push({ fn: fn, args: args, resolve: function () { prev.resolve(); resolve(); } });
          schedule();
          return;
        }
      }
      queue.push({ fn: fn, args: args, resolve: resolve });
      schedule();
    });
  }

  window.SICalc = {
    register: function (c) {
      cfg = c;
      (c.functions || []).forEach(function (fn) {
        window[fn] = function () { return call(fn, Array.prototype.slice.call(arguments)); };
      });
    },
  };
})();
