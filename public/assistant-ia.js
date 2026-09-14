/**
 * Smart-Invest.ia — Widget Assistant IA (réutilisable sur toute page statique)
 * ────────────────────────────────────────────────────────────────────
 * Appelle /api/assistant (analyse de la question → recherche RAG dans
 * chunks_juridiques/sources_juridiques → réponse Claude sourcée). Pas de
 * nouveau backend : réutilise le pipeline déjà construit pour ce site.
 *
 * Utilisation : ajouter juste avant </body> de n'importe quelle page :
 *   <script src="/assistant-ia.js"></script>
 *
 * Styles injectés sous des classes préfixées "sia-" pour ne jamais entrer
 * en collision avec le CSS propre à chaque page.
 */
(function () {
  'use strict';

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
    .sia-sources { font-size: 11px; color: #6A6A60; margin-top: 6px; }
    .sia-status { font-size: 11px; color: #6A6A60; margin-bottom: 8px; min-height: 14px; }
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
    .sia-listen {
      display: block; margin-top: 10px; background: none; border: 1px solid rgba(150,105,15,.3);
      color: #96690F; border-radius: 6px; padding: 6px 12px; font-size: 12px; cursor: pointer;
    }
    .sia-listen:hover { background: #FBF3DE; }
    .sia-listen:disabled { opacity: .5; cursor: default; }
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
    var status = el('div', 'sia-status');
    var answer = el('p', null, "Posez une question sur la fiscalité, la Charte de l'investissement ou la réglementation au Maroc — je consulte la base documentaire du site avant de répondre.");
    body.appendChild(status);
    body.appendChild(answer);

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

    function setLoading(loading) {
      sendBtn.disabled = loading;
      sendBtn.textContent = loading ? '…' : 'Envoyer';
    }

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
        status.textContent = '';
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
    }

    function addListenButton(text) {
      var listenBtn = el('button', 'sia-listen', '🔊 Écouter la réponse');
      listenBtn.type = 'button';
      listenBtn.addEventListener('click', async function () {
        stopAudio();
        listenBtn.disabled = true;
        listenBtn.textContent = '⏳ Synthèse…';
        try {
          var res = await fetch('/api/voice/synthesize', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: text }),
          });
          if (!res.ok) throw new Error('TTS indisponible');
          var blob = await res.blob();
          currentAudio = new Audio(URL.createObjectURL(blob));
          currentAudio.addEventListener('ended', function () {
            listenBtn.textContent = '🔊 Écouter la réponse';
          });
          currentAudio.play();
          listenBtn.textContent = '⏸️ En lecture…';
        } catch (e) {
          listenBtn.textContent = 'Audio indisponible';
          setTimeout(function () { listenBtn.textContent = '🔊 Écouter la réponse'; }, 2500);
        } finally {
          listenBtn.disabled = false;
        }
      });
      body.appendChild(listenBtn);
    }

    async function ask() {
      var question = input.value.trim();
      if (!question) return;

      stopAudio();
      status.textContent = '';
      answer.textContent = '';
      setLoading(true);

      try {
        var res = await fetch('/api/assistant', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: question }),
        });

        var data = await res.json();

        if (!res.ok) {
          answer.textContent = data.error || 'Réponse indisponible pour le moment.';
          return;
        }

        answer.textContent = data.answer || 'Réponse indisponible pour le moment.';

        if (data.sources && data.sources.length) {
          var src = document.createElement('div');
          src.className = 'sia-sources';
          src.textContent = 'Sources : ' + data.sources
            .map(function (s) { return s.titre; })
            .join(' · ');
          body.appendChild(src);
        }

        if (data.answer) addListenButton(data.answer);
      } catch (e) {
        answer.textContent = "L'assistant n'a pas pu répondre pour le moment. Réessayez dans un instant.";
      } finally {
        setLoading(false);
        input.value = '';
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
