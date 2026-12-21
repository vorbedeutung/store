# AGENTS.md

## Repo map
- `src/` — React 18 SPA (Create React App / `react-scripts` 5, Redux Toolkit, CSS Modules). Dev server on port 3000.
- `back/` — **active** backend: Express 4 + MongoDB Node driver (no Mongoose) on port 3001. Most routes live in `back/app.js`; all DB access is in `back/DAO/mongo.js`.
- `backPG/` — stale, unused copy of the backend (despite README mentioning PostgreSQL). Do not edit or copy from it.
- `ml/` — Python recommender pipeline (`embed_items.py`, `train_ncf.py`, `test_train_ncf.py`), local venv in `ml/.venv/`.
- `.clinerules/PROJECT_GUIDE.md` — tracked, detailed architecture/bug notes (predates the ML/interaction-logging work).
- `RECOMMENDATIONS_PLAN.md` — current ML recommender roadmap, verified state, and next steps.
- `build/` — generated CRA output; backend does not serve it.

## Commands (from repo root unless noted)
- Backend: `cd back; node app.js` or `npx nodemon app.js`. Run from `back/` because `PUBLIC_DIR=public` in `.env` is relative. Requires local MongoDB (`back/.env`: `127.0.0.1:27017`, DB `store`).
- Frontend: `npm start` (port 3000). `npm run build` produces static files only.
- Frontend lint: `npm run lint` / `npm run lint:fix` — covers only `src/**/*.{js,jsx}`. Backend has no lint script/test script.
- Frontend test: `npm test -- --watchAll=false` (only `src/App.test.js`; no backend test suite).
- ML tests (must run from `ml/` because the test imports `train_ncf`): `ml\.venv\Scripts\python.exe -m unittest test_train_ncf -v`.
- On this Windows setup `npm.ps1` can be blocked by PowerShell execution policy; use `npm.cmd` if needed.

## Gotchas
- Frontend API base URL is hardcoded as `http://localhost:3001/` in `src/APIHandlers/Utils.js`, `src/components/Profile/Auth/Auth.jsx`, and `src/components/Profile/Registration/Registration.jsx`. Changing backend `PORT`/`SERVER_URL` requires editing these too.
- Auth uses JWT in cookie `storeToken` (`TOKEN_NAME`); frontend sends `credentials: "include"`, backend CORS is restricted to `CLIENT_URL`.
- `authFilter` (`back/filters/authFilter.js`) is global and runs after `body-parser`, writing `req.body.user = decoded` (not `req`). Public prefixes: `/catalogue*`, `/auth`, `/registration`, `/recommendations`.
- Server role checks are incomplete: admin routes use `roleFilter("admin")`, but catalogue writes (`POST/PUT/DELETE /catalogue`) only require a valid token; moderator restriction is client-side (`src/components/Catalogue`). Do not assume role enforcement server-side.
- User favorite field naming differs: DB stores `favorites`; API/frontend expose `favs`. `registrate()` inserts `favs: []`, while favorites reads/writes use `favorites`.
- Order dates are stored as `"d.m.YYYY"` strings; report date filtering converts both strings and ISO inputs in `DAO.toDayNumber`.
- `back/.env` and `backPG/.env` are committed with dev secrets (`TOKEN_SECRET=topsecret`); `back/public` product images are generated/uploaded static files. Do not add real secrets.
- `.eslintrc.json` is gitignored/untracked locally (tracked lint config is `package.json` `eslintConfig`); `.pretiierrc` is a tracked typo filename. Prettier semicolon setting conflicts with eslint `semi: always`.
- `src/APIHandlers/OrdersAPI.js` references a nonexistent `DELETE /orders` route; don't assume every frontend API helper has a backend endpoint.

## ML / recommendation pipeline
- Python venv: `ml/.venv/Scripts/python.exe` (Windows). Both Python scripts read `DB_URL`/`DB_NAME` from `back/.env`.
- Typical data flow from `back/`: `node seed-generate.js` (demo catalogue/users/orders; downloads images to `back/public`), `node backfill-interactions.js` (existing history -> `interactions`; no-op if collection is non-empty), `node generate-interactions.js [count]` (adds new synthetic users/events each run, default 1000).
- Then from repo root: `ml\.venv\Scripts\python.exe ml\embed_items.py` (writes `item_vectors`, MiniLM sentence embeddings) and `ml\.venv\Scripts\python.exe ml\train_ncf.py` (writes gitignored `ml/metrics.json`); add `--publish` to train on all pairs and atomically replace collection `mlvectors`.
- Backend logs `view`/`fav`/`cart_add`/`order`/`review` events into `interactions` (`DAO.logInteraction`), but `/recommendations` still uses the `favCategories` heuristic and does not read `mlvectors` or `item_vectors` yet.
