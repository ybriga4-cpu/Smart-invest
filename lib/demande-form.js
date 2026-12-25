/* lib/demande-form.js — formulaire de demande en cinq champs, envoyé à /api/contact.
 * <div data-demande data-objet="Parler à un conseiller" data-bouton="Envoyer ma demande"></div>
 * Options : data-pack (eligibilite | faisabilite | dossier), data-sans-montant, data-invite.
 * Un test d'éligibilité en cours (sessionStorage « si_test ») est joint au message, de même qu'une
 * simulation envoyée depuis un outil (« si_simu » : titre, secteur, tranche, resume), que le visiteur peut retirer.
 */
(function () {
  'use strict';
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  function lireTest() { try { return JSON.parse(sessionStorage.getItem('si_test') || 'null'); } catch (e) { return null; } }

  function lireSimu() { try { return JSON.parse(sessionStorage.getItem('si_simu') || 'null'); } catch (e) { return null; } }

  function monter(el, k) {
    var o = el.dataset, id = function (n) { return 'd' + k + '_' + n; };
    var sansMontant = 'sansMontant' in o;
    el.innerHTML = '<form class="form" novalidate>' +
      '<div class="f" data-f="nom"><label for="' + id('nom') + '">Votre nom</label><input type="text" id="' + id('nom') + '" autocomplete="name"><p class="err">Indiquez votre nom.</p></div>' +
      '<div class="f" data-f="email"><label for="' + id('email') + '">Votre e-mail</label><input type="email" id="' + id('email') + '" autocomplete="email"><p class="err">Cet e-mail semble incomplet.</p></div>' +
      '<div class="f"><label for="' + id('telephone') + '">Téléphone ou WhatsApp <span class="opt">(facultatif)</span></label><input type="tel" id="' + id('telephone') + '" autocomplete="tel"></div>' +
      (sansMontant ? '' : '<div class="f"><label for="' + id('montant') + '">Montant du projet <span class="opt">(facultatif)</span></label><select id="' + id('montant') + '"><option value="">Je ne sais pas encore</option><option>Moins de 1 million MAD</option><option>1 à 5 millions MAD</option><option>5 à 20 millions MAD</option><option>20 à 50 millions MAD</option><option>Plus de 50 millions MAD</option></select></div>') +
      '<div class="f full"><label for="' + id('message') + '">' + esc(o.invite || 'Votre projet en quelques mots') + ' <span class="opt">(facultatif)</span></label><textarea id="' + id('message') + '" maxlength="4000"></textarea></div>' +
      '<div class="note full" data-simu hidden style="margin:0"><p>Sera joint à votre message : <b data-titre></b>. <button type="button" class="btn alt" style="min-height:40px;padding:6px 14px;margin-left:6px">Ne pas joindre</button></p></div>' +
      '<div class="hp" aria-hidden="true"><label>Site web<input type="text" tabindex="-1" autocomplete="off" id="' + id('website') + '"></label></div>' +
      '<div class="f full" data-f="consentement"><label class="consent"><input type="checkbox" id="' + id('consentement') + '"><span>J’accepte que mes informations servent à répondre à ma demande, selon la <a href="conditions-generales.html#confidentialite">politique de confidentialité</a>.</span></label><p class="err">Votre accord est nécessaire pour vous répondre.</p></div>' +
      '<div class="full"><button class="btn" type="submit">' + esc(o.bouton || 'Envoyer ma demande') + '</button><div class="msg" role="status" aria-live="polite"></div></div></form>';
    var form = el.querySelector('form'), btn = form.querySelector('button[type=submit]'), msg = form.querySelector('.msg');
    var v = function (n) { var e = document.getElementById(id(n)); return e ? e.value.trim() : ''; };
    var t = lireTest(), sel = document.getElementById(id('montant'));
    if (t && sel && t.tranche) sel.value = t.tranche;
    var simu = lireSimu(), blocSimu = form.querySelector('[data-simu]');
    if (simu && simu.resume) {
      blocSimu.hidden = false; blocSimu.querySelector('[data-titre]').textContent = simu.titre || 'Simulation';
      blocSimu.querySelector('button').addEventListener('click', function () { try { sessionStorage.removeItem('si_simu'); } catch (e) {} blocSimu.hidden = true; });
    }
    form.addEventListener('input', function (e) { var f = e.target.closest('.f'); if (f) f.classList.remove('bad'); });

    form.addEventListener('submit', function (e) {
      e.preventDefault(); msg.className = 'msg'; msg.textContent = '';
      var ko = { nom: v('nom').length < 2, email: !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v('email')), consentement: !document.getElementById(id('consentement')).checked };
      var premier = null;
      Object.keys(ko).forEach(function (n) { var f = form.querySelector('[data-f="' + n + '"]'); f.classList.toggle('bad', ko[n]); if (ko[n] && !premier) premier = f.querySelector('input'); });
      if (premier) { premier.focus(); return; }
      var test = lireTest(), objet = el.dataset.objet || 'Demande de contact';
      var texte = v('message') || ('Demande : ' + objet + '.');
      if (test && test.resume) texte += '\n\n— Test d’éligibilité —\n' + test.resume;
      var s = lireSimu();
      if (s && s.resume) texte += '\n\n— ' + (s.titre || 'Simulation') + ' —\n' + s.resume;
      var corps = { nom: v('nom'), email: v('email'), telephone: v('telephone'), profil: (test && test.profil) || '', objet: objet, message: texte,
        montant: v('montant'), secteur: (test && test.secteur) || (s && s.secteur) || '', pack: el.dataset.pack || '', suivi: true, consentement: true, website: v('website') };
      var lib = btn.textContent; btn.disabled = true; btn.textContent = 'Envoi en cours…';
      fetch('/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { s: r.status, j: j }; }); })
        .then(function (r) {
          if (r.s === 429) { msg.className = 'msg ko'; msg.textContent = 'Plusieurs messages ont déjà été envoyés. Réessayez dans une heure ou écrivez-nous sur WhatsApp.'; return; }
          if (r.s !== 200 || !r.j.ok) throw new Error('envoi');
          msg.className = 'msg ok';
          msg.textContent = 'Demande envoyée. Nous vous répondons sous 48 h ouvrées à ' + corps.email + '.' + (r.j.reference ? ' Référence : ' + r.j.reference + '.' : '');
          form.reset(); blocSimu.hidden = true; try { sessionStorage.removeItem('si_simu'); } catch (e) {}
          el.dispatchEvent(new CustomEvent('si:envoye', { bubbles: true, detail: corps }));
        })
        .catch(function () {
          var S = window.SISite || {};
          var mail = 'mailto:' + S.email + '?subject=' + encodeURIComponent(objet) + '&body=' + encodeURIComponent('Nom : ' + corps.nom + '\n' + (corps.montant ? 'Montant : ' + corps.montant + '\n' : '') + '\n' + corps.message);
          msg.className = 'msg ko';
          msg.innerHTML = 'L’envoi n’a pas fonctionné. Votre message est prêt : <a href="' + esc(mail) + '">envoyez-le par e-mail</a> ou <a href="' + esc(S.lienWhatsapp) + '" target="_blank" rel="noopener">écrivez-nous sur WhatsApp</a>.';
        })
        .then(function () { btn.disabled = false; btn.textContent = lib; });
    });
  }
  document.querySelectorAll('[data-demande]').forEach(monter);
  window.SIDemande = { monter: monter };
})();
