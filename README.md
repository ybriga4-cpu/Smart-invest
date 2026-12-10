# Smart-Invest·agency

Plateforme d'aide à l'investissement au Maroc (site statique HTML + backend Express/SQLite), déployée sur Netlify.

## Structure

- **Pages HTML racine** — modules statiques (landing, simulateurs fiscaux, guide d'investissement, etc.). Point d'entrée : `landing.html` (redirigé depuis `/` et `index.html`).
- **`admin/`** — panneau back-office.
- **`backend/`** — serveur Express + SQLite (API, auth, abonnements, calculs). C'est le **seul** backend du projet — ne pas recréer de `server.js`/`routes/`/`middleware/` à la racine.
- **`lib/`** — scripts JS partagés côté client (auth, config, notifications, analytics...).
- **`docs/`** — prompt système et bases de connaissances de l'assistant IA (InvestBot).
- **`dev-tools/`** — scripts d'audit de liens (`audit.py`, `fix_links.py`).
- **`netlify.toml`** — redirections et en-têtes de sécurité pour le déploiement Netlify.

## Déploiement

Le site est publié tel quel (`publish = "."`) sur Netlify. Les appels `/api/*` sont redirigés vers le backend Express déployé séparément (Railway/Render) — **l'URL doit être renseignée dans `netlify.toml`** avant mise en production (actuellement un placeholder).

## Note

Ce README remplace les précédents `README.md`/`README.txt`, qui décrivaient une nomenclature de fichiers obsolète (`investmaroc_*.html`, `Smart-Invest_*.html`). Un audit complet de connectivité a été effectué le 27/08/2026 — voir le rapport de corrections associé.
