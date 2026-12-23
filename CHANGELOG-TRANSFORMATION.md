# Journal des changements

## Refonte de décembre (branche `refonte-decembre`)
- Offre unique : le dossier d'investissement, en quatre prestations à prix affiché. Abonnements retirés.
- Nouvelles pages : accueil, test d'éligibilité, primes du projet, prestations, outils par profil, à propos, trois secteurs, suivi des engagements.
- Trois packs : Décider, Déposer, Tenir. Chaque outil mène à l'un d'eux.
- Assistant ouvert sans compte, avec limites. **Exécuter `supabase/migrations/20261223_assistant_questions.sql` avant la mise en ligne.**
- Pages retirées : MondoScope, Données live, InvestPilot, InvestBot, portail, onboarding, ancienne page d'accueil. Redirections dans `vercel.json`.
- Outils internes réservés à l'équipe. Outils publics remis en clair et lisibles sur téléphone.
- Corrections : impôt sur les sociétés, dividendes, zones, SMIG, calendrier fiscal (figé au 8 mai), prévisionnel.

---

# Transformation commerciale — étapes précédentes

Base : dépôt `ybriga4-cpu/Smart-invest`, branche `main`, commit `92f1d54`. Changements validés par lecture du code et contrôle syntaxique JS ; **non testés en ligne** (voir « À tester avant mise en production »).

## Étape 1 — Hygiène du dépôt
- 50 fichiers `.bak` retirés du suivi ; `*.bak` ajouté à `.gitignore`.

## Étape 2 — Garde d'accès rendu effectif
- **Constat** : les 11 pages Pro/Premium appelaient `lib/guard.js` sans charger `lib/config.js`. `auth.js` échouait (« SUPABASE_URL manquants ») et le garde ne redirigeait jamais : les modules payants étaient ouverts à tous.
- `lib/config.js` ajouté avant `auth.js` sur ces 11 pages.
- Garde Pro ajouté sur `charte_investissements`, `doc-generator`, `architecture_de_projets`, `lean_six_sigma_tools`, `business_plans_et_bilans` (annoncés Pro, sans aucune protection).
- `IM_MODULES` (lib/config.js) complété.

## Étape 3 — Cohérence du site
- **34 modules** partout (landing, abonnements, dossier, portail) ; pôles = portail (mêmes 34 pages). Ancien affichage : 22, 28, 31 ou 38.
- Pôles : Explorer 15, Structurer 10, Piloter 9. Ajout dans les pôles de 5 modules qui n'y figuraient pas (assistant, guide IDE, TVA avancée, CNSS & paie, business plan).
- `pricing.html` (inexistant, doublon d'`abonnements.html`) et 3 modules fantômes du portail (comptabilité, RH, réglementation tourisme) retirés.
- Tarifs alignés sur la page Abonnements : Pro 500 MAD/mois (5 000/an), Premium 990 MAD/mois (9 900/an). Corrigés : portail, login, dashboard. Plan « Enterprise » renommé Premium.
- Simulateur TNB affiché Pro (comme son garde réel).
- Pastilles d'accès et pieds de cartes du portail recalculés depuis le niveau d'accès réel.
- Description du générateur de documents corrigée (documents import/export, pas statuts/NDA).

## Étape 4 — Rapports IA
- `rapports_b2b.html` appelait `/.netlify/functions/claude-proxy` (inexistant sur Vercel) avec la clé Anthropic saisie par le visiteur. Désormais : `POST /api/assistant` avec le jeton de session. Champ de clé et libellé « Claude Sonnet 4 » retirés.
- Quotas par plan lus côté navigateur : Gratuit 3, Pro 20, Premium illimité. Page accessible à tout compte connecté (comme annoncé dans la grille tarifaire).
- Portail : mentions « Clé API requise » remplacées.

## Étape 5 — Offre de services
- `assets/data/referentiel.json` : profils, secteurs, plans, étapes, packs.
- `prestations.html` : trois packs (Éligibilité, Faisabilité, Pilotage projet) et formulaire de demande vers `/api/contact` (consentement, anti-robot, anti-abus déjà gérés). **Prix non publiés** : `prix_mad: null` affiche « Tarif communiqué sur demande ». Renseigner un nombre dans le référentiel pour afficher un prix.
- Lien « Prestations » ajouté au menu (landing, dossier, business analyse). README réécrit.

## À tester avant mise en production
1. Compte Gratuit : ouvrir un module Pro → redirection vers Abonnements. Compte Pro : accès OK. Essai de 14 jours : accès OK puis retombée à Gratuit.
2. `rapports_b2b` : génération d'un rapport avec un compte Gratuit (quota 3). Vérifier que le texte renvoyé est du HTML exploitable (la route ajoute une consigne « pas de Markdown »).
3. `prestations.html` : envoi d'une demande, réception de l'e-mail, réponse du anti-robot.
4. Pages Pro : vérifier l'absence d'erreur console au chargement (ordre config → auth → guard).

## Points non traités, à décider
- **Références légales** (Charte 2022/2023, loi 03-22, dahir, CGI 2024/2026, « 296 » ou « 750 » articles) : non modifiées, à valider avec votre juridique.
- **Statistiques de communauté** (parcours_communaute) : non modifiées, à vérifier.
- **Quotas côté serveur** : ceux de `rapports_b2b` ne sont contrôlés que dans le navigateur.
- **Sécurité** : dépôt public ; vérifier les règles RLS Supabase. Aucune clé secrète détectée dans les fichiers actuels (la clé `anon` est publique par conception). Contrôler aussi l'historique git.
- `Icon.ico` est référencé par plusieurs pages mais exclu par `.gitignore` : à ajouter au dépôt.
- Secteurs : onboarding (12), primes (15) et rapports (8) utilisent encore leurs propres listes ; le référentiel en fixe 8 + « Autre ».
- Mini-diagnostic unifié et paiement en ligne : phase suivante.

## Lot 1 — Mini-diagnostic unifié (branche feat/mini-diagnostic)
- `diagnostic.html` : 9 questions, une par écran (profil, secteur, montant, 6 points de maturité). Score sur 100, étape, points à sécuriser, pack recommandé et outils adaptés. Règle de recommandation : régime fiscal non identifié → Éligibilité ; pas de chiffrage → Faisabilité ; forme juridique ou autorisations non arrêtées → Dossier ; sinon → pilotage.
- `lib/referentiel.js` : lecture du référentiel unique (valeurs de secours uniquement ici). `prestations.html` s'en sert, préremplit pack/profil/secteur/montant depuis le diagnostic et le joint à la demande.
- Lien « Diagnostic personnalisé » sous le scanner de la landing (le scanner existant est conservé).

## Lot 2 — Suivi des demandes (branche feat/suivi-demandes)
- Table `public.demandes` créée dans Supabase (RLS sans politique, aucun droit pour anon/authenticated). Référence `SI-AAAA-00001`.
- `api/contact.js` enregistre les demandes de prestation avant l'envoi de l'e-mail (la demande n'est jamais perdue si l'e-mail échoue ; l'e-mail part même si la base est indisponible) et renvoie la référence. **Correctif** : il lisait `SMTP_USER/SMTP_PASS`, absentes de Vercel ; repli sur `GMAIL_USER/GMAIL_APP_PASSWORD` et `MAIL_TO`.
- `api/send-fiche.js` enregistre aussi les fiches Business analyse (même référence BA-…), sans jamais bloquer l'envoi.
- `api/demandes.js` + `admin/demandes.html` : liste filtrable, détail, statut, prix, dates, notes, historique, export CSV. Accès serveur par `ADMIN_EMAILS`.
- Constat : les pages `admin/index.html` et `admin/db.html` s'appuient sur un contournement « OWNER » côté navigateur, qui ne protège rien. À remplacer par un contrôle serveur.
