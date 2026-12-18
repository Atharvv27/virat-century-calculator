# Virat Kohli Century Calculator 🏏

Ek statistical website jo estimate karti hai ki **Virat Kohli 100 international centuries tak pahunch payenge ya nahi** — sirf unki **ODI innings** par based model ke saath (kyunki Tests aur T20Is se wo retire ho chuke hain).

> ⚠️ **Disclaimer:** Ye statistical estimate hai, guarantee nahi. Ye model sirf Kohli ki ODI innings aur curated context factors par based hai — ise prediction ya betting advice na samjhein. Har page par ye disclaimer visible hai.

---

## 1. Kya-kya hai isme (Features)

| Page | Route | Kya karta hai |
|---|---|---|
| Home | `/` | Abhi ka score (87/100), data snapshot, 100% simulation ka short summary |
| Century Calculator | `/calculator` | Remaining years + avg ODIs/year sliders → **P(100 centuries)**, expected total, P10–P90 range, Recharts histogram |
| Venue Analyzer | `/venues` | Har venue ka record, pitch type, shrunk century probability + credible interval, innings list — aur har venue ke saath Kohli ki ek asli photo (list me thumbnail, detail me banner + photo credits) |
| Opposition Analyzer | `/opposition` | Har team ke against record + century probability, detail me posterior aur innings list |
| Form Tracker | `/form` | Last N (default 10) innings ka bar/line chart with rolling average, EWMA, form factor |
| Next Match Predictor | `/next-match` | Upcoming fixtures (provider se, warna mock), weather (Open-Meteo), venue + opposition + form + innings + day/night select karke match century probability + 80% credible interval |
| What-if Scenarios | `/what-if` | Presets ("2027 World Cup tak", "2028 tak", "2030 tak full fitness", etc.) + custom combos, sab ko compare karta hai |
| Model & Backtest | `/model` | Model math, feature weights, shrinkage (κ), calibration chart, coverage table, ablations, aur backtest ki **honest reading** |
| Admin | `/admin` | `X-Admin-Key` ke saath current international centuries (aur target) update karo — count code me hardcoded nahi hai |

**Backend API endpoints (sab `/api/v1` prefix ke saath):**

`GET /health`, `GET /config`, `GET /summary`, `POST /calculator/simulate`, `GET /venues`, `GET /venues/{id}`, `GET /opponents`, `GET /opponents/{id}`, `GET /form?last_n=10`, `GET /fixtures`, `GET /fixtures/{id}/weather`, `POST /predict/next-match`, `GET /scenarios`, `POST /scenarios/compare`, `GET /model/info`, `GET /model/backtest`, `PATCH /admin/config`

Interactive docs: `http://localhost:8000/docs`

**Design note:** UI ek warm paper/scorecard editorial theme hai (cream background, ink-green text, serif headings, tricolour hairline, taped photo frames). Venue aur hero pictures **Virat Kohli ki asli photos** hain jo Wikimedia Commons aur Flickr se freely licensed (CC BY / CC BY-SA / GODL-India) li gayi hain — `frontend/public/images/kohli/` me 13 photos, metadata `frontend/src/lib/kohliPhotos.ts` me, aur credits `frontend/public/images/kohli/CREDITS.md` + `/venues` page par. Home hero par `hero-odi-century-guwahati.jpg` hai: Kohli apna pehla ODI century (105 v New Zealand, Guwahati, 28 Nov 2010) maar kar bat uthate hue (Flickr, Public.Resource.Org, CC BY 2.0). Har venue ko uske naam se deterministic tarike se ek photo assign hoti hai (same venue = same photo). Agar aapke paas apni licensed photos hain to unhe isi folder me daal kar `kohliPhotos.ts` me list update kar sakte hain.

---

## 2. Tech Stack

- **Frontend:** Next.js 16 (App Router) + React 19 + Tailwind CSS v4 + Recharts 3 → deploy target **Vercel**
- **Backend:** FastAPI + SQLAlchemy 2 + Pydantic v2 → deploy target **Render**
- **Database:** PostgreSQL in production; **SQLite locally** (`backend/data/virat.db`) — koi DB install karne ki zaroorat nahi
- **Data:** Cricsheet ODI ball-by-ball JSON (2651 matches, Kohli ki 308 ODI innings, 56 ODI centuries)
- **Weather:** Open-Meteo (free, no API key)
- **Fixtures:** CricAPI / SportMonks (configurable via env), key na ho to **mock fixtures** par graceful fallback

---

## 3. Project Structure

```
virat-century-calculator/
├── backend/
│   ├── app/
│   │   ├── main.py              # FastAPI app, CORS, routes
│   │   ├── config.py            # Settings (.env se)
│   │   ├── database.py          # SQLAlchemy engine/session (SQLite ↔ PostgreSQL)
│   │   ├── models/entities.py   # ORM tables
│   │   ├── ingestion/cricsheet.py  # Cricsheet parser + ingest logic
│   │   ├── services/            # model, simulation, backtest, analytics, weather, fixtures
│   │   ├── routers/             # meta, calculator, analysis, predict
│   │   ├── schemas/api.py       # Pydantic request/response schemas
│   │   └── scripts/             # seed, ingest_cricsheet, run_backtest, bootstrap
│   ├── migrations/001_schema.sql  # PostgreSQL DDL
│   ├── tests/                   # pytest (18 tests)
│   ├── .env.example
│   ├── requirements.txt / requirements-dev.txt
│   └── Procfile
├── frontend/
│   ├── src/app/                 # /, /calculator, /venues, /opposition, /form,
│   │                            # /next-match, /what-if, /model, /admin
│   ├── src/components/          # Navbar, Disclaimer, ui, charts
│   ├── src/lib/                 # api client, types, format helpers
│   ├── next.config.mjs
│   └── .env.example
├── notebooks/
│   ├── 01_data_pipeline.ipynb   # data download → parse → cleaned innings table
│   └── 02_model_and_backtest.ipynb  # model fit, calibration, walk-forward backtest
├── data/
│   ├── seeds/                   # venue_aliases.csv, mock_fixtures.json,
│   │                            # player_settings.json, scenario_presets.json,
│   │                            # team_short_names.json, match_day_night.csv (optional)
│   ├── raw/odis_male_json/      # Cricsheet ODI JSON (re-downloadable, gitignored)
│   └── processed/               # kohli_odi_innings.csv, backtest_report.json, PNG plots
├── docker-compose.yml           # optional: PostgreSQL + backend
├── render.yaml                  # Render Blueprint
├── start-dev.ps1                # backend + frontend ek saath start
├── .env.example                 # saare env variables ki list
└── README.md
```

---

## 4. Windows par Setup (PowerShell) — step by step

Prerequisites: **Python 3.12+** (maine 3.15 par banaya/test kiya), **Node.js 20+** (maine Node 26 par banaya).

Saare commands project root se chalayein:

```powershell
cd C:\Users\athar\virat-century-calculator
```

### 4.1 Backend venv + dependencies

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r requirements.txt -r requirements-dev.txt
Copy-Item .env.example .env
cd ..
```

> `backend/.env` me default local values already hain: SQLite DB, CORS localhost:3000, `ADMIN_API_KEY=change-me-admin-key`, `FIXTURES_PROVIDER=mock`. Production me admin key zaroor badlein.

### 4.2 Data download + DB bootstrap (ingest + seed + backtest)

Ek hi command se sab kuch (agar `data/raw/odis_male_json` khaali hai to Cricsheet se zip download karke extract bhi karta hai):

```powershell
cd backend
.\.venv\Scripts\python.exe -m app.scripts.bootstrap
```

Sirf data dobara download karna ho to:

```powershell
Invoke-WebRequest -Uri "https://cricsheet.org/downloads/odis_male_json.zip" -OutFile "..\data\raw\odis_male_json.zip"
Expand-Archive -Path "..\data\raw\odis_male_json.zip" -DestinationPath "..\data\raw\odis_male_json" -Force
```

Ya alag-alag steps (idempotent hain — dobara chalane se duplicates nahi bante):

```powershell
.\.venv\Scripts\python.exe -m app.scripts.seed              # player_settings + scenarios
.\.venv\Scripts\python.exe -m app.scripts.ingest_cricsheet  # Cricsheet JSON → DB (--recreate destructive hai)
.\.venv\Scripts\python.exe -m app.scripts.run_backtest      # walk-forward backtest → DB + report JSON
```

### 4.3 Backend server chalao

```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

Check karo: `http://localhost:8000/api/v1/health` → `{"status":"ok","db":"ok",...}`

### 4.4 Frontend setup + dev server

Naye PowerShell window me:

```powershell
cd C:\Users\athar\virat-century-calculator\frontend
Copy-Item .env.example .env.local     # optional: browser same-origin /api/v1 call karta hai, Next.js ise http://127.0.0.1:8000 par proxy karta hai
npm install
npm run dev
```

Kholo: `http://localhost:3000`

> **Shortcut:** project root se `.\start-dev.ps1` dono (backend 8000 + frontend 3000) naye windows me start kar deta hai.

> **Windows note (SWC):** Kuch machines par Application Control policy Next.js ka native SWC binary block kar deti hai. Is case me `@next/swc-wasm-nodejs` optional dependency + `next.config.mjs` automatically WASM fallback use karta hai, aur scripts `next dev/build --webpack` se chalti hain. Normal machines par native SWC hi use hota hai, koi extra step nahi.

### 4.5 Production build check

```powershell
cd frontend
npm run build
npm run start      # http://localhost:3000
```

### 4.6 Tests

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest          # 18 tests (temp SQLite, weather mocked)
```

### 4.7 Notebooks

```powershell
cd backend
.\.venv\Scripts\python.exe -m jupyter nbconvert --to notebook --execute --inplace ..\notebooks\01_data_pipeline.ipynb
.\.venv\Scripts\python.exe -m jupyter nbconvert --to notebook --execute --inplace ..\notebooks\02_model_and_backtest.ipynb
```

(Isme `nbconvert` na ho to `pip install nbformat nbclient ipykernel` — requirements-dev me hain.)

---

## 5. Model: kaise kaam karta hai (Hinglish)

Baseline: **p₀ = ODI centuries / ODI innings** = 56 / 308 = **18.18%**.

Har factor (venue, opposition, pitch type, home/away, batting first vs chasing, day/night, recent form) ke liye:

1. **Beta-Binomial shrinkage:** bucket rate baseline ki taraf khincha jata hai —
   `p_b = (C_b + κ·p₀) / (I_b + κ)`
   Bada κ = zyada shrinkage. Final: venue/opposition/pitch/split ke liye **κ = 20**, form ke liye **κ = 5**.
   80% credible interval: `Beta(C_b + κ·p₀, I_b − C_b + κ(1 − p₀))`.
2. **Damping (feature weights):** pehle factor `p_b / p₀` nikalta hai, clamp hota hai, phir weight ki power lagti hai —
   `f_b = clip(p_b / p₀, 0.5, 2.0) ** weight_b`.
   Final weights: `venue 0.35, opposition 0.10, pitch 0.10, home_away 0.25, innings 0.10, day_night 0.10, form 0.35`.
3. **Single match:** `p_ctx = clip(p₀ · Π f_b, 0.005, 0.95)`.
4. **Recent form:** last 10 innings, weights `λ^j` (λ = 0.85, recent innings ko zyada weight), κ = 5 se shrink, [0.60, 1.45] me clamp, phir weight 0.35 se damp. Form factor future innings me decay hota hai: `1 + (f_now − 1)·0.85^(t−1)`.
5. **Monte Carlo (10,000 simulations):** har path me baseline rate `p₀ ~ Beta(C+1, I−C+1)` se draw hota hai; har future innings ke liye `p_t = clip(p₀ · [1 + (f_now − 1)·0.85^(t−1)], 0.005, 0.95)`; additional centuries = Σ Bernoulli(p_t). Total = current centuries (config se) + additional. P10/P50/P90 seedhe simulated totals se aate hain — isliye site par kabhi single number nahi, hamesha **80% range** dikhti hai.
6. **Pitch type** ek manually curated seed (`data/seeds/venue_aliases.csv`) se aata hai kyunki Cricsheet me nahi hota. **Day/night** ke liye `match_day_night.csv` abhi khaali hai, isliye wo factor transparently neutral (1.0) hai.

### Backtest (walk-forward) — final numbers

Method: expanding window, 150 innings se shuru, har 10 innings par cutoff, agle **20 innings** predict, 10,000 simulations per cutoff, seed 12345. **14 cutoffs, 280 out-of-sample per-innings predictions.**

| Metric | Model | Baseline |
|---|---|---|
| Brier score (kam = better) | 0.17119 | 0.17200 |
| Brier Skill Score (BSS) | **+0.00473** | — |
| Log loss | 0.52931 | 0.53214 |
| ROC-AUC | 0.49015 | 0.5 (random) |
| ECE (8 quantile bins) | 0.06954 | — |
| Mean predicted vs observed rate | 17.51% | 21.43% |
| 80% count-interval coverage | **11/14 = 78.57%** (nominal 80%) | — |
| Mean centuries / 20-innings window | predicted 3.51 vs actual 4.29 | — |

Ablation (`delta = Brier(without) − Brier(full)`, positive = factor madad karta hai):

| Factor | Delta Brier |
|---|---|
| venue | +0.000343 |
| opposition | −0.000199 |
| pitch | −0.000316 |
| home_away | +0.000109 |
| innings | −0.000048 |
| day_night | 0.000000 |
| form | +0.000781 |

### Backtest ki honest reading (padhna zaroori hai)

- **Baseline hi asli hero hai.** Per-innings century predict karna inherently noisy hai (rate ~18%). Damped factors sirf halka gain dete hain: **BSS ≈ +0.005** — ye statistically bada improvement nahi hai.
- **Undamped factors overfit hue.** Pehle saare factors full weight 1.0 aur chhoti κ ke saath BSS ≈ **−0.10** nikla aur predictions overconfident (0.60 tak) thi. Isliye strong shrinkage (κ = 20) aur damping weights use kiye gaye.
- **Tuning caveat:** feature weights walk-forward backtest dekhkar tune kiye gaye hain, isliye +0.005 BSS me thodi mild optimism ho sakti hai.
- **Discrimination weak hai** (AUC ≈ 0.49): venue/opposition/form se innings-level ordering barely improve hoti hai. Isliye "is match me century pakki hai" jaisa koi daava mat karna.
- **Ranges meaningful hain:** 80% count-level intervals ne 11/14 windows cover kiye (78.6% vs nominal 80%), isliye calculator ke P10–P90 ranges bharose ke saath use ho sakte hain.
- Ye saara detail site ke `/model` page par bhi published hai (`GET /api/v1/model/backtest`), aur reproducible hai: `python -m app.scripts.run_backtest`.

---

## 6. Configuration & Secrets

Saare secrets sirf `.env` / `.env.local` me — repo me kabhi commit mat karo (`.gitignore` me `.env*` already ignored hai, sirf `.env.example` committed hai).

| Variable | Kahan | Default | Kya hai |
|---|---|---|---|
| `DATABASE_URL` | `backend/.env` | `sqlite:///./data/virat.db` | SQLite local; Postgres prod (`postgres://` aur `postgresql://` dono chalte hain) |
| `DATABASE_URL_OVERRIDE` | Vercel env | khaali | Optional explicit override (Vercel marketplace integration `DATABASE_URL` manage karta hai, isliye runtime par ye prefer hota hai) |
| `FRONTEND_ORIGINS` | `backend/.env` | `http://localhost:3000,http://127.0.0.1:3000` | CORS allowed origins (comma-separated) |
| `ADMIN_API_KEY` | `backend/.env` | `change-me-admin-key` | Admin PATCH ke liye `X-Admin-Key` header. **Production me strong random value rakho** |
| `CRON_SECRET` | `backend/.env` / Vercel env | khaali | Vercel Cron ise `Authorization: Bearer <CRON_SECRET>` header me bhejta hai `/api/v1/cron/refresh` par. Khaali ho to cron secret se auth disabled (sirf admin key se trigger) |
| `CRICSHEET_ODI_URL` | `backend/.env` | `https://cricsheet.org/downloads/odis_male_json.zip` | Auto-refresh ka Cricsheet ODI archive (free, koi API key nahi) |
| `FIXTURES_PROVIDER` | `backend/.env` | `mock` | `mock` / `cricapi` / `sportmonks` |
| `CRICAPI_KEY` | `backend/.env` | khaali | CricAPI key (optional) |
| `SPORTMONKS_KEY` | `backend/.env` | khaali | SportMonks key (optional) |
| `OPEN_METEO_BASE_URL` | `backend/.env` | `https://api.open-meteo.com/v1/forecast` | Weather API (key nahi chahiye) |
| `HTTP_TIMEOUT_SECONDS` | `backend/.env` | `10` | External API timeout |
| `MODEL_VERSION`, `SIMULATIONS` | `backend/.env` | `v1.0`, `10000` | Model metadata / Monte Carlo paths |
| `BACKEND_URL` | `frontend/.env.local` | `http://127.0.0.1:8000` | Server-side origin jise Next.js `/api/*` rewrites proxy karte hain (browser same-origin `/api/v1` hi call karta hai; local + tunnel dono ke liye kaafi) |
| `NEXT_PUBLIC_API_BASE_URL` | `frontend/.env.local` | `/api/v1` | Browser API base. Default relative `/api/v1` (same-origin proxy). Vercel par direct backend URL bhi set kar sakte ho. **Build-time variable hai** |

### Fixtures & Weather behaviour

- `FIXTURES_PROVIDER=mock` (default): `data/seeds/mock_fixtures.json` se 5 sample upcoming India ODIs (mock lat/lon ke saath) — bina kisi key ke site fully kaam karti hai.
- `cricapi` / `sportmonks`: key `backend/.env` se aati hai. Key missing ho, provider fail ho, ya response parse na ho to API **automatically mock fixtures par fall back** karta hai aur response me `source: "mock", is_mock: true` batata hai.
- Weather: Open-Meteo se sirf **~15 din aage** ka forecast milta hai aur tabhi jab venue ke lat/lon DB me hon. Warna `weather: null` / `{available:false, reason}` aata hai (circuit breaker ke saath, taaki weather service down ho to site slow na ho). Results `weather_snapshots` table me cache hote hain.

---

## 7. Admin: centuries count (automatic + manual override)

Count `player_settings` table se aata hai (initial seed: `data/seeds/player_settings.json` → **87 / 100**). Live site par ye **apne aap update** hota hai — kuch manual karne ki zaroorat nahi:

- Vercel Cron rozana `02:30 UTC` (8:00 AM IST) par `GET /api/v1/cron/refresh` call karta hai.
- Wo Cricsheet ke men's ODI archive ka `Last-Modified`/`ETag` check karta hai, zip download karta hai, aur sirf naye match IDs import karta hai (existing skip).
- International centuries = `non-ODI offset` (pehli sync par capture: Test + T20I = 31) + `ODI centuries in DB`. Ye count sirf upar jaata hai, kabhi ghatta nahi.
- Naye match aane par walk-forward backtest bhi automatically dubara run hota hai.
- Koi bhi failure (network, Cricsheet down, bad zip) par purana data untouched rehta hai, site chalti rehti hai, aur error `sync_state.last_error` me dikhta hai (`/admin` page ke Auto-update card par).

**Manual override (sirf zaroorat pade tabhi):** Admin page `/admin` kholo, admin key + naya count daalo, Save. Ya:

```powershell
curl.exe -X PATCH https://virat-century-api.vercel.app/api/v1/admin/config `
  -H "Content-Type: application/json" `
  -H "X-Admin-Key: <ADMIN_API_KEY>" `
  -d '{\"current_centuries\": 88, \"note\": \"Manual override\"}'
```

Turant refresh karwana ho to: `POST /api/v1/cron/refresh` with `X-Admin-Key` (ya `Authorization: Bearer <CRON_SECRET>`). Galat/missing key par `401`. Update ke baad calculator, home, what-if sab turant naya count use karte hain. Note: `/admin` page par key sirf React state me rehti hai — browser storage me save nahi hoti.

---

## 8. Deployment

### 8.0 Permanent live deployment (Vercel — current)

Site ab Vercel par permanently live hai; laptop/server band hone ke baad bhi chalti hai:

- **Public link:** https://virat-century-calculator.vercel.app
- **Frontend project:** `virat-century-calculator` (root `frontend`, env `BACKEND_URL=https://virat-century-api.vercel.app` — build-time rewrite target).
- **Backend project:** `virat-century-api` (root `backend`, FastAPI Python function via Services config, region `bom1`, maxDuration 300s, env `ADMIN_API_KEY` + `CRON_SECRET`).
- **Database (permanent):** Neon PostgreSQL in **Singapore (`sin1`)** — Vercel Marketplace storage `virat-century-db-sin` connected to `virat-century-api` (closest Neon region to the `bom1` function, so queries are ~4x faster than the earlier US-East DB). Runtime `DATABASE_URL_OVERRIDE` (secret on `virat-century-api`) points to the Singapore pooled URL; old `virat-century-db` is kept only as an unused backup. Local SQLite `backend/data/virat.db` sirf dev/tests ke liye hai.
- **Speed:** read-only GET endpoints send short `Cache-Control` (`max-age=10, s-maxage=60, stale-while-revalidate=300`), so Vercel Edge caches them; home page uses one aggregated `GET /api/v1/home` request. Admin/cron/predict/mutations are never cached.
- **Auto-update (zero manual work):** `backend/vercel.json` me Vercel Cron `/api/v1/cron/refresh` (daily `30 2 * * *`) + `CRON_SECRET`. Service `app/services/refresh.py` me hai: Cricsheet HEAD compare → naya zip download → sirf naye matches ingest → `current_centuries = non-ODI offset + ODI centuries` (only increases) → backtest rerun. Postgres advisory lock overlap rokta hai; error par purana data safe.
- **Admin page:** `/admin` par live config ke saath Auto-update card (last checked/success/change/new matches/error) dikhta hai.
- **Ek baar ka migration (already done):** local SQLite → Neon ke liye `python -m app.scripts.push_sqlite_to_postgres --source data/virat.db --target "<postgres-url>"` (agar local Windows par psycopg binary blocked ho to `pg8000` install karke target ko `postgresql+pg8000://` se do).
- **Deploy commands:** `backend` folder se `npx vercel deploy --prod --yes`, `frontend` folder se wahi. Env vars Vercel dashboard/CLI se manage hote hain (`vercel env ...`). Runtime data update ke liye redeploy ki zaroorat **nahi** hai.

### 8.1 Backend on Render (+ PostgreSQL) — alternative

Repo me `render.yaml` (Blueprint) hai:

- Web service `virat-century-api` (rootDir `backend`, build `pip install -r requirements.txt`, start `uvicorn app.main:app --host 0.0.0.0 --port $PORT`, health check `/api/v1/health`).
- Managed PostgreSQL `virat-century-db`; `DATABASE_URL` automatically inject hota hai.
- Manual setup kar rahe ho to: New → Web Service → root directory `backend`, Start Command `uvicorn app.main:app --host 0.0.0.0 --port $PORT` (ya `Procfile`), Python version `3.12.x` (ye `requirements.txt` ke saath tested-compatible hai), aur ek PostgreSQL instance banao jiska Internal Database URL `DATABASE_URL` me daalo.
- Env vars dashboard me set karo: `FRONTEND_ORIGINS=https://<your-vercel-app>.vercel.app`, `ADMIN_API_KEY=<strong random>`, `FIXTURES_PROVIDER=mock` (ya provider + key).
- **Pehli deploy ke baad ek baar** Render Shell me:
  ```bash
  python -m app.scripts.bootstrap
  ```
  Ye Cricsheet zip download karke, parse karke, seed karke backtest bhi chala dega. `psql` available ho to `backend/migrations/001_schema.sql` manually bhi chala sakte ho (warna SQLAlchemy tables khud bana deta hai).

### 8.2 Frontend on Vercel

- New Project → root directory `frontend` (framework auto-detect Next.js; build `npm run build`).
- **Recommended:** set `BACKEND_URL=https://<your-backend>.onrender.com` (Production + Preview). Browser same-origin `/api/v1` call karta hai aur Vercel ka server rewrite usse Render backend par bhej deta hai — CORS ki zaroorat nahi. Ye build-time par evaluate hota hai, isliye backend URL badle to redeploy karo.
- **Alternative (direct browser-to-API):** `NEXT_PUBLIC_API_BASE_URL=https://<your-backend>.onrender.com/api/v1` (build-time). Is case me Render ka `FRONTEND_ORIGINS` Vercel URL allow karna chahiye.
- Deploy ke baad backend ka `FRONTEND_ORIGINS` Vercel URL(s) par update karo aur Render service restart karo (direct API route ke liye zaroori; proxy route me bhi harmless).

### 8.3 Docker (optional)

Docker installed ho to root se:

```powershell
docker compose up --build
```

Ye PostgreSQL + backend chalata hai aur `python -m app.scripts.bootstrap` khud chala deta hai. Frontend host par `cd frontend; npm run dev` se chalao. Local dev ke liye Docker ki zaroorat nahi.

### 8.4 Friends ko temporary link se share karna (tunnel)

Local laptop se ek public link chahiye to backend (8000) + frontend (3000) chalne ke baad ek tunnel sirf port 3000 par kholo:

```powershell
# Cloudflare quick tunnel (cloudflared install hona chahiye)
cloudflared tunnel --url http://localhost:3000
# ya fallback:
npx localtunnel --port 3000
```

Jo `https://...trycloudflare.com` (ya `https://...loca.lt`) URL mile, wahi friends ko bhejo. Browser sirf port 3000 se baat karta hai (API `/api/v1` same-origin proxy se backend tak jaati hai), isliye ek hi tunnel kaafi hai. Quick tunnel URL temporary hota hai aur tab tak kaam karta hai jab tak laptop + dono servers + tunnel process chal rahe hain.

---

## 9. Data & Seeds

- **Raw:** Cricsheet `odis_male_json.zip` → 2651 ODI JSON files (`data/raw/odis_male_json/`, gitignored).
- **Seeds:**
  - `data/seeds/venue_aliases.csv` — 78 raw venue names → 72 canonical venues, pitch type, city/country; 5 upcoming mock venues ke lat/lon.
  - `data/seeds/mock_fixtures.json` — 5 sample upcoming India ODIs.
  - `data/seeds/player_settings.json` — `current_centuries: 87`, `target_centuries: 100`.
  - `data/seeds/scenario_presets.json` — 4 what-if presets.
  - `data/seeds/team_short_names.json` — team display short names.
  - `data/seeds/match_day_night.csv` — optional (header-only → day/night factor neutral).
- **Processed:** `kohli_odi_innings.csv`, `backtest_report.json`, `distribution_example.png`, `calibration_plot.png` — notebooks se generate hote hain.

### Naya data update karna (future matches)

**Live site par kuch nahi karna:** Vercel Cron rozana Cricsheet se naye ODI matches import karta hai, century count khud badhata hai, aur backtest rerun karta hai. Status `/admin` page aur `/api/v1/health` par dikhta hai.

**Local dev me manually (optional):**

1. Cricsheet se naya `odis_male_json.zip` download karke extract karo (Step 4.2 command).
2. `python -m app.scripts.ingest_cricsheet` (naye matches insert honge, purane skip).
3. `python -m app.scripts.run_backtest` (naya backtest store hoga, site ke `/model` page par turant update).
4. `python -m app.scripts.bootstrap` bhi yahi sab safe re-run karta hai.

**Emergency refresh (live):** `POST https://virat-century-api.vercel.app/api/v1/cron/refresh` with `X-Admin-Key` header.

---

## 10. Limitations (sach-sach)

- Model sirf **ODI innings** par based hai; future me formats/roles badal sakte hain (fitness, workload, retirement, team schedule).
- Calculator future innings me participation/abandonment ignore karta hai (har scheduled match = 1 innings assumption).
- Factors **heavily damped** hain kyunki undamped version overfit hua; isliye venue/opposition/form ke numbers baseline ke kareeb hain — ye design choice hai, bug nahi.
- Pitch type curated metadata hai (Cricsheet me nahi hota), day/night data abhi available nahi.
- Recent form sirf last 10 innings ki century/non-century binary dekhti hai (runs/strike-rate ka use baseline me nahi).
- BSS +0.005 aur AUC 0.49 — per-innings discrimination weak hai; count-level ranges (P10–P90) zyada meaningful hain.
- CricAPI/SportMonks integration key ke bina live verify nahi hua (mock fallback tested hai); weather sirf ~15 din aage available hai.
- Ye site kisi prediction, betting ya financial advice ke liye nahi hai.

---

## 11. Disclaimer

**Ye statistical estimate hai, guarantee nahi.** Ye model sirf Kohli ki ODI innings aur curated context factors par based hai — ise prediction ya betting advice na samjhein.
