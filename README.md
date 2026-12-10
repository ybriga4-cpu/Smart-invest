# Smart-Invest.ia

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

`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `DATABASE_URL`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `CONTACT_TO`, `CONTACT_FROM`, `LEREF_URL`, `LEREF_SECRET_KEY` (voir l'en-tête de chaque fichier `api/`). Ne jamais commiter de secret.

## Conventions

- Fichiers `*.bak` exclus du suivi (`.gitignore`).
- Toute nouvelle page payante : ajouter le garde d'accès **et** l'entrée `IM_MODULES`.
- Tout nouveau module : l'ajouter à `POLES` dans `dossier.html` et au portail `mapping_portal.html`, puis mettre à jour les compteurs.
