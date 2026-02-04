# AmalgaMix Technical Specification

Date: 2026-02-04

## 1. Overview
AmalgaMix is a local-development, full-stack web application that authenticates a user with Spotify, lets the user select a playlist, derives audio-feature vectors for tracks (from a local Kaggle dataset), sends those features to an ML inference API to predict genres, and finally returns recommended tracks sampled from a local dataset filtered by the predicted genres.

The project currently contains three cooperating services:
- React SPA frontend (`frontend/`) running on port `3000`.
- Express backend API (`backend/server/`) running on port `5000`.
- FastAPI ML API (`backend/ml_model/`) running on port `8000`.

## 2. Goals
- Provide a Spotify-authenticated UI that can read a user’s playlists and tracks.
- Generate a consistent feature payload for a playlist.
- Predict top-k genres for a playlist using a trained neural network.
- Return a small set of recommended songs based on the predicted genres.

## 3. Non-Goals (Current Scope)
- Production deployment / hosting configuration.
- Robust token refresh and long-lived sessions.
- Guaranteed coverage for any Spotify track (the current feature source is a local dataset, not Spotify audio-features API).
- Ranking recommendations by personalized similarity (current engine samples by genre from dataset).

## 4. Repository Layout
Top-level:
- `package.json`: root npm workspace configuration and scripts.
- `package-lock.json`: single lockfile for all workspaces.
- `README.md`: high-level project description and local run instructions.
- `tech-spec.md`: technical specification for the project.
- `reports/`: changelog and GitHub reports.
- `requirements.txt`: Python dependencies for ML API.
- `assets/`: documentation images.

Backend workspace:
- `backend/package.json`: backend workspace entrypoint and scripts.
- `backend/server/`: Express backend API.
- `backend/ml_model/`: FastAPI ML API, model artifacts, and dataset.

Frontend workspace:
- `frontend/`: Create React App application.

## 5. Architecture

### 5.1 Logical Component Diagram
```mermaid
flowchart LR
  U["User Browser"] -->|HTTP :3000| FE["React SPA (frontend)"]
  FE -->|OAuth authorize| SPOTIFY["Spotify Accounts"]
  FE -->|Spotify Web API| SPAPI["Spotify Web API"]

  FE -->|HTTP :5000 /api/*| BE["Express API (backend/server)"]
  BE -->|HTTP :8000 /predict| ML["FastAPI ML API (backend/ml_model)"]
  BE -->|HTTP :8000 /get-songs| ML

  ML -->|Read CSV| CSV["Kaggle dataset: spotify_tracks.csv"]
  ML -->|Load artifacts| ART["model_74.h5, scaler.pkl, label_encoder.pkl"]
  BE -->|Read CSV for features| CSV
```

### 5.2 Runtime Ports
- Frontend: `http://127.0.0.1:3000`
- Backend: `http://127.0.0.1:5000`
- ML API: `http://127.0.0.1:8000`

## 6. Authentication (Spotify)

### 6.1 OAuth Flow
The frontend implements Spotify Authorization Code + PKCE:
- Authorization endpoint: `https://accounts.spotify.com/authorize`
- Response type: `code`
- PKCE:
  - `code_verifier` generated client-side and stored in `sessionStorage`.
  - `code_challenge` derived via SHA-256 and base64url encoding.
- CSRF state:
  - `state` stored in `sessionStorage` and validated in callback.

The backend provides a token-exchange endpoint to avoid CORS and to centralize Spotify token exchange.

### 6.2 Redirect URI
Local redirect is expected to be:
- `http://127.0.0.1:3000/callback`

Spotify Developer Dashboard must list that exact redirect URI.

### 6.3 Token Storage
- Access token is stored in React state (`App.js`) and passed down via props.
- PKCE verifier and state are stored in `sessionStorage` during login and removed after token exchange.

No refresh token handling is implemented.

## 7. Frontend (React SPA)

### 7.1 Tech Stack
- React 18 (Create React App)
- `react-router-dom` for routing
- `axios` for HTTP calls

### 7.2 Routes
- `/` → `Login` (`frontend/src/components/Login.js`)
- `/callback` → `Callback` (`frontend/src/components/Callback.js`)
- `/app` → main UI with playlist selection (`frontend/src/components/PlaylistInput.js`)

### 7.3 Key Flows

#### 7.3.1 Login
File: `frontend/src/components/Login.js`
- Generates PKCE verifier/challenge.
- Redirects to Spotify authorize URL.

#### 7.3.2 Callback / Token Exchange
File: `frontend/src/components/Callback.js`
- Parses `code` and `state`.
- Validates `state`.
- Calls backend: `POST http://127.0.0.1:5000/api/auth/token`.
- On success, stores access token in app state and navigates to `/app`.

#### 7.3.3 Playlist Selection and Submission
File: `frontend/src/components/PlaylistInput.js`
- Uses the access token to call Spotify Web API directly:
  - `GET https://api.spotify.com/v1/me/playlists`
  - `GET https://api.spotify.com/v1/playlists/{playlist_id}/tracks`
- Builds a list of track IDs.
- Calls backend to fetch audio features from local dataset:
  - `GET http://localhost:5000/api/get-tracks-features?ids={comma_separated_ids}`
- Combines Spotify track metadata with dataset features.
- Submits playlist to backend:
  - `POST http://localhost:5000/api/submit-playlist`

Note: The frontend uses `localhost` for backend calls in some places; local dev typically works because `localhost` and `127.0.0.1` route to the same machine, but standardizing to one hostname is recommended.

### 7.4 Environment Variables
- `REACT_APP_SPOTIFY_CLIENT_ID`

File: `frontend/.env` (should not be committed).

## 8. Backend API (Express)

### 8.1 Tech Stack
- Node.js + Express (`backend/server/app.js`)
- `axios` for outbound HTTP
- `csv-parser` for reading the Kaggle CSV
- `mongoose` for MongoDB connection (data models not currently defined)

### 8.2 Server Initialization
File: `backend/server/app.js`
- Loads environment variables via `dotenv/config`.
- Connects to MongoDB via `services.connectDB()`.
- Configures JSON parsing and CORS.
- Mounts routes under `/api`.

### 8.3 API Endpoints
Routes file: `backend/server/routes/api.js`

- `POST /api/auth/token`
  - Purpose: Exchange Spotify authorization code for access token.
  - Body JSON:
    - `code` (string)
    - `code_verifier` (string)
    - `redirect_uri` (string)
    - `client_id` (string)
  - Behavior: `POST https://accounts.spotify.com/api/token` with form-urlencoded payload.
  - Returns: Spotify token response JSON.

- `GET /api/get-tracks-features?ids=...`
  - Purpose: Look up track features by Spotify track IDs from the local CSV dataset.
  - Query:
    - `ids`: comma-separated Spotify track IDs.
  - Returns: array of feature objects for matches.
  - Implementation: streaming CSV scan (O(dataset_size) per request).

- `POST /api/submit-playlist`
  - Purpose: Primary entry point from frontend.
  - Body JSON:
    - `playlistId` (string)
    - `tracks` (array of combined track objects)
  - Behavior: transforms to `req.body.playlist = tracks` and calls `getRecommendations`.

- `GET/POST /api/get-recommendations`
  - Purpose: Genre prediction + recommendation retrieval.
  - Body JSON (POST):
    - `playlist`: array of tracks.

- `GET/POST /api/test-recommendations`
  - Purpose: diagnostic path; currently wired to `testRecommendations`.

- `GET /api/test-ml-service`
  - Purpose: confirm ML API connectivity.

Additional endpoint outside `/api`:
- `POST /get-recommendation` (in `backend/server/app.js`)
  - Purpose: proxy to ML `/predict`.
  - Not used by the current frontend flow.

### 8.4 Recommendation Pipeline
File: `backend/server/controllers/recommendationController.js`

Steps:
1. Map playlist tracks to the ML API schema:
   - `track_id`, `track_name`, `artists`, `album_name`, plus numeric features.
2. Filter out tracks that have any `null`/`undefined` required fields.
3. Call ML API:
   - `POST http://localhost:8000/predict` with `{ features: [TrackFeatures...] }`.
4. Receive predicted genres:
   - `{ genre: ["genre1", "genre2", ...] }`.
5. Fetch recommendations (dataset sampling) via ML API:
   - `POST http://localhost:8000/get-songs` with `{ genres: [...] }`.
6. Return `{ recommendations: [...] }` to frontend.

Error handling:
- If no tracks have complete feature data, returns HTTP 400 with a descriptive message.
- If ML calls fail, returns HTTP 500 with an `error` and `details` payload.

### 8.5 MongoDB
File: `backend/server/services/dbService.js`
- Connects using `process.env.MONGO_URI` (preferred) or `process.env.MONGO` (fallback).

Notes:
- The code currently connects to MongoDB but does not define collections/models in the reviewed files.
- The project contains a `backend/.env` with secrets; it should not be committed.

## 9. ML API (FastAPI)

### 9.1 Tech Stack
- FastAPI (`backend/ml_model/main.py`)
- Pydantic models for request validation
- TensorFlow/Keras model for inference
- Pandas/Numpy for data shaping

### 9.2 Data Assets
Folder: `backend/ml_model/`
- `data/spotify_tracks.csv`: local dataset for sampling recommendations and for backend feature lookups.
- `model_74.h5`: trained neural network model (legacy H5 format).
- `model_74.pkl`: alternate serialized model (currently incompatible in some environments).
- `scaler.pkl`: fitted scaler for numeric features.
- `label_encoder.pkl`: fitted label encoder.

### 9.3 API Endpoints
File: `backend/ml_model/main.py`

- `GET /` → `{ "message": "Hello World" }`
- `GET /testfastapi` → `{ "message": "FastAPI from ML service" }`

- `POST /predict`
  - Input JSON:
    - `{ "features": [TrackFeatures...] }`
  - `TrackFeatures` schema includes:
    - `track_id`, `artists`, `album_name`, `track_name`, `popularity`, `duration_ms`, `explicit`
    - numeric features: `danceability`, `energy`, `key`, `loudness`, `mode`, `speechiness`, `acousticness`, `instrumentalness`, `liveness`, `valence`, `tempo`, `time_signature`
    - `track_genre`
  - Output JSON:
    - `{ "genre": ["..."] }`

- `POST /get-songs`
  - Input JSON:
    - `{ "genres": ["..."] }`
  - Output JSON:
    - List of dataset rows sampled from `spotify_tracks.csv` (up to 2 per requested genre).

### 9.4 Inference Pipeline
Helper file: `backend/ml_model/helper_functions.py`

Core steps:
1. Load `scaler.pkl` and `label_encoder.pkl`.
2. For each track:
   - Drop non-feature columns.
   - Map `explicit` to 0/1.
   - One-hot encode key and meter.
   - Scale numeric columns.
3. Aggregate playlist:
   - Mean numeric features.
   - Dominant key and meter.
   - Mode for categorical fields.
4. Predict:
   - `model.predict(...)`.
   - Return top-k genres by highest probability.

### 9.5 Model Loading
File: `backend/ml_model/main.py`
- Loads a model on startup.
- Prints diagnostics:
  - Python executable path
  - TensorFlow version
  - Keras version

Known issue:
- The H5 model currently fails to load in some environments with `InputLayer` config errors (legacy serialization incompatibility). This is under active debugging.

## 10. Configuration

### 10.1 Frontend
- `frontend/.env`:
  - `REACT_APP_SPOTIFY_CLIENT_ID`

### 10.2 Backend
- `backend/.env` (do not commit):
  - `MONGO_URI` or `MONGO`
  - Potential Spotify keys (present in local file but not required for PKCE exchange as implemented, since client_id is supplied by frontend).

### 10.3 ML API
- Optional environment variable:
  - `MODEL_PATH` (path to model file)

## 11. Local Development

### 11.1 Install
- Root JS dependencies (workspaces):
  - `npm install`
- Python venv + ML dependencies:
  - `python3 -m venv .venv`
  - `source .venv/bin/activate`
  - `pip install -r requirements.txt`

### 11.2 Run
Option A: run all services from root (requires venv active so `uvicorn` is on PATH)
- `source .venv/bin/activate`
- `npm run dev`

Option B: run each service in its own terminal
- ML API: `source .venv/bin/activate && npm run ml`
- Backend: `npm run backend`
- Frontend: `npm run frontend`

## 12. Data Contracts

### 12.1 Frontend → Backend Playlist Submit
Endpoint: `POST /api/submit-playlist`
- Body JSON:
  - `playlistId`: Spotify playlist ID
  - `tracks`: array of track objects with Spotify metadata and (optionally) dataset-derived numeric features

### 12.2 Backend → ML Predict
Endpoint: `POST /predict`
- Body JSON:
  - `features`: array of fully-populated `TrackFeatures` objects

Validation constraints:
- ML API rejects `null` for numeric fields; backend filters to only complete tracks.

### 12.3 Backend → ML Get Songs
Endpoint: `POST /get-songs`
- Body JSON:
  - `genres`: list of predicted genre labels

## 13. Performance Considerations
- `GET /api/get-tracks-features` performs a full scan over `spotify_tracks.csv` per request (streaming but still linear time). For large playlists and repeated calls this is a bottleneck.
- Recommendations are sampled from the dataset; results are not stable across calls.

Potential future improvements:
- Pre-index dataset by `track_id` into an in-memory map or lightweight local DB (SQLite).
- Use Spotify Audio Features API to fill missing features for tracks not present in the dataset.

## 14. Security Considerations
- Do not commit:
  - `.venv/`
  - `frontend/.env`
  - `backend/server/.env`
  - `__pycache__/` and `*.pyc`
- Access tokens are held in memory and not persisted; this reduces exposure but requires re-login on refresh.
- CORS is permissive in backend; tighten for production.

## 15. Known Issues / Risks
- ML model load failure due to legacy serialization format incompatibilities.
- Feature coverage depends on local dataset; many Spotify tracks will have no dataset match, producing missing features.
- Mixed hostname usage (`localhost` vs `127.0.0.1`) can cause subtle issues with OAuth redirect assumptions and CORS.
- Frontend includes dependencies not used in core flow (e.g., `express` in frontend dependencies).

## 16. Suggested Next Steps
- Standardize all service URLs/hosts to `127.0.0.1` and update CORS origins accordingly.
- Resolve ML model load by aligning TensorFlow/Keras versions with the model’s serialization format, or re-export the model in a modern SavedModel / `.keras` format.
- Implement Spotify Audio Features fallback to avoid null-feature playlists.
- Add automated tests for API contracts (backend) and login flow (frontend).
