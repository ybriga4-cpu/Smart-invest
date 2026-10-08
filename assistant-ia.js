/**
 * Smart-Invest.ia — Widget Assistant IA (réutilisable sur toute page statique)
 * ────────────────────────────────────────────────────────────────────
 * Appelle /api/assistant (analyse de la question → recherche RAG dans
 * chunks_juridiques/sources_juridiques → réponse Claude sourcée) et
 * /api/voice/synthesize (TTS ElevenLabs). Reprend exactement le schéma
 * d'interaction déjà utilisé sur Import-IA (trans-txp) :
 *   micro pour dicter → spinner pendant la recherche → une fois la réponse
 *   trouvée, trois boutons : Écouter / Arrêter / Nouvelle question.
 *
 * Utilisation : ajouter juste avant </body> de n'importe quelle page :
 *   <script src="/assistant-ia.js"></script>
 *
 * Styles injectés sous des classes préfixées "sia-" pour ne jamais entrer
 * en collision avec le CSS propre à chaque page.
 */
(function () {
  'use strict';

  // ── AUTH (2026-10-01) ──────────────────────────────────────────────────
  // /api/assistant et /api/voice/synthesize exigent désormais une session
  // Supabase valide côté serveur (voir api/_lib/requireAuth.js). Ce widget
  // étant conçu pour être inclus sur n'importe quelle page avec une seule
  // ligne (<script src="/assistant-ia.js">), on ne peut pas supposer que
  // lib/config.js et lib/auth.js sont déjà chargés sur la page — on les
  // charge donc ici dynamiquement si besoin, en chemin absolu (fonctionne
  // depuis n'importe quelle profondeur de page, contrairement aux chemins
  // relatifs "../lib/..." utilisés ailleurs sur le site).
  var authLoadPromise = null;
  function ensureAuthLoaded() {
    if (window.AuthService) return Promise.resolve();
    if (authLoadPromise) return authLoadPromise;
    authLoadPromise = new Promise(function (resolve, reject) {
      function loadScript(src) {
        return new Promise(function (res, rej) {
          var existing = document.querySelector('script[src="' + src + '"]');
          if (existing) {
            if (window.AuthService) return res();
            existing.addEventListener('load', res);
            existing.addEventListener('error', rej);
            return;
          }
          var s = document.createElement('script');
          s.src = src;
          s.onload = res;
          s.onerror = rej;
          document.head.appendChild(s);
        });
      }
      loadScript('/lib/config.js')
        .then(function () { return loadScript('/lib/auth.js'); })
        .then(resolve)
        .catch(reject);
    });
    return authLoadPromise;
  }

  // Retourne le token de session, ou null si personne n'est connecté.
  async function getAuthToken() {
    try {
      await ensureAuthLoaded();
      return await window.AuthService.getAccessToken();
    } catch (e) {
      console.error('[assistant-ia] Impossible de charger AuthService:', e);
      return null;
    }
  }

  var STYLE = `
    .sia-fab {
      position: fixed; bottom: 24px; right: 24px; z-index: 9999;
      width: 56px; height: 56px; border-radius: 50%;
      background: #96690F; color: #FFFFFE; border: none;
      box-shadow: 0 4px 14px rgba(150,105,15,.35);
      font-size: 22px; display: flex; align-items: center; justify-content: center;
      cursor: pointer; transition: transform .15s ease, background .15s ease;
    }
    .sia-fab:hover { background: #B8862A; transform: scale(1.05); }
    .sia-panel {
      position: fixed; bottom: 92px; right: 24px; z-index: 9999;
      width: 360px; max-width: calc(100vw - 32px); max-height: 70vh;
      background: #FFFFFE; border: 1px solid rgba(0,0,0,0.10); border-radius: 12px;
      box-shadow: 0 12px 32px rgba(26,26,22,.18);
      display: none; flex-direction: column; overflow: hidden;
      font-family: 'DM Sans', -apple-system, sans-serif;
    }
    .sia-panel.sia-open { display: flex; }
    .sia-header {
      background: #1A1A16; color: #FBF3DE; padding: 12px 16px;
      font-size: 13px; letter-spacing: .04em; display: flex;
      justify-content: space-between; align-items: center;
    }
    .sia-header b { font-weight: 600; }
    .sia-close { background: none; border: none; color: #FBF3DE; font-size: 18px; cursor: pointer; line-height: 1; opacity: .8; }
    .sia-close:hover { opacity: 1; }
    .sia-body { padding: 14px 16px; overflow-y: auto; flex: 1; font-size: 13px; color: #1A1A16; }
    .sia-body p { margin: 0 0 10px; line-height: 1.5; white-space: pre-wrap; }
    .sia-intro { color: #6A6A60; }

    .sia-status { font-size: 11px; color: #6A6A60; margin-top: 6px; min-height: 14px; }

    .sia-loading { display: none; align-items: center; gap: 8px; margin-top: 10px; font-size: 12px; color: #6A6A60; }
    .sia-loading.show { display: flex; }
    .sia-spinner {
      width: 14px; height: 14px; border: 2px solid rgba(0,0,0,.12); border-top-color: #96690F;
      border-radius: 50%; animation: sia-spin .7s linear infinite; flex-shrink: 0;
    }
    @keyframes sia-spin { to { transform: rotate(360deg); } }

    .sia-answer { display: none; margin-top: 10px; padding: 12px; background: #FBF3DE; border: 1px solid rgba(150,105,15,.15); border-radius: 8px; }
    .sia-answer.show { display: block; }
    .sia-answer-text { white-space: pre-wrap; line-height: 1.55; }
    .sia-sources { font-size: 11px; color: #6A6A60; margin-top: 8px; }
    .sia-action { display: none; margin-top: 10px; padding: 7px 14px; font-size: 12px; font-weight: 600; border-radius: 6px; text-decoration: none; background: #1C1C1C; color: #F3E7C9; border: 1px solid #1C1C1C; }
    .sia-action.show { display: inline-block; }
    .sia-action.contact { background: #fff; color: #1C1C1C; border-color: #B8862A; }
    .sia-answer-actions { margin-top: 10px; display: flex; gap: 6px; flex-wrap: wrap; }

    .sia-btn-listen, .sia-btn-stop, .sia-btn-reset {
      padding: 6px 12px; font-size: 11px; letter-spacing: .03em; border-radius: 6px; cursor: pointer;
    }
    .sia-btn-listen { background: #1A1A16; color: #FBF3DE; border: none; }
    .sia-btn-listen:hover { background: #96690F; color: #fff; }
    .sia-btn-listen:disabled { opacity: .5; cursor: default; }
    .sia-btn-stop { background: #FFFFFE; color: #B5032C; border: 1px solid rgba(181,3,44,.3); display: none; }
    .sia-btn-stop.show { display: inline-block; }
    .sia-btn-stop:hover { background: #FFF0F0; }
    .sia-btn-reset { background: #FFFFFE; color: #4A4A40; border: 1px solid rgba(0,0,0,.15); }
    .sia-btn-reset:hover { border-color: #96690F; color: #96690F; }

    .sia-footer { border-top: 1px solid rgba(0,0,0,0.10); padding: 10px; display: flex; gap: 6px; }
    .sia-input {
      flex: 1; border: 1px solid rgba(0,0,0,0.15); border-radius: 6px; padding: 8px 10px;
      font-size: 13px; font-family: inherit; resize: none; outline: none; background: #FFFFFE; color: #1A1A16;
    }
    .sia-input:focus { border-color: #96690F; }
    .sia-send {
      background: #96690F; color: #FFFFFE; border: none; border-radius: 6px;
      padding: 0 14px; font-size: 12px; letter-spacing: .04em; cursor: pointer;
    }
    .sia-send:hover { background: #B8862A; }
    .sia-send:disabled { opacity: .5; cursor: default; }
    .sia-mic {
      background: #FBF3DE; color: #96690F; border: 1px solid rgba(150,105,15,.25);
      border-radius: 6px; width: 34px; font-size: 15px; cursor: pointer; flex-shrink: 0;
    }
    .sia-mic:hover { background: #F0E4C8; }
    .sia-mic-active { background: #96690F; color: #fff; animation: sia-pulse 1.2s infinite; }
    @keyframes sia-pulse { 0%,100% { opacity: 1; } 50% { opacity: .6; } }
    .sia-login-link { color: #1E4D6B; text-decoration: underline; }
  `;

  function injectStyle() {
    var s = document.createElement('style');
    s.textContent = STYLE;
    document.head.appendChild(s);
  }

  function el(tag, className, html) {
    var e = document.createElement(tag);
    if (className) e.className = className;
    if (html != null) e.innerHTML = html;
    return e;
  }

  function buildWidget() {
    var fab = el('button', 'sia-fab', '💬');
    fab.setAttribute('aria-label', "Ouvrir l'assistant IA");

    var panel = el('div', 'sia-panel');
    var header = el('div', 'sia-header', '<b>Assistant IA · Smart-Invest.ia</b>');
    var closeBtn = el('button', 'sia-close', '✕');
    header.appendChild(closeBtn);

    var body = el('div', 'sia-body');
    var intro = el('p', 'sia-intro', "Posez une question sur la fiscalité, la Charte de l'investissement ou la réglementation au Maroc — je consulte la base documentaire du site avant de répondre.");
    var status = el('div', 'sia-status');
    var loading = el('div', 'sia-loading', '<span class="sia-spinner"></span>Recherche dans la base documentaire…');

    var answerBox = el('div', 'sia-answer');
    var answerText = el('div', 'sia-answer-text');
    var sourcesEl = el('div', 'sia-sources');
    // Action de fin de réponse (mode chat de /api/assistant) : lien vers une
    // page du site ou invitation à contacter l'équipe. URL fournie par le
    // serveur (api/_lib/sitePages.js), jamais par le modèle.
    var actionLink = el('a', 'sia-action');
    var actions = el('div', 'sia-answer-actions');
    var listenBtn = el('button', 'sia-btn-listen', '🔊 Écouter la réponse');
    var stopBtn = el('button', 'sia-btn-stop', '⏹ Arrêter');
    var resetBtn = el('button', 'sia-btn-reset', '↻ Nouvelle question');
    listenBtn.type = 'button'; stopBtn.type = 'button'; resetBtn.type = 'button';
    actions.appendChild(listenBtn);
    actions.appendChild(stopBtn);
    actions.appendChild(resetBtn);
    answerBox.appendChild(answerText);
    answerBox.appendChild(sourcesEl);
    answerBox.appendChild(actionLink);
    answerBox.appendChild(actions);

    body.appendChild(intro);
    body.appendChild(status);
    body.appendChild(loading);
    body.appendChild(answerBox);

    var footer = el('div', 'sia-footer');
    var micBtn = el('button', 'sia-mic', '🎙️');
    micBtn.type = 'button';
    micBtn.title = 'Dicter votre question';
    var input = el('textarea', 'sia-input');
    input.rows = 1;
    input.placeholder = 'Votre question…';
    var sendBtn = el('button', 'sia-send', 'Envoyer');
    footer.appendChild(micBtn);
    footer.appendChild(input);
    footer.appendChild(sendBtn);

    panel.appendChild(header);
    panel.appendChild(body);
    panel.appendChild(footer);

    document.body.appendChild(fab);
    document.body.appendChild(panel);

    fab.addEventListener('click', function () {
      panel.classList.toggle('sia-open');
      if (panel.classList.contains('sia-open')) input.focus();
    });
    closeBtn.addEventListener('click', function () {
      panel.classList.remove('sia-open');
    });

    function setSubmitting(on) {
      sendBtn.disabled = on;
      input.disabled = on;
      loading.classList.toggle('show', on);
    }

    function showAction(action) {
      if (!action || typeof action.url !== 'string' || !/^(\/|mailto:)/.test(action.url)) {
        actionLink.className = 'sia-action';
        return;
      }
      var isContact = action.type === 'contact';
      actionLink.textContent = (isContact ? '✉ ' : '→ ') + action.label;
      actionLink.href = action.url;
      actionLink.className = 'sia-action show' + (isContact ? ' contact' : '');
    }

    function resetCopilot() {
      stopAudio();
      showAction(null);
      answerBox.classList.remove('show');
      answerText.textContent = '';
      sourcesEl.textContent = '';
      stopBtn.classList.remove('show');
      status.textContent = '';
      input.value = '';
      input.focus();
    }
    resetBtn.addEventListener('click', resetCopilot);

    // ── STT : dictée de la question (100% navigateur, aucun coût serveur) ──
    var SpeechRecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRecognitionCtor) {
      var recognition = new SpeechRecognitionCtor();
      recognition.lang = 'fr-FR';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      var listening = false;

      recognition.onresult = function (event) {
        input.value = event.results[0][0].transcript;
        status.textContent = 'Question captée : « ' + input.value + ' »';
      };
      recognition.onend = function () {
        listening = false;
        micBtn.classList.remove('sia-mic-active');
      };
      recognition.onerror = function () {
        listening = false;
        micBtn.classList.remove('sia-mic-active');
        status.textContent = 'Micro non disponible — vérifiez les permissions du navigateur.';
      };

      micBtn.addEventListener('click', function () {
        if (listening) { recognition.stop(); return; }
        listening = true;
        micBtn.classList.add('sia-mic-active');
        status.textContent = 'Je vous écoute…';
        recognition.start();
      });
    } else {
      micBtn.style.display = 'none'; // navigateur non compatible (ex. Safari ancien) — repli clavier
    }

    // ── TTS : lecture audio de la réponse (ElevenLabs via /api/voice/synthesize) ──
    var currentAudio = null;
    function stopAudio() {
      if (currentAudio) { currentAudio.pause(); currentAudio.currentTime = 0; currentAudio = null; }
      stopBtn.classList.remove('show');
      listenBtn.textContent = '🔊 Écouter la réponse';
    }
    stopBtn.addEventListener('click', stopAudio);

    listenBtn.addEventListener('click', async function () {
      var text = answerText.textContent.trim();
      if (!text) return;

      stopAudio();
      listenBtn.disabled = true;
      listenBtn.textContent = '⏳ Synthèse…';

      try {
        var token = await getAuthToken();
        if (!token) {
          listenBtn.textContent = 'Connectez-vous pour écouter';
          setTimeout(function () { listenBtn.textContent = '🔊 Écouter la réponse'; }, 2500);
          listenBtn.disabled = false;
          return;
        }
        var res = await fetch('/api/voice/synthesize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
          body: JSON.stringify({ text: text }),
        });
        if (!res.ok) throw new Error('TTS indisponible');
        var blob = await res.blob();
        currentAudio = new Audio(URL.createObjectURL(blob));
        currentAudio.addEventListener('ended', function () {
          stopBtn.classList.remove('show');
          listenBtn.textContent = '🔊 Écouter la réponse';
        });
        currentAudio.play();
        listenBtn.textContent = '🔊 Écouter la réponse';
        stopBtn.classList.add('show');
      } catch (e) {
        listenBtn.textContent = 'Audio indisponible';
        setTimeout(function () { listenBtn.textContent = '🔊 Écouter la réponse'; }, 2500);
      } finally {
        listenBtn.disabled = false;
      }
    });

    async function ask() {
      var question = input.value.trim();
      if (!question) return;

      stopAudio();
      status.textContent = '';
      answerBox.classList.remove('show');
      showAction(null);
      setSubmitting(true);

      try {
        var token = await getAuthToken();
        if (!token) {
          answerText.textContent = 'Connectez-vous pour utiliser l\'assistant IA.';
          answerBox.classList.add('show');
          sourcesEl.textContent = '';
          var loginLink = document.createElement('a');
          loginLink.href = 'login.html?redirect=' + encodeURIComponent(window.location.pathname);
          loginLink.textContent = 'Se connecter →';
          loginLink.style.cssText = 'display:inline-block;margin-top:8px;color:#B8862A;font-weight:600;text-decoration:none;';
          answerBox.appendChild(loginLink);
          return;
        }

        var res = await fetch('/api/assistant', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
          body: JSON.stringify({ message: question }),
        });

        var data = await res.json();

        if (!res.ok) {
          if (data.code === 'AUTH_REQUIRED') {
            answerText.textContent = 'Votre session a expiré. Reconnectez-vous pour continuer.';
          } else {
            answerText.textContent = data.error || 'Réponse indisponible pour le moment.';
          }
          answerBox.classList.add('show');
          return;
        }

        answerText.textContent = data.answer || 'Réponse indisponible pour le moment.';
        showAction(data.action);

        if (data.sources && data.sources.length) {
          sourcesEl.textContent = 'Sources : ' + data.sources
            .map(function (s) { return s.titre; })
            .join(' · ');
        } else {
          sourcesEl.textContent = '';
        }

        answerBox.classList.add('show');
      } catch (e) {
        answerText.textContent = "L'assistant n'a pas pu répondre pour le moment. Réessayez dans un instant.";
        answerBox.classList.add('show');
      } finally {
        setSubmitting(false);
        body.scrollTop = body.scrollHeight;
      }
    }

    sendBtn.addEventListener('click', ask);
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        ask();
      }
    });
  }

  function init() {
    injectStyle();
    buildWidget();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
