# AGENTS.md

## Repo map
- `src/` — React 18 SPA (Create React App / `react-scripts` 5, Redux Toolkit, CSS Modules). Dev server on port 3000.
- `back/` — **active** backend: Express 4 + MongoDB Node driver (no Mongoose) on port 3001. Most routes live in `back/app.js`; all DB access is in `back/DAO/mongo.js`.
- `backPG/` — stale, unused copy of the backend (despite README mentioning PostgreSQL). Do not edit or copy from it.
- `ml/` — Python recommender pipeline (`embed_items.py`, `train_ncf.py`, `external_datasets.py`, `train_external.py`, `content_model.py`, `train_content.py`, `hybrid_model.py`, `train_hybrid.py`, `run_experiments.py`, tests), local venv in `ml/.venv/`; public datasets/cache live in gitignored `ml/data/`.
- `.clinerules/PROJECT_GUIDE.md` — tracked, detailed architecture/bug notes (predates the ML/interaction-logging work).
- `RECOMMENDATIONS_PLAN.md` — current ML recommender roadmap, verified state, and next steps.
- `EXPERIMENTS_REPORT.md` — краткий итоговый отчёт для диплома (архитектура, параметры, метрики, таблицы); SVG-графики в `ml/report_plots/` строятся `ml/make_report.py` из `ml/metrics_experiments.json`.
- `build/` — generated CRA output; backend does not serve it.

## Commands (from repo root unless noted)
- Backend: `cd back; node app.js` or `npx nodemon app.js`. Run from `back/` because `PUBLIC_DIR=public` in `.env` is relative. Requires local MongoDB (`back/.env`: `127.0.0.1:27017`, DB `store`).
- Product images: from `back/`, `node generate-product-images.js` regenerates category-specific SVG illustrations in `back/public/products/<itemId>.svg` for all `catalogue` items and updates each `img` URL (`SERVER_URL` + `/products/<itemId>.svg`); the generated directory is gitignored.
- Frontend: `npm start` (port 3000). `npm run build` produces static files only.
- Frontend lint: `npm run lint` / `npm run lint:fix` — covers only `src/**/*.{js,jsx}`. Backend has no lint script/test script.
- Frontend test: `npm test -- --watchAll=false` (only `src/App.test.js`).
- Backend recommendations test (from `back/`): `node --test test-recommendations.js` (12 tests, no DB required).
- ML tests (must run from `ml/` because the tests import local modules): `ml\.venv\Scripts\python.exe -m unittest test_train_ncf test_external test_content_model test_hybrid_model -v` (18 tests).
- Report plots: `ml\.venv\Scripts\python.exe ml\make_report.py` (from root or `ml/`) reads `ml/metrics_experiments.json` and regenerates SVGs in `ml/report_plots/` used by `EXPERIMENTS_REPORT.md`.
- On this Windows setup `npm.ps1` can be blocked by PowerShell execution policy; use `npm.cmd` if needed.

## Gotchas
- Frontend API base URL is hardcoded as `http://localhost:3001/` in `src/APIHandlers/Utils.js`, `src/components/Profile/Auth/Auth.jsx`, and `src/components/Profile/Registration/Registration.jsx`. Changing backend `PORT`/`SERVER_URL` requires editing these too.
- Auth uses JWT in cookie `storeToken` (`TOKEN_NAME`); frontend sends `credentials: "include"`, backend CORS is restricted to `CLIENT_URL`.
- `authFilter` (`back/filters/authFilter.js`) is global and runs after `body-parser`, writing `req.body.user = decoded` (not `req`). Public prefixes: `/catalogue*`, `/auth`, `/registration`, `/recommendations`, `/popular`.
- Server role checks are incomplete: admin routes use `roleFilter("admin")`, but catalogue writes (`POST/PUT/DELETE /catalogue`) only require a valid token; moderator restriction is client-side (`src/components/Catalogue`). Do not assume role enforcement server-side.
- User favorite field naming differs: DB stores `favorites`; API/frontend expose `favs`. `registrate()` inserts `favs: []`, while favorites reads/writes use `favorites`.
- Order dates are stored as `"d.m.YYYY"` strings; report date filtering converts both strings and ISO inputs in `DAO.toDayNumber`.
- `back/.env` and `backPG/.env` are committed with dev secrets (`TOKEN_SECRET=topsecret`); `back/public` product images are generated/uploaded static files. Do not add real secrets.
- `.eslintrc.json` is gitignored/untracked locally (tracked lint config is `package.json` `eslintConfig`); `.pretiierrc` is a tracked typo filename. Prettier semicolon setting conflicts with eslint `semi: always`.
- `src/APIHandlers/OrdersAPI.js` references a nonexistent `DELETE /orders` route; don't assume every frontend API helper has a backend endpoint.

## ML / recommendation pipeline
- Python venv: `ml/.venv/Scripts/python.exe` (Windows). ML scripts read `DB_URL`/`DB_NAME` from `back/.env`.
- Typical data flow from `back/`: `node seed-generate.js` (demo catalogue/users/orders; downloads images to `back/public`), `node backfill-interactions.js` (existing history -> `interactions`; no-op if collection is non-empty), `node generate-interactions.js [count]` (adds new synthetic users/events each run, default 1000).
- Then from repo root: `ml\.venv\Scripts\python.exe ml\embed_items.py` (writes `item_vectors`, MiniLM sentence embeddings). Legacy NCF: `ml\.venv\Scripts\python.exe ml\train_ncf.py` (writes gitignored `ml/metrics.json`); `--publish` replaces collection `mlvectors` (kept for rollback/experiments only).
- Real-data benchmarks: `ml\train_external.py --dataset movielens|retailrocket` converts public data (gitignored `ml/data/`) to events and writes `ml/metrics_*.json`; ID embeddings are benchmark-only and not published. Transferable content model: `ml\train_content.py` trains `ContentTwoTower` on MiniLM item content (`MovieLens -> store zero-shot -> store fine-tune/scratch`), writes `ml/metrics_content.json`; `--publish` would export `content_vectors` and `content_model` (not run yet).
- Best clean store model: `ml\train_hybrid.py --features category --epochs 40 --dropout 0.0 --popularity-weight 0.0 --seeds 1,7,42,123,2024 --quiet` (`--eval valid|test`) trains a score-averaging 5-seed category two-tower using only train-pair negatives; reports go to gitignored `ml/metrics_hybrid_valid.json` / `ml/metrics_hybrid_test.json`. Clean results: validation HR@8 0.4995/NDCG 0.2710, test 0.5033/0.2844 (synth 0.5280/0.2986; legacy ~chance), close to oracle estimate ~0.509; no overfitting detected. Diploma experiment suite (`run_experiments.py`) also shows category-only beats ID/content blends; dropout 0.2 is comparable on validation within noise. `train_ncf`/`train_content`/`train_external` still use all-known-pair negative pools, so their store/benchmark numbers are slightly optimistic vs clean hybrid protocol. Published: `ml\train_hybrid.py ... --publish` writes `mlvectors_v2` (1203 docs, 5 vectors per user/item, model `category-ensemble-v1`); backend reads it by default.
- Diploma experiment suite: `ml\.venv\Scripts\python.exe ml\run_experiments.py --suite baselines|architectures|hyperparams|confirm|epochs|final` (run from root) writes ignored `ml/metrics_experiments.json` and `.csv` (70 rows: baselines, feature/architecture ablations, hyperparameter grid, 5-seed confirmations, epoch curve, ensemble sizes, final valid/test). `ml\train_hybrid.py` has `on_epoch` callback and `--seeds` score-averaging ensemble support.
- Backend logs `view`/`fav`/`cart_add`/`order`/`review` events into `interactions` (`DAO.logInteraction`). Runtime recommendation logic lives in `back/recommendations.js` (`RecommendationService`) and DAO getters with a 120 s TTL cache (`ML_CACHE_TTL_MS`). Routes: `GET /recommendations` (optional JWT; ML `dot` ensemble → pseudo-profile → `favCategories` → popular → latest), `GET /popular`, `GET /catalogue/:itemId/similar` (MiniLM `item_vectors` cosine → category Jaccard). Env overrides: `ML_VECTORS_COLLECTION` (default `mlvectors_v2`), `ML_ACTIVE_MODEL` (default `category-ensemble-v1`); rollback uses `mlvectors` + `two-tower-v1`. Store interactions are mostly synthetic (1000 `synth_*` users); 53 legacy-seed users provide 906 backfilled events. See `RECOMMENDATIONS_PLAN.md` for benchmarks, caveats, and the accepted decision record.
- Frontend recommender UI: `MainPage/Catalogue` tabs request `/recommendations` and `/popular`; `ItemCard` requests `/catalogue/:id/similar` and renders `<Item>` cards; `Cart` loads `/catalogue` when Redux is empty and passes `/recommendations` items to `Recommends`; `App` passes `authReady` to `Cart` to avoid premature redirect on direct `/cart` navigation.
