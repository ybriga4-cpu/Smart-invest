# Smart-Invest·agency

Site d'une agence qui prépare des dossiers d'investissement au Maroc : test d'éligibilité, prestations, outils et simulateurs et suivi des engagements.

## Architecture

- **Front** : pages HTML statiques à la racine (aucun build). Page d'entrée : `landing.html` (servie à `/` par `serve.json`).
- **Hébergement** : Vercel (`vercel.json` : cron `/api/cron-article`, durée max des fonctions).
- **Fonctions serveur** : dossier `api/` (Node, déployées par Vercel) — assistant RAG (`api/assistant.js`), contact (`api/contact.js`), envoi de fiche, CGI, etc.
- **Authentification et base** : Supabase (Auth + tables, règles RLS). Clé publique `anon` dans `lib/config.js` (conçue pour être exposée ; la sécurité repose sur les règles RLS).
- **Pages publiques** : ouvertes à tous, sans abonnement. **Outils internes** : `lib/guard.js` avec `data-acces="equipe"` ; le serveur vérifie `ADMIN_EMAILS`.

## Où modifier quoi

- Menu, pied de page, WhatsApp, e-mail : `SITE` dans `lib/site-shell.js`.
- Prestations (contenu, délais) : `prestations.html`, les cartes de `landing.html` et le tableau de `primes-tpme.html`. Aucun prix n'est affiché : tout passe par un devis.
- Règles des primes (seuils, taux, provinces) : `lib/charte.js`, contrôlé par `tests/charte.test.js`.
- Taux et échéances fiscales : `fiscal-engine.js`.
- Style commun : `site.css` (nouvelles pages), `theme-cobalt.css` (outils).

## Variables d'environnement (Vercel)

`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `DATABASE_URL`, `GMAIL_USER`, `GMAIL_APP_PASSWORD`, `MAIL_TO` (ou `SMTP_*` / `CONTACT_TO` / `CONTACT_FROM`, qui priment s'ils existent), `RESEND_API_KEY`, `MAIL_FROM`, `LEREF_URL`, `LEREF_SECRET_KEY`, `ADMIN_EMAILS` (adresses autorisées sur le suivi des demandes, séparées par des virgules ; sans elle, personne n'a accès). Voir l'en-tête de chaque fichier `api/`. Ne jamais commiter de secret. Les variables ne sont définies qu'en Production : cocher « Preview » pour tester une branche.

## Conventions

- Fichiers `*.bak` exclus du suivi (`.gitignore`).
- Tout nouvel outil public : l'ajouter à `outils.html`, `sitemap.xml` et `api/_lib/sitePages.js`, avec `lib/site-shell.js` en `data-mode="outil"`.
- Une page supprimée garde une redirection dans `vercel.json`.

## Suivi des demandes

Table Supabase `public.demandes` (migration : `supabase/migrations/20261210_demandes.sql`). RLS activée sans politique : seul le serveur y accède (`DATABASE_URL`). Alimentée par `/api/contact` (demandes de prestations, avec diagnostic joint) et `/api/send-fiche` (Business analyse). Administration : `admin/demandes.html` → `/api/demandes` (accès par `ADMIN_EMAILS`).

## Tests

`for t in tests/*.test.js; do node $t; done` (sans dépendance).
