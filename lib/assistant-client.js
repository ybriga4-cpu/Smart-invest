/* lib/assistant-client.js — appels à l'assistant, partagés par outils.html et assistant-ia.js.
 * SIAssistant.demander(question, { email }) → { ok, answer, action, restant } ou { ok:false, code, error }
 * SIAssistant.suite(zone, reponse, renvoyer) → affiche les questions restantes ou le champ e-mail.
 * Les limites sont décidées par le serveur : api/_lib/assistantQuota.js.
 */
(function () {
  'use strict';
  var CLE = 'si_conv';
  function conv(v) { try { if (v === null) sessionStorage.removeItem(CLE); else if (v) sessionStorage.setItem(CLE, v); return sessionStorage.getItem(CLE); } catch (e) { return null; } }
  async function jeton() { try { return window.AuthService ? await AuthService.getAccessToken() : null; } catch (e) { return null; } }

  async function demander(question, opt) {
    opt = opt || {};
    var entetes = { 'Content-Type': 'application/json' }, t = await jeton();
    if (t) entetes.Authorization = 'Bearer ' + t;
    var corps = { message: question, conversationId: conv() };
    if (opt.email) { corps.email = opt.email; corps.consentement = true; }
    try {
      var r = await fetch('/api/assistant', { method: 'POST', headers: entetes, credentials: 'same-origin', body: JSON.stringify(corps) });
      var j = await r.json().catch(function () { return {}; });
      if (!r.ok || !j.answer) return { ok: false, code: j.code || '', error: j.error || 'Réponse indisponible pour le moment. Réessayez dans un instant.', action: j.action, inscription: j.inscription };
      conv(j.conversationId); j.ok = true; return j;
    } catch (e) {
      return { ok: false, code: 'RESEAU', error: 'L’assistant n’a pas pu répondre. Vérifiez votre connexion et réessayez.' };
    }
  }

  function el(tag, txt, style) { var e = document.createElement(tag); if (txt) e.textContent = txt; if (style) e.style.cssText = style; return e; }
  var n = 0;
  function suite(zone, rep, renvoyer) {
    zone.textContent = '';
    if (rep.ok) {
      if (rep.restant != null && rep.restant <= 5) zone.appendChild(el('p', rep.restant === 0 ? 'C’était votre dernière question de ce mois' + (rep.niveau === 'visiteur' ? ' sans inscription.' : '.') : 'Il vous reste ' + rep.restant + (rep.restant > 1 ? ' questions' : ' question') + (rep.niveau === 'visiteur' ? ' sans inscription.' : ' ce mois-ci.'), 'margin:10px 0 0;font-size:14px;color:#4C566B'));
      return;
    }
    if (rep.code !== 'LIMITE_VISITEUR') return;
    var id = 'siMail' + (++n), f = el('form', '', 'margin-top:12px;display:grid;gap:10px');
    f.noValidate = true;
    var l = el('label', 'Votre e-mail', 'font-weight:600;font-size:15px'); l.htmlFor = id;
    var i = el('input', '', 'width:100%;box-sizing:border-box;min-height:46px;padding:10px 12px;border:1px solid #8B95A9;border-radius:8px;background:#fff;color:#0B1020;font:inherit;font-size:16px'); i.type = 'email'; i.id = id; i.autocomplete = 'email';
    var c = el('label', '', 'display:flex;gap:10px;align-items:flex-start;font-size:14px;color:#4C566B;font-weight:400;margin:0'), k = el('input', '', 'width:20px;height:20px;flex:none;margin:1px 0 0'); k.type = 'checkbox';
    var tx = el('span', 'J’accepte que Smart-Invest·agency conserve mon e-mail et mes questions, et me réponde à ce sujet. '), a = el('a', 'Confidentialité', 'color:#1B41C4'); a.href = '/conditions-generales.html#confidentialite'; tx.appendChild(a);
    c.appendChild(k); c.appendChild(tx);
    var err = el('p', '', 'margin:0;color:#9B2C10;font-size:14px'); err.setAttribute('role', 'alert');
    var b = el('button', 'Continuer', 'min-height:46px;border:0;border-radius:8px;background:#2455F4;color:#fff;font:600 16px/1 Geist,Inter,system-ui,sans-serif;cursor:pointer'); b.type = 'submit';
    [l, i, c, err, b].forEach(function (x) { f.appendChild(x); });
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(i.value.trim())) { err.textContent = 'Cet e-mail semble incomplet.'; i.focus(); return; }
      if (!k.checked) { err.textContent = 'Cochez la case pour continuer.'; k.focus(); return; }
      zone.textContent = ''; renvoyer(i.value.trim());
    });
    zone.appendChild(f);
  }
  window.SIAssistant = { demander: demander, suite: suite, jeton: jeton, nouvelle: function () { conv(null); } };
})();
