# Convertisseur d'Images — ConvLocal

Application web de conversion d'images avec architecture distribuée :

- **Frontend** : Conversion des images côté client (React + Canvas API)
- **Backend** : Stockage temporaire des fichiers et distribution (Express.js)

---

## Architecture

### Frontend

- Sélection et prévisualisation de l'image
- Conversion locale des images : entrée JPEG, PNG, WebP, GIF, BMP, HEIC/HEIF → sortie JPEG, PNG, WebP, GIF, BMP
  - JPEG / WebP / PNG via `canvas.toBlob`
  - GIF et BMP via des encodeurs JavaScript intégrés (`src/services/encoders.js`)
  - La transparence est aplatie sur fond blanc pour JPEG et BMP
- Envoi du fichier converti au backend pour le partager (optionnel, uniquement sur action de l'utilisateur)
- Page de partage `/share/:fileId` affichant le nom d'origine du fichier

### Backend

- Stockage temporaire des fichiers convertis (`storage/<uuid>/<nom d'origine>` + `meta.json`)
- Nettoyage automatique des fichiers expirés (30 minutes) et des uploads temporaires orphelins
- Distribution des fichiers via des URLs

| Route | Description |
|-------|-------------|
| `POST /upload` | Champ `convertedFile` (image, 50 Mo max) → `201 { fileId, fileName, downloadUrl, expiresAt }` |
| `GET /download/:fileId` | Fichier avec son nom d'origine (`Content-Disposition`) et l'en-tête `X-Expires-At` ; `404` si inconnu ou expiré |
| `GET /health` | `{ status: "ok" }` |

Erreurs renvoyées en JSON : `400` (pas de fichier), `413` (trop volumineux), `415` (type refusé), `403` (origine CORS refusée).

---

## Installation locale

Prérequis : Node.js 20 ou plus.

### Backend

```bash
cd backend
npm install
cp .env.example .env   # optionnel, valeurs par défaut sinon
npm start
```

Port : `5000`

### Frontend

```bash
cd frontend
npm install
```

### Variables d'environnement frontend

Copier `frontend/.env.example` :

```bash
cd frontend
cp .env.example .env.local
```

Modifier `REACT_APP_API_URL` si le backend tourne sur une autre adresse :

```
REACT_APP_API_URL=http://localhost:5000
```

### Lancement

```bash
# Backend (port 5000)
cd backend
npm start

# Frontend (port 3000)
cd frontend
npm start
```

Accéder à `http://localhost:3000`.

---

## Utilisation

1. Ouvrez `http://localhost:3000` dans votre navigateur
2. Sélectionnez une image à convertir
3. Choisissez le format de destination
4. Cliquez sur "Convertir" (la conversion s'effectue localement dans le navigateur)
5. (Optionnel) Envoyez le fichier converti au serveur pour le partager
6. Téléchargez le fichier via le lien fourni

---

## Configuration

### Backend

| Variable | Défaut | Description |
|----------|--------|-------------|
| `PORT` | `5000` | Port d'écoute |
| `ALLOWED_ORIGINS` | `http://localhost:3000` | Origines CORS autorisées, séparées par des virgules |
| `STORAGE_DIR` | `backend/storage/` | Dossier de stockage |
| `TEMP_DIR` | `backend/temp_uploads/` | Dossier des uploads en cours |
| `KEEP_ALIVE` | actif sur Render | `false` pour désactiver l'anti-veille |
| `KEEP_ALIVE_INTERVAL_MINUTES` | `10` | Intervalle du ping de `/health` |

L'expiration (30 min) et l'intervalle de nettoyage (10 min) se règlent dans `backend/src/services/file.service.js`.

### Frontend

| Variable | Description |
|----------|-------------|
| `REACT_APP_API_URL` | URL de l'API backend |
| `REACT_APP_FRONTEND_URL` | URL publique du frontend pour les liens de partage (défaut : origine de la page) |

---

## Déploiement

### Option A : Frontend sur Vercel, Backend ailleurs (recommandé)

#### Frontend (Vercel)

1. Push du code sur GitHub
2. Importer le projet sur [Vercel](https://vercel.com)
3. Vercel détecte automatiquement le frontend via `vercel.json`
4. Ajouter la variable d'environnement `REACT_APP_API_URL` pointant vers votre backend déployé
5. `vercel.json` renvoie toutes les routes sans extension vers `index.html`, ce qui permet aux liens `/share/:fileId` de fonctionner

#### Backend (Railway / Render / Heroku)

1. Push du code sur GitHub
2. Créer un nouveau projet sur Railway / Render / Heroku
3. Dossier racine : `backend` ; build : `npm install` ; démarrage : `npm start`
4. Définir `ALLOWED_ORIGINS` avec l'URL du frontend (ex. `https://convlocal.vercel.app`)
5. Le backend écoute sur `process.env.PORT`, fourni par la plateforme

> **Anti-veille :** l'offre gratuite de Render endort le service après 15 min sans trafic. Sur Render, le backend s'appelle lui-même (`/health`) toutes les 10 min via `RENDER_EXTERNAL_URL` pour rester éveillé. Un seul service 24 h/24 consomme ~744 h des 750 h gratuites mensuelles.

> Le stockage est sur disque local : sur une plateforme à disque éphémère, les fichiers partagés peuvent disparaître lors d'un redéploiement.

### Option B : Monorepo avec Vercel (backend en serverless)

> ⚠️ Nécessite un refactoring du backend pour utiliser des fonctions serverless au lieu d'un serveur Express persistant. Le stockage filesystem local doit être remplacé par un service cloud (S3, Cloudinary, etc.).

---

## Technologies utilisées

- **Frontend** : React 19, Axios, Canvas API, Tailwind CSS, heic2any
- **Backend** : Express.js, Multer, fs-extra, uuid, CORS

---

## Tests

### Frontend

```bash
cd frontend
npm test
```

### Backend

```bash
cd backend
npm test      # node:test, aucun outil supplémentaire
npm run lint
```
