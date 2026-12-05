# FleetPulse

**Real-time connected-vehicle analytics on real driving data.** A live map, automatic alerts, second-by-second trip replay and an AI chat that answers questions about the fleet. It runs on **4.43 million real OBD-II readings** from **349 cars** driven in Ann Arbor, Michigan.

**Live demo:** [fleetpulse-amber.vercel.app](https://fleetpulse-amber.vercel.app) · **Stack:** React · Node.js · Express · PostgreSQL · ClickHouse · Gemini

[![CI](https://github.com/HarshJ05/fleetpulse/actions/workflows/ci.yml/badge.svg)](https://github.com/HarshJ05/fleetpulse/actions/workflows/ci.yml)

---

## What it does

| Page | What you can do |
|---|---|
| **Live** | A full-screen map of 60 vehicles with a docked triage panel. The **andon board** under the top bar has one light per vehicle, grouped with a count over each group: hatched red = breaking a rule right now, violet = broke one earlier on this trip, amber = idling, green = driving, outlined = parked. Pause the replay or run it at 4× / 16×, find any unit from the top bar, and switch between light and dark themes. |
| **Overview** | Fleet KPIs, distance and harsh brakes per day, fuel efficiency by powertrain, and a live **benchmark** of raw data vs the materialized view. |
| **Alerts** | Trips that broke a rule (speeding > 120 km/h, > 10 min idling, ≥ 3 harsh brakes). Edit a threshold and the alerts are recalculated instantly (your edits stay in your browser, so other visitors still see the defaults). Acknowledge an alert with a note, tick several rows to acknowledge them together, or press A on a focused row. |
| **Trips** | All 6,631 trips in a sortable, filterable table that only renders the visible rows. |
| **Trip replay** | Play a trip back on the map at 10–60× speed, with a speed chart, the speeding line and every harsh brake marked. Click a brake to jump to it. |
| **Vehicles** | 349 vehicles (petrol, hybrid, plug-in, electric) with their totals and history. |
| **Ask your fleet** | Ask a question in plain English. The AI writes the SQL, a safety check makes sure it is read-only, and the result comes back as a chart and table. |

## Architecture

```
 Vehicle Energy Dataset (CSV, 8 weeks)
          │  data-prep/prepare.py  (clean, compute distance / acceleration / harsh brakes)
          ▼
 Parquet files ──► ClickHouse ──────────────┐   readings (4.4M rows)
                   │  materialized views     │   trip_summary  (1 row per trip)
                   │  update on every insert │   fleet_daily   (1 row per vehicle per day)
                   │                         │   live_replay   (60-minute loop of real trips)
                   ▼                         │
 PostgreSQL ◄── vehicles, alert_rules, alert_acks (things people edit)
          │                                  │
          └──────────► Express API ◄─────────┘   /api/live, /overview, /trips, /alerts, /rules, /ask, /benchmark
                           │
                           ▼
                   React (Vite) dashboard     polls /api/live every 2 s, React Query cache, lazy-loaded pages
```

**Why two databases?** PostgreSQL handles small, frequently edited, relational data: rules and acknowledgements need transactions and foreign keys. ClickHouse handles millions of append-only, time-stamped readings and aggregates them very fast, because it is a column store that only reads the columns a query needs.

**How "live" works without a background process:** the server maps the current time onto a 60-minute loop of real recorded trips (`now % 60 min`). Every visitor sees the same positions, and it runs on serverless hosting. The UI labels it as a replay of 2017 data.

## Measured results

| What | Result |
|---|---|
| Daily fleet report from raw readings vs `fleet_daily` materialized view | **≈17× faster** (≈170 ms → ≈10 ms on ClickHouse Cloud, median of 5 runs), **898× fewer rows read** (4,427,585 → 4,931) |
| `/api/live` (60 vehicles) | ~25 ms |
| `/api/overview` (4 queries in parallel) | ~20–85 ms |
| Trips table | 6,631 rows, ~20 DOM rows rendered at a time (virtualized) |

Measured on the live ClickHouse Cloud service (local ClickHouse 24.8 gave 17–19×). You can rerun it on the Overview page ("Run benchmark").

## AI chat safety (text-to-SQL)

AI-written SQL is never trusted. It passes two layers before it runs:

1. **`server/ai/sqlGuard.js`** accepts only a single `SELECT`/`WITH` statement on the approved tables. It rejects write and DDL keywords, `SETTINGS`/`FORMAT`/`INTO OUTFILE`, system tables, database prefixes and table functions that reach files, URLs or other servers (`url()`, `file()`, `s3()`, `remote()` …). It always wraps the query in `LIMIT 200`.
2. **ClickHouse runs the query with `readonly=2`**, a 10 s time limit and row and memory caps, so even a query that slipped past layer 1 cannot write anything.

Without a `GEMINI_API_KEY`, the chat runs in **demo mode** with six prepared questions, which go through the same guard. With a key, it uses `gemini-3.5-flash-lite` (fastest) with low thinking, and falls back to bigger models if one is slow or busy.

## Run it locally

Requirements: Node 20+, Python 3.10+ (only for data prep), a PostgreSQL and a ClickHouse server.

```bash
npm install
cp .env.example .env          # point DATABASE_URL and CLICKHOUSE_URL at your servers
npm run setup-db              # creates tables, loads data/ into both databases (~30 s)
npm run dev                   # API on :3001, website on http://localhost:5173
npm test                      # 37 tests (SQL guard, API routes, live rule state, replay position, caching, AI fallback and timeouts)
```

To rebuild the data from the original dataset: download the weekly CSVs from [github.com/gsoh/VED](https://github.com/gsoh/VED), then run `python data-prep/prepare.py <csv-folder> <xlsx-folder>`.

## Deploy (Vercel + Neon + ClickHouse Cloud)

One Vercel project serves the static site and runs the Express app as a serverless function (`api/index.js`). Set `DATABASE_URL`, `CLICKHOUSE_URL`, `CLICKHOUSE_USER`, `CLICKHOUSE_PASSWORD`, `CLICKHOUSE_DB` and optionally `GEMINI_API_KEY`. The build runs `scripts/setup-db.js`, which creates the tables and loads the data the first time.

## Project structure

```
data-prep/prepare.py     VED CSV → cleaned Parquet + live loop + vehicle list
db/clickhouse.sql        tables + materialized views
db/postgres.sql          vehicles, alert rules, acknowledgements
server/app.js            Express app (helmet, rate limits, JSON errors)
server/routes/           live, fleet, trips, alerts, ask
server/ai/               SQL guard + Gemini text-to-SQL
web/src/                 React app (pages/, components/, styles.css)
tests/                   Vitest + Supertest with fake databases
GUIDE.md                 plain-language walkthrough of how everything works
```

## Data and credits

Vehicle Energy Dataset (VED): G. S. Oh, D. J. LeBlanc, H. Peng, *IEEE T-ITS*, 2020 ([github.com/gsoh/VED](https://github.com/gsoh/VED), Apache-2.0). It covers 1 Nov – 26 Dec 2017. Fuel for petrol cars is estimated from the mass-air-flow sensor where the logger did not record fuel rate. Map tiles © Esri, © OpenStreetMap contributors.
