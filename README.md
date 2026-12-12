# Key-Farma

Aplicatie GIS web care afiseaza, pe harta Bucurestiului, farmaciile care au in stoc medicamentul cautat, prospetimea informatiei (**Confirmat** < 2 h, **Recent** 2–12 h, **Incert** > 12 h) si ruta cea mai rapida catre cea mai apropiata farmacie disponibila. Stocurile provin din confirmarile oficiale ale farmacistilor si din rapoartele pacientilor, iar harta se actualizeaza in timp real.

## Echipa

| Nume | Grupa | Rol | Responsabilitati principale |
| :--- | :--- | :--- | :--- |
| **Ioan-Ștefan Greere** | 344C4 | Lider de echipa | Backend (Flask, SocketIO, APScheduler), baza de date (Supabase/PostgreSQL), autentificare, API, teste backend |
| **Anca-Maria Stanciu** | 342C1 | Membru | Date GIS (OSM/ArcGIS Online), Frontend (Angular + ArcGIS Maps SDK), rutare, teste E2E, deploy |

## Link-uri proiect

- **Aplicatia (demo):** https://key-farma.web.app
- **API backend:** https://key-farma-api.onrender.com/api (verificare: [`/api/health`](https://key-farma-api.onrender.com/api/health))
- **Board Trello:** https://trello.com/b/2VNCQRs2/key-farma-%F0%9F%92%8A

> Backend-ul ruleaza pe planul gratuit Render si intra in sleep dupa 15 minute fara trafic. Prima cerere dupa o pauza poate dura 30–60 de secunde.

## Tehnologii

- **Frontend & GIS:** Angular, ArcGIS Maps SDK for JavaScript 5.x (`@arcgis/core`, `@arcgis/map-components`), ArcGIS Online (Feature Layer), ArcGIS Location Services (basemaps, rutare), Socket.IO client
- **Backend:** Python 3.12, Flask, Flask-SQLAlchemy, Flask-SocketIO, APScheduler, PyJWT, bcrypt, gunicorn
- **Baza de date:** PostgreSQL (Supabase)
- **Date GIS:** OpenStreetMap (Overpass API), Nominatim, GeoJSON
- **Testare:** pytest (backend), Vitest (`ng test`, frontend), Cypress (end-to-end)
- **Publicare:** Firebase Hosting (frontend), Render (backend)

## Structura repository-ului

```text
key-farma/
├── backend/        # API REST Flask, modele SQLAlchemy, SocketIO, APScheduler, scripturi SQL, teste pytest
│   ├── app/        # codul aplicatiei (rute, securitate, reputatie, job de actualitate)
│   ├── sql/        # schema.sql si views.sql pentru baza de date
│   ├── tests/
│   └── wsgi.py     # punctul de intrare pentru gunicorn (productie)
├── data/           # scripturi pentru farmacii (OSM -> GeoJSON -> ArcGIS / Supabase) si medicamente
├── frontend/       # aplicatia web Angular + ArcGIS Maps SDK, teste Vitest si Cypress
├── .gitignore
└── README.md
```

## Rulare locala

### Cerinte preliminare
- Python 3.12+
- Node.js 20+ (Angular CLI e instalat local in proiect, se foloseste prin `npx ng`)
- Proiect PostgreSQL (Supabase) si cont ArcGIS Location Platform (cheie API)

### 1. Clonare repository
```bash
git clone https://github.com/StefanGreere/key-farma.git
cd key-farma
```

### 2. Baza de date
In Supabase → SQL Editor ruleaza, in ordine, `backend/sql/schema.sql` si `backend/sql/views.sql`.

Datele se incarca din folderul `data/` (completeaza intai `data/.env` dupa `data/.env.example`):
```bash
cd data
python -m venv .venv
source .venv/bin/activate        # Windows: .\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python import_pharmacies.py      # farmaciile din farmacii_bucuresti.geojson
python import_medications.py     # medicamentele din medications.csv
```
Fisierul `farmacii_bucuresti.geojson` e deja generat; pentru a-l reface din OSM se ruleaza `fetch_pharmacies.py`, `enrich_addresses.py` si `build_geojson.py`.

### 3. Backend (Flask)
```bash
cd backend
python -m venv venv
source venv/bin/activate         # Windows: .\venv\Scripts\Activate.ps1
pip install -r requirements.txt
cp .env.example .env             # completeaza DATABASE_URL si JWT_SECRET_KEY
flask --app app run --host 0.0.0.0 --port 5000
```

| Variabila | Descriere |
| :--- | :--- |
| `DATABASE_URL` | conexiunea PostgreSQL din Supabase |
| `JWT_SECRET_KEY` | cheie secreta lunga si aleatoare pentru token-uri |
| `CORS_ORIGINS` | originile frontend permise, separate prin virgula (implicit `http://localhost:4200`) |

### 4. Frontend (Angular)
```bash
cd frontend
npm install
cp src/environments/environment.example.ts src/environments/environment.ts
# completeaza apiKey (cheia ArcGIS) in environment.ts
npx ng serve
```

Aplicatia e disponibila la `http://localhost:4200`, iar API-ul la `http://localhost:5000/api`.

> `environment.ts`, `environment.prod.ts`, `.env` si `cypress.env.json` contin chei si parole si nu se pun pe Git (sunt in `.gitignore`).

## Teste

```bash
# backend
cd backend
pip install -r requirements-dev.txt
pytest

# frontend - teste unitare
cd frontend
npx ng test --watch=false

# frontend - teste end-to-end (backend-ul si ng serve trebuie sa ruleze)
cp cypress.env.example.json cypress.env.json   # conturi de test: farmacist verificat si pacient
npm run e2e          # sau npm run e2e:open pentru interfata Cypress
```

## Deploy

### Backend pe Render
Web Service legat de acest repository:

| Setare | Valoare |
| :--- | :--- |
| Root Directory | `backend` |
| Build Command | `pip install -r requirements.txt` |
| Start Command | `gunicorn -w 1 --threads 100 -b 0.0.0.0:$PORT wsgi:app` |
| Health Check Path | `/api/health` |
| Environment | `PYTHON_VERSION=3.12.8`, `DATABASE_URL`, `JWT_SECRET_KEY`, `CORS_ORIGINS=http://localhost:4200,https://key-farma.web.app,https://key-farma.firebaseapp.com` |

Se foloseste un singur worker (`-w 1`), ca jobul APScheduler si conexiunile Socket.IO sa ruleze intr-un singur proces.

### Frontend pe Firebase Hosting
1. Creeaza `src/environments/environment.prod.ts` (aceeasi forma ca `environment.ts`) cu:
   - `apiUrl: 'https://key-farma-api.onrender.com/api'`
   - o cheie ArcGIS separata, restrictionata la referrer-ele `https://key-farma.web.app` si `https://key-farma.firebaseapp.com`
2. Build si publicare:
   ```bash
   cd frontend
   npx ng build                     # configuratia production, iese in dist/key-farma/browser
   npm install -g firebase-tools    # o singura data
   firebase login                   # o singura data
   firebase deploy --only hosting
   ```

Configuratia Firebase este in `frontend/firebase.json` (rescrie toate rutele catre `index.html`, pentru rutarea Angular) si `frontend/.firebaserc` (proiectul `key-farma`).
