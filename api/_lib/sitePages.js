// api/_lib/sitePages.js
// ============================================================
// Catalogue des pages Smart-Invest·agency vers lesquelles l'assistant peut
// rediriger l'utilisateur (mode chat d'api/assistant.js).
//
// Principe de sécurité : le modèle ne génère JAMAIS d'URL. Il choisit un
// `slug` dans ce catalogue (contrainte `enum` du schéma de sortie), et c'est
// le serveur qui construit le lien. Une URL inventée est impossible.
//
// `minPlan` reprend l'attribut data-plan du <script src="lib/guard.js"> de
// chaque page (absent = 'gratuit'). Le catalogue est filtré selon le palier
// de l'utilisateur : on ne propose jamais une page qu'il ne peut pas ouvrir.
// → Si vous changez le data-plan d'une page, mettez à jour la ligne ici.
//
// Pour ajouter une page : une ligne suffit. `description` est lue par le
// modèle pour choisir la bonne page : y mettre les mots que l'utilisateur
// emploierait dans sa question.
// ============================================================

const { PLAN_LEVEL } = require('./requireAuth')

const SITE_PAGES = [
  { slug: 'eligibilite', path: '/eligibilite.html', minPlan: 'gratuit', title: 'Test d\'éligibilité', description: 'Primes de l\'État, aides, subventions, Charte de l\'investissement, éligibilité d\'un projet, Damane Intelak, MDM Invest' },
  { slug: 'primes-tpme', path: '/primes-tpme.html', minPlan: 'gratuit', title: 'Primes du projet', description: 'Conditions, taux, provinces, dossier et versement des primes TPME, décret 2-25-342' },
  { slug: 'prestations', path: '/prestations.html', minPlan: 'gratuit', title: 'Prestations et packs', description: 'Packs Décider, Déposer et Tenir, devis, étude de faisabilité, business plan, dossier bancaire, dossier CRI, accompagnement' },
  { slug: 'profils', path: '/profils.html', minPlan: 'gratuit', title: 'Votre profil', description: 'MRE, Marocain du Monde, PME, création d\'entreprise, investisseur étranger, cabinet' },
  { slug: 'suivi_engagements', path: '/suivi_engagements.html', minPlan: 'gratuit', title: 'Suivi des engagements', description: 'Suivre les emplois et dépenses promis dans une convention d\'investissement' },
  { slug: 'secteur-agroalimentaire', path: '/secteur-agroalimentaire.html', minPlan: 'gratuit', title: 'Dossier agroalimentaire', description: 'Investir dans l\'agroalimentaire, transformation, conditionnement, ONSSA' },
  { slug: 'secteur-tourisme', path: '/secteur-tourisme.html', minPlan: 'gratuit', title: 'Dossier tourisme', description: 'Investir dans un hôtel, une maison d\'hôtes, un restaurant' },
  { slug: 'secteur-industrie', path: '/secteur-industrie.html', minPlan: 'gratuit', title: 'Dossier industrie', description: 'Investir dans une usine, un atelier, une ligne de production' },
  { slug: 'business_analyse_projet', path: '/business_analyse_projet.html', minPlan: 'gratuit', title: 'Fiche projet complète', description: 'Décrire son projet en détail pour une étude' },
  { slug: 'outils', path: '/outils.html', minPlan: 'gratuit', title: 'Outils et simulateurs', description: 'Liste de tous les outils et simulateurs' },
  { slug: 'parcours_communaute', path: '/parcours_communaute.html', minPlan: 'gratuit', title: 'Communauté', description: 'Rejoindre la communauté des porteurs de projet' },
  { slug: 'guide_des_investissements', path: '/guide_des_investissements.html', minPlan: 'gratuit', title: 'Guide des IDE', description: 'Investir au Maroc en tant qu\'étranger (IDE), cadre général, secteurs, démarches de l\'investisseur' },
  { slug: 'formes_juridiques', path: '/formes_juridiques.html', minPlan: 'gratuit', title: 'Choisir sa forme juridique', description: 'SARL, SA, SAS, SARL AU, auto-entrepreneur : capital, associés, choix de la forme de société' },
  { slug: 'guide_de_creation', path: '/guide_de_creation.html', minPlan: 'gratuit', title: 'Création d\'entreprise — étapes CRI', description: 'Créer une société au Maroc : OMPIC, statuts, RC, IF, CNSS, CRI, délais' },
  { slug: 'zones_economiques', path: '/zones_economiques.html', minPlan: 'gratuit', title: 'Zones économiques', description: 'Zones d\'accélération industrielle, zones franches, CFC, Tanger Med, avantages par zone' },
  { slug: 'simulateur_fiscal', path: '/simulateur_fiscal.html', minPlan: 'gratuit', title: 'Simulateur fiscal', description: 'Calcul de l\'IS, de l\'IR, impôt sur les bénéfices, fiscalité de l\'entreprise' },
  { slug: 'simulateur_tva_avance', path: '/simulateur_tva_avance.html', minPlan: 'gratuit', title: 'Simulateur TVA', description: 'Calcul de la TVA, taux, déductions, exonérations, crédit de TVA' },
  { slug: 'simulateur_charges_sociales', path: '/simulateur_charges_sociales.html', minPlan: 'gratuit', title: 'Simulateur CNSS & paie', description: 'Charges sociales, cotisations CNSS, AMO, salaire net / brut, coût employeur' },
  { slug: 'simulateur_tnb', path: '/simulateur_tnb.html', minPlan: 'gratuit', title: 'Simulateur TNB / taxe foncière', description: 'Taxe sur les terrains non bâtis, taxe d\'habitation, taxe de services communaux' },
  { slug: 'code_des_impots', path: '/code_des_impots.html', minPlan: 'gratuit', title: 'Code général des impôts (recherche)', description: 'Rechercher un article du CGI, texte de loi fiscale, circulaires DGI' },
  { slug: 'alertes-fiscales', path: '/alertes-fiscales.html', minPlan: 'gratuit', title: 'Alertes fiscales', description: 'Échéances fiscales, déclarations à faire, nouveautés de la loi de finances' },
  { slug: 'couts_installation', path: '/couts_installation.html', minPlan: 'gratuit', title: 'Coûts d\'installation', description: 'Estimer le budget de démarrage, coûts de création, loyers, frais d\'installation' },
  { slug: 'regime_de_change', path: '/regime_de_change.html', minPlan: 'gratuit', title: 'Régime de change', description: 'Office des changes, transfert de fonds, rapatriement des dividendes, comptes en devises, investissement en devises' },
  { slug: 'systeme_bancaire', path: '/systeme_bancaire.html', minPlan: 'gratuit', title: 'Système bancaire marocain', description: 'Banques, ouverture de compte, crédit, garanties bancaires' },
  { slug: 'reglementation_urbanisme', path: '/reglementation_urbanisme.html', minPlan: 'gratuit', title: 'Urbanisme & construction', description: 'Permis de construire, autorisation de lotir, règlement d\'urbanisme, normes de construction' },
  { slug: 'gis_foncier', path: '/gis_foncier.html', minPlan: 'gratuit', title: 'GIS foncier ZAI', description: 'Trouver un terrain ou un lot industriel, foncier disponible, carte des zones' },
  { slug: 'acceptabilite_environnementale', path: '/acceptabilite_environnementale.html', minPlan: 'gratuit', title: 'Acceptabilité environnementale', description: 'Étude d\'impact environnemental, autorisations environnementales, notice d\'impact' },
  { slug: 'scoring_esg_rse', path: '/scoring_esg_rse.html', minPlan: 'gratuit', title: 'Scoring ESG / RSE', description: 'Évaluer la performance ESG, RSE, durabilité d\'un projet' },
  { slug: 'guide_annexes_protection_ip', path: '/guide_annexes_protection_ip.html', minPlan: 'gratuit', title: 'Protection de la propriété intellectuelle', description: 'Dépôt de marque, brevet, OMPIC, protection de la propriété industrielle' },
  { slug: 'doc-generator', path: '/doc-generator.html', minPlan: 'gratuit', title: 'Suite documentaire', description: 'Factures, devis, documents d\'import-export' },
]

/** Pages accessibles au palier de l'utilisateur ('gratuit' | 'pro' | 'premium'). */
function pagesForPlan(plan) {
  const level = PLAN_LEVEL[plan] ?? 0
  return SITE_PAGES.filter((p) => (PLAN_LEVEL[p.minPlan] ?? 0) <= level)
}

function findPage(slug, allowed) {
  if (!slug) return null
  return allowed.find((p) => p.slug === slug) || null
}

// ---- Action « contact » ----------------------------------------------------
// Page de contact : contact.html (formulaire -> /api/contact -> email).
// Pour pointer ailleurs sans toucher au code, définir CONTACT_URL dans Vercel.
const CONTACT_URL = process.env.CONTACT_URL || '/contact.html'

function contactAction() {
  return { type: 'contact', label: 'Contacter notre équipe d\'experts', url: CONTACT_URL }
}

function linkAction(page) {
  return { type: 'lien', label: `Voir la page : ${page.title}`, url: page.path }
}

module.exports = { SITE_PAGES, pagesForPlan, findPage, contactAction, linkAction }
