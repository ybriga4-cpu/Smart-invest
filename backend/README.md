# Smart-Invest agency — Backend v2.0
## Guide de déploiement complet

---

> ⚠️ **NON DÉPLOYÉ (vérifié le 2026-10-01)** — `vercel.json` ne référence
> aucune route ni fonction pointant vers ce dossier : le site en production
> utilise exclusivement Supabase Auth natif côté client (voir `lib/auth.js`
> à la racine, et son commentaire d'en-tête). Ce backend Express est donc du
> code **inactif**, conservé ici comme référence ou pour un usage futur.
>
> Avant de le déployer un jour, relisez-le entièrement en gardant à l'esprit
> qu'il duplique une logique d'auth différente (JWT maison + SQLite) de
> celle réellement utilisée par le front aujourd'hui (Supabase) — les deux
> ne sont pas interchangeables sans adapter `lib/auth.js` et tous les
> fichiers qui en dépendent. S'il ne doit jamais être déployé, le plus sûr
> est de le supprimer du repo pour éviter toute confusion ou déploiement
> accidentel sans audit.

---

## 🏗️ Architecture

```
backend/
├── server.js              ← Point d'entrée — Express app
├── database.js            ← SQLite + schéma + initialisation
├── .env.example           ← Template variables d'environnement
├── api-client.js          ← Client JS frontend (remplace auth.js)
├── package.json
├── middleware/
│   └── auth.js            ← JWT guard + plan guard + admin guard
├── routes/
│   ├── auth.js            ← Register, Login, Logout, Reset MDP
│   ├── subscriptions.js   ← Plans, Upgrade, Promo codes, Stripe
│   └── admin.js           ← Back-office : users, stats, annonces
├── services/
│   └── email.js           ← Nodemailer + templates HTML
└── data/
    └── Smart-Invest.db     ← Base SQLite (créée automatiquement)
```

---

## 🚀 Installation locale (Windows / Mac / Linux)

### Prérequis
- **Node.js v22+** — https://nodejs.org
- **Git** (optionnel)

### Étapes

```bash
# 1. Copier le dossier backend dans votre projet
cp -r backend/ C:\invdemo\backend\

# 2. Aller dans le dossier
cd C:\invdemo\backend

# 3. Installer les dépendances
npm install

# 4. Configurer l'environnement
copy .env.example .env
# Ouvrir .env dans un éditeur et remplir les valeurs

# 5. Démarrer le serveur
npm start
# → Serveur disponible sur http://localhost:3001

# 6. Développement (rechargement automatique)
npm install -g nodemon
npm run dev
```

---

## ⚙️ Configuration `.env`

### Minimum requis pour démarrer

```env
NODE_ENV=development
PORT=3001
FRONTEND_URL=http://localhost:5500
DB_PATH=./data/Smart-Invest.db
JWT_SECRET=votre_secret_64_chars_minimum_ici
ADMIN_EMAIL=admin@votredomaine.ma
ADMIN_PASSWORD=VotreMotDePasse!2025
ADMIN_SECRET_KEY=votre_clef_admin_secrete
```

### Pour les emails (Brevo recommandé — gratuit jusqu'à 300 emails/jour)
1. Créer un compte sur https://www.brevo.com
2. Aller dans SMTP & API → Générer une clé SMTP
3. Remplir dans `.env` :
```env
SMTP_HOST=smtp-relay.brevo.com
SMTP_PORT=587
SMTP_USER=votre@email.com
SMTP_PASS=votre_clef_smtp
EMAIL_FROM=noreply@Smart-Invest.ia
```

### Pour Stripe (paiements en ligne)
1. Créer un compte sur https://dashboard.stripe.com
2. Mode test → Développeurs → Clés API
3. Créer des produits/prix dans Stripe Dashboard
4. Remplir dans `.env` :
```env
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
STRIPE_PRICE_PRO_MONTHLY=price_...
STRIPE_PRICE_PRO_ANNUAL=price_...
STRIPE_PRICE_PREMIUM_MONTHLY=price_...
STRIPE_PRICE_PREMIUM_ANNUAL=price_...
```

---

## 🔌 Connecter le frontend au backend

### Étape 1 : Remplacer `auth.js` par `api-client.js`

```bash
# Dans C:\invdemo\
copy backend\api-client.js auth.js
```

### Étape 2 : Configurer l'URL de l'API dans vos pages HTML

Ajouter **une seule fois** dans `index.html` ou dans chaque page, avant `auth.js` :

```html
<script>
  window.IM_API_URL = 'http://localhost:3001'; // développement
  // window.IM_API_URL = 'https://api.Smart-Invest.ia'; // production
</script>
<script src="auth.js"></script>
```

### Étape 3 : Activer CORS pour votre domaine

Dans `.env` :
```env
FRONTEND_URL=http://localhost:5500
# En production :
# FRONTEND_URL=https://www.Smart-Invest agency
```

### Étape 4 : Tester

Ouvrir http://localhost:3001/api/health → doit retourner :
```json
{ "ok": true, "version": "2.0.0", "db": "SQLite WAL" }
```

---

## 📡 API Endpoints

### Auth
| Méthode | Route | Description |
|---------|-------|-------------|
| POST | `/api/auth/register` | Créer un compte |
| POST | `/api/auth/login` | Se connecter |
| POST | `/api/auth/logout` | Se déconnecter |
| POST | `/api/auth/refresh` | Rafraîchir le token |
| GET  | `/api/auth/me` | Profil utilisateur |
| PATCH | `/api/auth/me` | Modifier le profil |
| PATCH | `/api/auth/password` | Changer le mot de passe |
| POST | `/api/auth/forgot-password` | Demande reset MDP |
| POST | `/api/auth/reset-password` | Appliquer nouveau MDP |

### Abonnements
| Méthode | Route | Description |
|---------|-------|-------------|
| GET  | `/api/subscriptions/plans` | Liste des plans |
| POST | `/api/subscriptions/upgrade` | Passer au plan supérieur |
| POST | `/api/subscriptions/cancel` | Résilier l'abonnement |
| POST | `/api/subscriptions/promo` | Appliquer un code promo |
| GET  | `/api/subscriptions/invoices` | Historique de facturation |
| POST | `/api/subscriptions/usage/track` | Tracker l'usage IA |
| POST | `/api/subscriptions/stripe/webhook` | Webhook Stripe |

### Admin (nécessite X-Admin-Key header)
| Méthode | Route | Description |
|---------|-------|-------------|
| GET  | `/api/admin/stats` | Statistiques globales |
| GET  | `/api/admin/users` | Liste des utilisateurs |
| PATCH | `/api/admin/users/:id` | Modifier un utilisateur |
| DELETE | `/api/admin/users/:id` | Supprimer un utilisateur |
| POST | `/api/admin/reset-user-password/:id` | Reset MDP utilisateur |
| GET  | `/api/admin/promo-codes` | Codes promo |
| POST | `/api/admin/promo-codes` | Créer un code promo |
| DELETE | `/api/admin/promo-codes/:id` | Supprimer un code |
| GET  | `/api/admin/announcements` | Annonces |
| POST | `/api/admin/announcements` | Créer une annonce |
| PATCH | `/api/admin/announcements/:id` | Activer/désactiver |
| GET  | `/api/admin/analytics` | Données analytics |

---

## 🌐 Déploiement en production (VPS)

### Option A — VPS simple (OVH, DigitalOcean, Contabo)

```bash
# Sur le serveur Ubuntu 22.04
sudo apt update && sudo apt install -y nodejs npm nginx certbot

# Cloner votre projet
git clone ... /var/www/Smart-Invest
cd /var/www/Smart-Invest/backend

npm install --production
cp .env.example .env
nano .env  # Remplir les variables

# PM2 pour garder le serveur actif
npm install -g pm2
pm2 start server.js --name Smart-Invest-api
pm2 startup  # auto-démarrage
pm2 save

# Nginx reverse proxy
sudo nano /etc/nginx/sites-available/Smart-Invest
```

Config Nginx :
```nginx
server {
    listen 80;
    server_name api.Smart-Invest.ia;

    location / {
        proxy_pass http://localhost:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_cache_bypass $http_upgrade;
    }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/Smart-Invest /etc/nginx/sites-enabled/
sudo certbot --nginx -d api.Smart-Invest.ia  # SSL automatique
sudo systemctl restart nginx
```

### Option B — Migration vers PostgreSQL (production scale)

```bash
npm install pg  # driver PostgreSQL
```

Dans `database.js`, remplacer SQLiteSync par `pg` et adapter les requêtes.
Le schéma SQL est compatible PostgreSQL avec des adaptations mineures
(unixepoch() → extract(epoch from now())*1000).

---

## 🔒 Checklist sécurité production

- [ ] `JWT_SECRET` aléatoire 64+ caractères
- [ ] `ADMIN_SECRET_KEY` aléatoire et secret
- [ ] `NODE_ENV=production`
- [ ] HTTPS activé (certbot)
- [ ] Rate limiting configuré
- [ ] `.env` non committé dans git (`.gitignore`)
- [ ] Backup régulier de `data/Smart-Invest.db`
- [ ] `STRIPE_SECRET_KEY` en mode live (pas test)
- [ ] Webhook Stripe configuré avec secret
- [ ] Firewall : seuls ports 80/443 ouverts

---

## 📊 Test de l'API

```bash
# Health check
curl http://localhost:3001/api/health

# Créer un compte
curl -X POST http://localhost:3001/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"test@test.ma","password":"Test1234!","name":"Test User","plan":"pro"}'

# Login
curl -X POST http://localhost:3001/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"test@test.ma","password":"Test1234!"}'

# Stats admin
curl http://localhost:3001/api/admin/stats \
  -H "X-Admin-Key: votre_clef_admin"
```

---

**Support** : contact@Smart-Invest.ia
