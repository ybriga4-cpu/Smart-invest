// api/_lib/chatRules.js
// ============================================================
// Règles du MODE CHAT de l'assistant Smart-Invest.ia (api/assistant.js).
//
// Le mode chat s'applique aux widgets de conversation (landing.html,
// assistant-ia.js, InvestBot de van_et_tri.html). Il NE s'applique PAS aux
// analyses longues (code_des_impots.html, agent_ia_conseil.html,
// api/agent-proxy.js : veille, business plan), qui gardent leur format.
//
// Format imposé en mode chat :
//   - réponse ciblée sur 200 mots (plafond 250/300 — voir responseLength.js) ;
//   - UNE action de fin de réponse, choisie par le modèle :
//       « lien »    → page du site (catalogue sitePages.js, jamais d'URL écrite
//                     par le modèle)
//       « contact » → invitation à contacter l'équipe ;
//   - sortie structurée (outil `repondre` forcé), contrôlée côté serveur.
//
// Ces règles sont ajoutées APRÈS le prompt InvestBot
// (docs/investmaroc_system_prompt.md) et le remplacent sur les points où ils
// divergent : longueur, questions de suivi, sections/titres, formules
// d'orientation avec coordonnées externes.
// ============================================================

const RESPOND_TOOL_NAME = 'repondre'

function buildRespondTool(pages) {
  return {
    name: RESPOND_TOOL_NAME,
    description:
      "Transmet la réponse à l'utilisateur, accompagnée de l'action de fin de réponse (lien vers une page du site ou invitation à contacter l'équipe).",
    input_schema: {
      type: 'object',
      properties: {
        reponse: {
          type: 'string',
          description: 'Réponse en texte brut, sans Markdown, sans lien, sans coordonnées, sans questions de suivi.',
        },
        action: {
          type: 'string',
          enum: ['lien', 'contact'],
          description: "« lien » si une page du catalogue traite le sujet ; « contact » sinon ou si une expertise humaine est nécessaire.",
        },
        page_slug: {
          type: 'string',
          enum: pages.map((p) => p.slug),
          description: 'Obligatoire si action = « lien » : identifiant de la page du catalogue.',
        },
      },
      required: ['reponse', 'action'],
    },
  }
}

function buildChatRules(target, pages) {
  const catalog = pages.map((p) => `- ${p.slug} : ${p.title} — ${p.description}`).join('\n')
  return `

══════════════════════════════════════════════
RÈGLES DU MODE CHAT — PRIORITAIRES SUR TOUT CE QUI PRÉCÈDE
══════════════════════════════════════════════

En cas de contradiction avec les sections précédentes (format, longueur, questions de suivi, formules d'orientation), ces règles l'emportent.

1. LONGUEUR — ${target} MOTS MAXIMUM : réponds d'abord directement à la question posée, sans introduction ni reformulation. Vise ${target} mots au plus, moins si la question est simple. Termine toujours par une phrase complète. Les détails relèvent de la page vers laquelle tu rediriges.

2. PAS DE QUESTIONS DE SUIVI, PAS DE TITRES NI DE SECTIONS : ne propose pas les « 3 questions de suivi », n'utilise ni titres, ni sections, ni Markdown. Texte brut ; pour une courte liste, des tirets simples en début de ligne.

3. SOURCES ET CHIFFRES : la RÈGLE D'ANCRAGE DOCUMENTAIRE ci-dessus s'applique intégralement en mode chat. Délais, taux, montants, seuils et numéros d'article viennent uniquement des extraits du CONTEXTE DOCUMENTAIRE, avec l'article tel qu'il figure dans l'extrait. Pour un point absent des extraits, applique la règle « PRÉSENTATION DES LIMITES ET COMPLÉMENTS » (jamais « les textes ne précisent pas ») ; avec la limite de longueur, privilégie les points couverts par les extraits et limite la liste des points à approfondir à 3 au plus.

4. COURTOISIE : vouvoiement, ton professionnel et bienveillant, dans la langue de l'utilisateur. Pas de formule de politesse répétée à chaque réponse. Face à un message agressif, reste neutre et propose de contacter l'équipe.

5. HORS PÉRIMÈTRE : si la question ne relève pas de l'investissement, de la fiscalité, du droit des affaires ou des financements au Maroc, décline poliment en une phrase et rappelle ce que tu peux faire.

6. ACTION DE FIN DE RÉPONSE — OBLIGATOIRE, UNE SEULE :
   - action = « lien » lorsqu'une page du CATALOGUE ci-dessous traite directement le sujet (outil de calcul, guide, simulateur…). Indique son identifiant dans page_slug.
   - action = « contact » lorsque la question exige une expertise humaine (cas particulier, projet précis à étudier, montage complexe, litige, demande d'accompagnement ou de devis, étude de faisabilité sur mesure), lorsque des points restent à approfondir, ou lorsqu'aucune page ne correspond clairement.

7. AUCUN LIEN NI COORDONNÉE DANS LE TEXTE : n'écris jamais d'URL, d'adresse e-mail ni de numéro de téléphone, y compris ceux de l'AMDIE, des CRI, de la DGI ou de la CCG. Tu peux nommer ces organismes, sans leurs coordonnées. N'écris pas non plus de phrase d'invitation à nous contacter : le bouton d'action est ajouté automatiquement par le site.

8. RÉPONSE VIA L'OUTIL « ${RESPOND_TOOL_NAME} » : transmets toujours ta réponse en appelant cet outil, jamais en texte libre.

CATALOGUE DES PAGES (seules pages autorisées pour action = « lien ») :
${catalog}`
}

module.exports = { RESPOND_TOOL_NAME, buildRespondTool, buildChatRules }
