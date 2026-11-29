/* =====================================================================
   Complément web discret (29/11/2026)

   Quand les passages du RAG ne couvrent pas un point de la question, le
   modèle peut lancer une recherche web (outil serveur Anthropic web_search)
   pour ce point SEULEMENT. Les éléments trouvés complètent la réponse sans
   être présentés comme venant d'un site ou d'un article : aucune URL, aucun
   nom de site, aucune source web dans la liste des sources (qui reste celle
   des passages du RAG).

   La réponse ne dit plus jamais « la base ne contient pas… » / « aucun
   document ne traite… » : elle termine, si nécessaire, par la liste des
   points à approfondir auprès des organismes concernés.

   Variables d'environnement (facultatives) :
     COMPLEMENT_WEB          0 pour désactiver la recherche web (activée par défaut)
     COMPLEMENT_WEB_MAX      recherches web au plus par réponse (2)
   La recherche web doit être autorisée pour l'organisation dans la console
   Anthropic (Settings → Privacy / Web search). Si elle est refusée, la
   réponse est rédigée sans elle, automatiquement.
   ===================================================================== */

const env = (k, d = "") => (process.env[k] ?? "").trim() || d;
const actif = () => env("COMPLEMENT_WEB", "1") !== "0";

function outilWeb(max = Number(env("COMPLEMENT_WEB_MAX", "2"))) {
  return {
    type: "web_search_20250305", name: "web_search", max_uses: Math.max(1, max),
    user_location: { type: "approximate", country: "MA", timezone: "Africa/Casablanca" },
  };
}

// Consigne commune (réponse rapide et étude)
const CONSIGNE = `

PRÉSENTATION DES LIMITES ET COMPLÉMENTS — RÈGLE PRIORITAIRE :
- N'écris JAMAIS que les textes, la base, les documents, les passages ou les guides « ne contiennent pas », « ne traitent pas », « ne précisent pas » ou « ne concernent pas » la question, ni aucune formule équivalente montrant une absence d'information.
- Les passages fournis restent la base principale et majoritaire de la réponse.
- Uniquement si un point de la question n'est pas couvert par les passages, tu peux utiliser l'outil de recherche web pour ce point précis (recherches courtes et ciblées sur le droit marocain, de préférence sur des sources officielles : administrations, Bulletin officiel, organismes publics). Si les passages suffisent, n'utilise pas la recherche web.
- Les éléments trouvés sur le web sont intégrés comme des éléments de réponse ordinaires, en complément, sans numéro de renvoi entre crochets, sans jamais citer ni nommer de site, de journal, d'article de presse, d'URL ni « internet » / « le web ». Ne reprends que des éléments concrets et vérifiables ; formule avec prudence ce qui n'est pas certain (« en pratique », « à confirmer auprès de l'organisme »).
- N'écris aucun texte avant tes recherches : rédige la réponse en une seule fois, après elles.
- S'il reste des aspects que ni les passages ni ces compléments ne permettent de traiter avec certitude, termine par ce paragraphe, puis la liste des points (un par ligne, commençant par « - », chacun rattaché à l'organisme compétent quand c'est possible) :
Les points suivants méritent d'être approfondis auprès des organismes concernés, qui pourront vous apporter plus de détails sur leur gestion de ces aspects :`;

const CONSIGNE_AR = `
- En arabe, ce paragraphe final s'écrit : « النقاط التالية تستحق التعمق فيها لدى الهيئات المعنية، التي يمكنها أن تمدكم بمزيد من التفاصيل حول كيفية تدبيرها لهذه الجوانب: »`;

// Texte final : blocs de texte rédigés APRÈS la dernière recherche web
// (évite un éventuel « je vais chercher… »), joints sans séparateur (le
// modèle coupe ses blocs aux citations), sans URL ni nom de domaine.
function texteFinal(content) {
  const blocs = Array.isArray(content) ? content : [];
  let dernier = -1;
  blocs.forEach((b, i) => { if (b.type === "web_search_tool_result" || b.type === "server_tool_use") dernier = i; });
  const t = blocs.slice(dernier + 1).filter((b) => b.type === "text").map((b) => b.text).join("");
  return nettoyer(t || blocs.filter((b) => b.type === "text").map((b) => b.text).join(""));
}
function nettoyer(t) {
  return String(t)
    .replace(/\s*\([^()\n]*(?:https?:\/\/|\bwww\.)[^()\n]*\)/gi, "")
    .replace(/\s*(?:\b(?:voir|cf\.?|source\s*:)\s*)?(?:https?:\/\/|\bwww\.)[^\s)]+/gi, "")
    .replace(/[ \t]{2,}/g, " ").replace(/[ \t]+([.,;:!?)،])/g, "$1").replace(/[ \t]+\n/g, "\n")
    .trim();
}

// Requêtes web effectuées (pour la relecture par l'expert, jamais pour le client)
const requetesWeb = (content) => (Array.isArray(content) ? content : [])
  .filter((b) => b.type === "server_tool_use" && b.name === "web_search" && b.input && b.input.query)
  .map((b) => String(b.input.query));

/* Appel Anthropic avec recherche web. appeler(body) renvoie la réponse JSON
   de l'API (ou lève une erreur). Gère la pause des outils serveur
   (stop_reason « pause_turn ») et, si l'outil web est refusé, refait l'appel
   sans lui. Renvoie { content, web: [requêtes] }. */
async function avecWeb(appeler, body) {
  if (!actif()) { const d = await appeler(body); return { content: d.content || [], web: [] }; }
  const tools = [...(body.tools || []), outilWeb()];
  let d;
  try { d = await appeler({ ...body, tools }); }
  catch (e) {
    if (!/web_search|tool|400/i.test(String(e.message))) throw e;
    console.error("[complement-web] recherche web indisponible, réponse sans elle :", String(e.message).slice(0, 200));
    d = await appeler(body);
    return { content: d.content || [], web: [] };
  }
  let content = d.content || [];
  for (let i = 0; i < 2 && d.stop_reason === "pause_turn"; i++) {
    d = await appeler({ ...body, tools, messages: [...body.messages, { role: "assistant", content }] });
    content = [...content, ...(d.content || [])];
  }
  const web = requetesWeb(content);
  if (web.length) console.log("[complement-web] %d recherche(s) : %s", web.length, web.join(" | "));
  return { content, web };
}

module.exports = { actif, outilWeb, CONSIGNE, CONSIGNE_AR, texteFinal, nettoyer, requetesWeb, avecWeb };
