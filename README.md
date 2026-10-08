# Smart-Invest.ia

Plateforme d'aide à l'investissement au Maroc — pages HTML + fonctions serverless `api/`, déployée sur **Vercel**, authentification **Supabase**.

## Structure

- **Pages HTML racine** — modules statiques (landing, simulateurs fiscaux, guide d'investissement, etc.). Point d'entrée : `landing.html` (redirigé depuis `/` et `index.html`).
- **`admin/`** — panneau back-office.
- **`backend/`** — serveur Express + SQLite (API, auth, abonnements, calculs). C'est le **seul** backend du projet — ne pas recréer de `server.js`/`routes/`/`middleware/` à la racine.
- **`lib/`** — scripts JS partagés côté client (auth, config, notifications, analytics...).
- **`docs/`** — prompt système et bases de connaissances de l'assistant IA (InvestBot).
- **`dev-tools/`** — scripts d'audit de liens (`audit.py`, `fix_links.py`).
- **`vercel.json`** — build, réécritures et en-têtes de sécurité (Vercel).

## Déploiement

Le site est publié tel quel (`publish = "."`) sur Netlify. Les appels `/api/*` sont redirigés vers le backend Express déployé séparément (Railway/Render) — **l'URL doit être renseignée dans `netlify.toml`** avant mise en production (actuellement un placeholder).

## Note

Ce README remplace les précédents `README.md`/`README.txt`, qui décrivaient une nomenclature de fichiers obsolète (`investmaroc_*.html`, `Smart-Invest_*.html`). Un audit complet de connectivité a été effectué le 27/08/2026 — voir le rapport de corrections associé.


## Sécurité & protection des pages (octobre 2026)

**Vous éditez toujours les pages HTML à la racine, comme avant.** À chaque déploiement, Vercel exécute `node scripts/build.mjs`, qui :

- publie uniquement `dist/` (liste blanche) : pages publiques + `lib/*.js`, avec tout le JavaScript **obfusqué** (formules, taux, barèmes illisibles) et le bouclier anti-copie `lib/shield.js` ;
- place les pages **Pro / Premium / admin** dans `api/_pages/`, jamais publiées : elles sont servies par `api/page.js` **après vérification de la session et du plan côté serveur**, avec un filigrane au nom de l'abonné ;
- ne publie plus `backend/`, `docs/`, `dev-tools/`, `scripts/`, `*.patch`, `*.db`, `package.json`…

Le niveau d'accès de chaque page se règle dans `security/pages.config.json` (une page avec `lib/guard.js data-plan="pro"` est automatiquement protégée en Pro).

Commandes locales : `npm install`, `npm run build`, `npm run test:security`.

Variables Vercel requises : `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `ADMIN_EMAILS` (emails autorisés sur `/admin`, séparés par des virgules), plus les clés déjà en place (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `DATABASE_URL`, `ELEVENLABS_*`).

Base de données : exécuter une fois `supabase/migrations/20261008_securite_profiles.sql` (verrouille la colonne `plan` de `profiles`).

## Calculs côté serveur (simulateurs)

Les formules des 5 simulateurs principaux ne sont plus dans les pages : elles s'exécutent sur le serveur.

| Page | Moteur (formules) | Accès |
|---|---|---|
| `simulateur_fiscal.html` | `api/_calc/engines/fiscal.js` | compte gratuit |
| `simulateur_tva_avance.html` | `api/_calc/engines/tva.js` | compte gratuit |
| `simulateur_charges_sociales.html` | `api/_calc/engines/charges.js` | compte gratuit |
| `business_plans_et_bilans.html` | `api/_calc/engines/bp.js` | compte gratuit |
| `van_et_tri.html` | `api/_calc/engines/van_tri.js` | Pro |

- **Modifier une formule ou un barème** : éditer le moteur dans `api/_calc/engines/` (c'est le code d'origine de la page, déplacé à l'identique).
- **Modifier l'apparence d'une page** : éditer la page HTML comme avant ; les boutons appellent les mêmes noms de fonctions (`calcIS()`, `calcTVA()`…), relayés au serveur par `lib/calc-client.js`.
- Route : `POST /api/calc/<module>` — compte connecté obligatoire, 300 calculs/min et 5 000/jour par compte, exécution isolée et limitée à 1,5 s.
