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
  { slug: 'guide_des_investissements', path: '/guide_des_investissements.html', minPlan: 'gratuit', title: 'Guide des IDE', description: 'Investir au Maroc en tant qu\'étranger (IDE), cadre général, secteurs, démarches de l\'investisseur' },
  { slug: 'architecture_de_projets', path: '/architecture_de_projets.html', minPlan: 'gratuit', title: 'Manuel opérationnel de l\'investisseur', description: 'Étapes concrètes d\'un projet d\'investissement, de l\'idée à l\'exploitation' },
  { slug: 'Etude_de_projets', path: '/Etude_de_projets.html', minPlan: 'gratuit', title: 'Étude de projet', description: 'Lancer l\'étude de son projet, fiche projet, demande d\'étude de faisabilité' },
  { slug: 'formes_juridiques', path: '/formes_juridiques.html', minPlan: 'gratuit', title: 'Choisir sa forme juridique', description: 'SARL, SA, SAS, SARL AU, auto-entrepreneur : capital, associés, choix de la forme de société' },
  { slug: 'guide_de_creation', path: '/guide_de_creation.html', minPlan: 'gratuit', title: 'Création d\'entreprise — étapes CRI', description: 'Créer une société au Maroc : OMPIC, statuts, RC, IF, CNSS, CRI, délais' },
  { slug: 'tracker_cri', path: '/tracker_cri.html', minPlan: 'gratuit', title: 'Tracker CRI', description: 'Suivi d\'un dossier déposé au Centre Régional d\'Investissement' },
  { slug: 'charte_investissements', path: '/charte_investissements.html', minPlan: 'gratuit', title: 'Charte de l\'investissement & levier financier', description: 'Charte de l\'investissement, primes de l\'État, convention d\'investissement, montage financier' },
  { slug: 'stopgo', path: '/stopgo.html', minPlan: 'gratuit', title: 'Stop/Go — éligibilité Charte', description: 'Vérifier si son projet est éligible aux primes de la Charte de l\'investissement' },
  { slug: 'primes_et_financements', path: '/primes_et_financements.html', minPlan: 'gratuit', title: 'Primes & financements', description: 'Subventions, aides, Tamwilcom/CCG, Maroc PME, fonds Hassan II, MDM Invest, financement bancaire' },
  { slug: 'zones_economiques', path: '/zones_economiques.html', minPlan: 'gratuit', title: 'Zones économiques', description: 'Zones d\'accélération industrielle, zones franches, CFC, Tanger Med, avantages par zone' },
  { slug: 'simulateur_fiscal', path: '/simulateur_fiscal.html', minPlan: 'gratuit', title: 'Simulateur fiscal CGI 2026', description: 'Calcul de l\'IS, de l\'IR, impôt sur les bénéfices, fiscalité de l\'entreprise' },
  { slug: 'simulateur_tva_avance', path: '/simulateur_tva_avance.html', minPlan: 'gratuit', title: 'Simulateur TVA', description: 'Calcul de la TVA, taux, déductions, exonérations, crédit de TVA' },
  { slug: 'simulateur_charges_sociales', path: '/simulateur_charges_sociales.html', minPlan: 'gratuit', title: 'Simulateur CNSS & paie', description: 'Charges sociales, cotisations CNSS, AMO, salaire net / brut, coût employeur' },
  { slug: 'simulateur_tnb', path: '/simulateur_tnb.html', minPlan: 'pro', title: 'Simulateur TNB / taxe foncière', description: 'Taxe sur les terrains non bâtis, taxe d\'habitation, taxe de services communaux' },
  { slug: 'code_des_impots', path: '/code_des_impots.html', minPlan: 'gratuit', title: 'Code général des impôts (recherche)', description: 'Rechercher un article du CGI, texte de loi fiscale, circulaires DGI' },
  { slug: 'alertes-fiscales', path: '/alertes-fiscales.html', minPlan: 'gratuit', title: 'Alertes fiscales', description: 'Échéances fiscales, déclarations à faire, nouveautés de la loi de finances' },
  { slug: 'couts_installation', path: '/couts_installation.html', minPlan: 'gratuit', title: 'Coûts d\'installation', description: 'Estimer le budget de démarrage, coûts de création, loyers, frais d\'installation' },
  { slug: 'carte-des-services', path: '/carte-des-services.html', minPlan: 'gratuit', title: 'Carte des six services', description: 'Recherche immobilière, constitution de la société, autorisations, dossiers de primes et de crédit, importations, comptes en douane et logistique ; demande de devis.' },
  { slug: 'etude-equipement-hotelier', path: '/etude-equipement-hotelier.html', minPlan: 'gratuit', title: 'Commander une étude d\'équipement hôtelier', description: 'Formulaire de commande : étude du mobilier, de la cuisine, du linge et des installations d\'un hôtel 3, 4 ou 5 étoiles, création ou rénovation' },
  { slug: 'etude-unite-industrielle', path: '/etude-unite-industrielle.html', minPlan: 'gratuit', title: 'Demander une étude d\'unité industrielle', description: 'Formulaire de demande : usine, atelier, nouvelle ligne ou extension ; terrain, bâtiment, machines, énergie, autorisations, financement' },
  { slug: 'van_et_tri', path: '/van_et_tri.html', minPlan: 'pro', title: 'Ingénierie financière — VAN & TRI', description: 'Calcul de la VAN, du TRI, délai de récupération, rentabilité d\'un projet' },
  { slug: 'business_plans_et_bilans', path: '/business_plans_et_bilans.html', minPlan: 'gratuit', title: 'Business plan & bilan financier', description: 'Construire un business plan, prévisionnel, bilan, compte de résultat' },
  { slug: 'regime_de_change', path: '/regime_de_change.html', minPlan: 'gratuit', title: 'Régime de change (IGOC 2026)', description: 'Office des changes, transfert de fonds, rapatriement des dividendes, comptes en devises, investissement en devises' },
  { slug: 'systeme_bancaire', path: '/systeme_bancaire.html', minPlan: 'gratuit', title: 'Système bancaire marocain', description: 'Banques, ouverture de compte, crédit, garanties bancaires' },
  { slug: 'reglementation_urbanisme', path: '/reglementation_urbanisme.html', minPlan: 'gratuit', title: 'Urbanisme & construction', description: 'Permis de construire, autorisation de lotir, règlement d\'urbanisme, normes de construction' },
  { slug: 'gis_foncier', path: '/gis_foncier.html', minPlan: 'pro', title: 'GIS foncier ZAI', description: 'Trouver un terrain ou un lot industriel, foncier disponible, carte des zones' },
  { slug: 'acceptabilite_environnementale', path: '/acceptabilite_environnementale.html', minPlan: 'gratuit', title: 'Acceptabilité environnementale', description: 'Étude d\'impact environnemental, autorisations environnementales, notice d\'impact' },
  { slug: 'scoring_esg_rse', path: '/scoring_esg_rse.html', minPlan: 'pro', title: 'Scoring ESG / RSE', description: 'Évaluer la performance ESG, RSE, durabilité d\'un projet' },
  { slug: 'options_contractuelles', path: '/options_contractuelles.html', minPlan: 'pro', title: 'Sélecteur de contrat', description: 'Modèles de contrats, bail commercial, pacte d\'associés, contrats commerciaux' },
  { slug: 'guide_annexes_protection_ip', path: '/guide_annexes_protection_ip.html', minPlan: 'gratuit', title: 'Protection de la propriété intellectuelle', description: 'Dépôt de marque, brevet, OMPIC, protection de la propriété industrielle' },
  { slug: 'doc-generator', path: '/doc-generator.html', minPlan: 'gratuit', title: 'Suite documentaire', description: 'Générer des documents, statuts, lettres, modèles administratifs' },
  { slug: 'live_data_invest', path: '/live_data_invest.html', minPlan: 'premium', title: 'Données macro & référence', description: 'Indicateurs économiques, inflation, taux directeur, données macroéconomiques du Maroc' },
  { slug: 'rapports_b2b', path: '/rapports_b2b.html', minPlan: 'premium', title: 'Rapports sectoriels & annuaire B2B', description: 'Études sectorielles, analyse de marché, annuaire d\'entreprises, partenaires B2B' },
  { slug: 'mondoscope', path: '/mondoscope.html', minPlan: 'gratuit', title: 'Global MondoScope', description: 'Veille stratégique internationale, géopolitique, tendances mondiales' },
  { slug: 'cockpit_management', path: '/cockpit_management.html', minPlan: 'pro', title: 'Cockpit de management', description: 'Pilotage de l\'entreprise, tableaux de bord, indicateurs de gestion' },
  { slug: 'lean_six_sigma_tools', path: '/lean_six_sigma_tools.html', minPlan: 'gratuit', title: 'Lean Six Sigma', description: 'Amélioration continue, qualité, DMAIC, outils Lean' },
  { slug: 'agent_ia_conseil', path: '/agent_ia_conseil.html', minPlan: 'premium', title: 'InvestPilot — agent IA conseil', description: 'Analyse complète d\'un projet par l\'agent IA, veille réglementaire, rédaction de business plan' },
  { slug: 'dashboard_projets', path: '/dashboard_projets.html', minPlan: 'premium', title: 'Mon projet d\'investissement', description: 'Suivre et gérer son propre projet, tableau de bord projet' },
  { slug: 'parcours_communaute', path: '/parcours_communaute.html', minPlan: 'premium', title: 'Parcours investisseur', description: '8 parcours sectoriels guidés, étape par étape' },
  { slug: 'mapping_portal', path: '/mapping_portal.html', minPlan: 'gratuit', title: 'Portail — tous les modules', description: 'Vue d\'ensemble de tous les outils de la plateforme' },
  { slug: 'abonnements', path: '/abonnements', minPlan: 'gratuit', title: 'Abonnements & tarifs', description: 'Prix, plans Pro et Premium, nombre de messages IA, essai, facturation' },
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
