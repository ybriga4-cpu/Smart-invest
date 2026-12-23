# Smart-Invest·agency

Plateforme d'aide à l'investissement au Maroc : simulateurs, matching d'aides, zones, assistant IA, et prestations packagées.

## Architecture

- **Front** : pages HTML statiques à la racine (aucun build). Page d'entrée : `landing.html` (servie à `/` par `serve.json`).
- **Hébergement** : Vercel (`vercel.json` : cron `/api/cron-article`, durée max des fonctions).
- **Fonctions serveur** : dossier `api/` (Node, déployées par Vercel) — assistant RAG (`api/assistant.js`), contact (`api/contact.js`), envoi de fiche, CGI, etc.
- **Authentification et base** : Supabase (Auth + tables, règles RLS). Clé publique `anon` dans `lib/config.js` (conçue pour être exposée ; la sécurité repose sur les règles RLS).
- **Accès par plan** : `lib/auth.js` + `lib/guard.js` (`data-plan="pro"` ou `"premium"`). Chaque page payante doit charger, dans l'ordre : `lib/config.js`, `lib/auth.js`, `lib/guard.js`. Liste de référence : `IM_MODULES` dans `lib/config.js`.

## Référentiel unique

`assets/data/referentiel.json` : profils (4), secteurs (8 + Autre), plans et tarifs, étapes, packs de prestations. À modifier en premier ; la page `prestations.html` en lit le contenu.

## Variables d'environnement (Vercel)

`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `DATABASE_URL`, `GMAIL_USER`, `GMAIL_APP_PASSWORD`, `MAIL_TO` (ou `SMTP_*` / `CONTACT_TO` / `CONTACT_FROM`, qui priment s'ils existent), `RESEND_API_KEY`, `MAIL_FROM`, `LEREF_URL`, `LEREF_SECRET_KEY`, `ADMIN_EMAILS` (adresses autorisées sur le suivi des demandes, séparées par des virgules ; sans elle, personne n'a accès). Voir l'en-tête de chaque fichier `api/`. Ne jamais commiter de secret. Les variables ne sont définies qu'en Production : cocher « Preview » pour tester une branche.

## Conventions

- Fichiers `*.bak` exclus du suivi (`.gitignore`).
- Toute nouvelle page payante : ajouter le garde d'accès **et** l'entrée `IM_MODULES`.
- Tout nouveau module : l'ajouter à `POLES` dans `dossier.html` et au portail `mapping_portal.html`, puis mettre à jour les compteurs.

## Suivi des demandes

Table Supabase `public.demandes` (migration : `supabase/migrations/20261210_demandes.sql`). RLS activée sans politique : seul le serveur y accède (`DATABASE_URL`). Alimentée par `/api/contact` (demandes de prestations, avec diagnostic joint) et `/api/send-fiche` (Business analyse). Administration : `admin/demandes.html` → `/api/demandes` (accès par `ADMIN_EMAILS`).

## Tests

`node tests/demandes.test.js`, `node tests/contact.test.js`, `node tests/api-demandes.test.js` (sans dépendance) ; `tests/recette-front.js` (diagnostic et prestations, demande `jsdom` et un serveur statique sur le port 8099).
