# Key-Farma

Aplicație GIS web care afișează, pe harta Bucureștiului, farmaciile care au în stoc medicamentul căutat, prospețimea informației (**Confirmat** < 2 h, **Recent** 2–12 h, **Incert** > 12 h) și ruta cea mai rapidă către cea mai apropiată farmacie disponibilă. Stocurile provin din confirmările oficiale ale farmaciștilor și din rapoartele pacienților.

## Echipă

| Nume | Grupa | Rol | Responsabilități principale |
| :--- | :--- | :--- | :--- |
| **Ioan-Ștefan Greere** | 344C4 | Lider de echipă | Backend (Flask, SocketIO, APScheduler), bază de date (Supabase/PostgreSQL), autentificare, API, teste backend |
| **Anca-Maria Stanciu** | 342C1 | Membru | Date GIS (OSM/ArcGIS Online), Frontend (Angular + ArcGIS Maps SDK), rutare, teste E2E, deploy |

## Link-uri proiect

- **Board Trello:** https://trello.com/b/2VNCQRs2/key-farma-%F0%9F%92%8A
- **Aplicația (demo final):** *În curs (se completează după publicare)*

## Tehnologii

- **Frontend & GIS:** Angular, ArcGIS Maps SDK for JavaScript 5.x (`@arcgis/core`, `@arcgis/map-components`), ArcGIS Online, ArcGIS Location Services
- **Backend:** Python 3.12, Flask, Flask-SQLAlchemy, Flask-SocketIO, APScheduler, PyJWT, bcrypt
- **Bază de date:** PostgreSQL (Supabase)
- **Date GIS:** OpenStreetMap (Overpass API), GeoJSON
- **Testare & Publicare:** pytest, Cypress, GitHub Actions, Firebase Hosting (frontend), Render (backend)

## Structura repository-ului

```text
key-farma/
├── backend/        # API REST Flask, modele SQLAlchemy, SocketIO, APScheduler, scripturi SQL
├── frontend/       # Aplicația web Angular + ArcGIS Maps SDK
├── .gitignore
└── README.md
```

## Pași de rulare locală

### Cerințe preliminare
- Python 3.12+
- Node.js 20+ și Angular CLI (`npm install -g @angular/cli`)
- Cont / proiect PostgreSQL (Supabase) și cheie API ArcGIS Location Services

### 1. Clonare repository
```bash
git clone [https://github.com/StefanGreere/key-farma.git](https://github.com/StefanGreere/key-farma.git)
cd key-farma
```

### 2. Backend (Flask)
```bash
cd backend
python -m venv venv

# Windows (PowerShell):
.\venv\Scripts\Activate.ps1
# Linux / macOS:
# source venv/bin/activate

pip install -r requirements.txt
cp .env.example .env   # completează DATABASE_URL și JWT_SECRET_KEY
flask run --port 5000
```

### 3. Frontend (Angular)
```bash
cd frontend
npm install
ng serve
```

Aplicația frontend va fi disponibilă la `http://localhost:4200`, iar API-ul backend la `http://localhost:5000`.
