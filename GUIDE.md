# FleetPulse: the plain-language guide

Read this before any interview. It explains every part of the project in simple words, why it was built that way, and the questions you are likely to be asked.

---

## 1. The project in 30 seconds (say this out loud)

> "FleetPulse is a real-time fleet analytics dashboard built on real driving data: 4.4 million OBD-II readings from 349 cars in Michigan. It shows vehicles moving on a live map, flags speeding, long idling and harsh braking automatically, lets you replay any trip second by second, and has an "Ask your fleet" page that turns plain-English questions into SQL. The frontend is React, the API is Node and Express, PostgreSQL stores the things people edit, like alert rules and acknowledgements, and ClickHouse stores the millions of sensor readings. A materialized view made the main dashboard query about 17 times faster, because it reads 4,931 pre-aggregated rows instead of 4.4 million."

---

## 2. The data

- **Source:** the Vehicle Energy Dataset (VED), a public research dataset from the University of Michigan. Cars had an OBD-II logger plugged in (the diagnostic port every car has). It records GPS, speed, engine rpm, air flow, fuel rate and, for hybrids and EVs, battery charge, about once per second.
- **What I used:** 8 weeks (1 Nov – 26 Dec 2017), 4,427,585 readings, 6,631 trips and 349 vehicles: 233 petrol, 91 hybrid, 23 plug-in hybrid and 2 electric.
- **Cleaning (`data-prep/prepare.py`, Python + pandas):**
  - **Absolute time.** The file gives "day number" plus "milliseconds since trip start". I convert that to a real timestamp.
  - **`dt_s`.** Seconds since the previous reading. Gaps over 5 s count as "no data", not as driving.
  - **`dist_m`.** Distance in metres = speed (m/s) × time. I use the speed sensor, not GPS, because GPS positions in the logs repeat and then jump.
  - **`accel`.** Change in speed over about 1 second, in km/h per second. I measure over 1 second, not between readings 0.2 s apart, because the speed is a whole number and tiny time steps create fake spikes.
  - **`harsh_brake`.** 1 when the car starts slowing down faster than 15 km/h per second (about 0.42 g). Consecutive readings of the same stop count as one event.
  - **`fuel_lph`.** The logged fuel rate when there is one. Otherwise it is estimated from mass air flow: petrol burns at 14.7 g of air per g of fuel, and a litre weighs 745 g.

**Interview tip:** be honest that the data is from 2017 and the "live" view is a replay. That honesty is a strength.

---

## 3. The two databases, and why both

| | PostgreSQL | ClickHouse |
|---|---|---|
| Type | Row store, OLTP | Column store, OLAP |
| Good at | Small edits, transactions, foreign keys | Scanning and aggregating millions of rows fast |
| In FleetPulse | `vehicles`, `alert_rules`, `alert_acks` | `readings`, `trip_summary`, `fleet_daily`, `live_replay` |

**Why ClickHouse is fast:** it stores each column separately and compressed. "Sum of distance per day" only reads the `ts` and `dist_m` columns, not all 14. Data is sorted by `(veh_id, trip, ts)`, so one trip's readings sit together on disk.

**Why not only Postgres?** You could store 4.4M rows in Postgres, but aggregating them on every page load would be slow, and real fleets produce billions of rows. **Why not only ClickHouse?** It isn't built for small frequent updates or transactions, like a manager acknowledging an alert.

### Materialized views (the 17× speed-up)

A **materialized view** in ClickHouse is a trigger: every time rows are inserted into `readings`, it also writes a summary into another table.

- `trip_summary_mv` → **one row per trip**: distance, duration, idle seconds, fuel, max speed, harsh brakes
- `fleet_daily_mv` → **one row per vehicle per day**

The tables use **`AggregatingMergeTree`** with `SimpleAggregateFunction(sum/max/min)`. ClickHouse merges partial rows in the background, which is why every query still does `GROUP BY ... sum()/max()`.

**The measurement** (the Overview page → "Run benchmark" reruns it live): the same daily report from `readings` reads 4,427,585 rows in about 170 ms, while from `fleet_daily` it reads 4,931 rows in about 10 ms (ClickHouse Cloud). That's about **17× faster and 898× fewer rows**.

---

## 4. The backend (Node.js + Express)

`server/app.js` builds the app. The databases are passed in, which is called **dependency injection**, so tests can pass fakes.

| Endpoint | What it does |
|---|---|
| `GET /api/live` | Current position of 60 vehicles in the replay loop |
| `GET /api/overview` | KPIs + daily series (4 ClickHouse queries in parallel with `Promise.all`) |
| `GET /api/vehicles`, `/vehicles/:id` | Postgres vehicle details + ClickHouse totals, merged in JavaScript |
| `GET /api/trips`, `/trips/:veh/:trip` | All trip summaries; the points of one trip, downsampled to ≤ 1,500 but always keeping harsh brakes |
| `GET /api/alerts` | Trips that break an enabled rule, minus acknowledged ones |
| `POST/DELETE /api/alerts/ack` | Acknowledge or reopen an alert (Postgres) |
| `POST/DELETE /api/alerts/ack/bulk` | Acknowledge (or undo) up to 200 alerts in one request and one SQL statement (`unnest` of three arrays) |
| `GET/PUT /api/rules/:key` | Read the default thresholds (Postgres). The live site keeps the defaults fixed: a visitor's edits stay in their own browser and travel as query parameters, e.g. `?speeding=110&harsh_braking=off` |
| `POST /api/ask` | AI chat (text-to-SQL) |
| `GET /api/benchmark` | Times the raw vs materialized query |

**Good practices to mention:**
- **Parameterized queries everywhere.** In Postgres that's `$1, $2`. In ClickHouse it's `{speed:Float64}` placeholders. User input never becomes part of the SQL text, which prevents SQL injection.
- **Input validation with Zod.** A bad trip id or threshold gets a clean 400 error.
- **helmet** (security headers), **rate limits** on write and AI endpoints, a **20 KB JSON body limit**, and one central error handler that never leaks stack traces.
- **Caching:** vehicle names are cached in memory for 5 minutes, because they almost never change.

### How "live" works

There is no background process. `loopPosition = Date.now() % 60 minutes`. For each vehicle, the query picks its newest reading at or before that position, using `argMax(column, rank)`. A vehicle is **driving** if its newest reading is under 5 s old and the speed is ≥ 1 km/h, **idling** if it is standing with the engine on, and **parked** otherwise. The browser asks again every 2 seconds, which is called **polling**.

**Why polling, not WebSockets?** It's simple, works on serverless hosting (Vercel functions can't hold connections open for long), and every 2 seconds is enough for a fleet map. At bigger scale, I'd move to WebSockets or Server-Sent Events with a real stream (Kafka) feeding ClickHouse.

### How alerts work

Rules live in Postgres (`speeding 120 km/h`, `idling 600 s`, `harsh_braking 3`). The alerts endpoint sends the thresholds as parameters to one ClickHouse query on `trip_summary` (`HAVING max_speed > {speed} OR idle_s > {idle} OR harsh_brakes >= {brakes}`). It then removes the alerts already acknowledged in Postgres. Changing a threshold changes the alerts immediately, without any data being rewritten. On the public site each visitor's edits are saved in their browser (localStorage) and sent with every request, so one visitor can't change what another sees.

---

## 5. The AI chat ("Ask your fleet")

1. The question plus a description of the tables (the schema) goes to **Gemini**, which answers in JSON: `{sql, chart, summary}`.
2. **`sqlGuard.js` checks the SQL**: one SELECT only, approved tables only, no dangerous keywords or table functions, no system tables, and it always adds `LIMIT 200`.
3. **ClickHouse runs it with `readonly=2`** plus time, row and memory limits. Even if the guard missed something, the database refuses writes. This is **defence in depth**.
4. The frontend draws a bar or line chart, the table, and shows the exact SQL that ran.

**If Gemini is slow or busy:** each call has a 18 s time limit and the whole request a 40 s budget; it retries, then tries the fallback models. **Without an API key:** demo mode matches your question to six prepared questions by shared words.

**Likely question:** "What if the AI writes `DROP TABLE`?" → the guard blocks the word DROP, and even if it didn't, the database is in read-only mode for that query. There's a test for it in `tests/sqlGuard.test.js`.

---

## 6. The frontend (React)

- **Vite** builds it. **React Router** handles the pages. Every page is **lazy-loaded** (`React.lazy`), so the first visit only downloads what it shows.
- **React Query (TanStack Query)** fetches and caches data. `useLive()` refetches every 2 s, and other data is cached for minutes.
- **Leaflet** draws the maps. Markers glide between updates with a CSS transform transition, which is turned off while zooming.
- **Recharts** draws the charts. The trips table uses **TanStack Virtual**: only the ~20 rows on screen are in the DOM, so 6,631 rows scroll smoothly.
- **Trip replay:** a `requestAnimationFrame` loop moves a cursor through the points at 10–60× real time. The map dot, the telemetry and the line on the speed chart all follow that cursor.
- **Design:** the "andon board" idea comes from car-factory boards, where every station shows green, amber or red. The layout is map-first like commercial fleet software: the map fills the screen, a docked panel does the triage, and a top bar holds search, replay controls and a light/dark switch. Type is Barlow, drawn from US highway signs. Every state has its own shape as well as colour (accessibility). The design was planned with the Impeccable and UI/UX Pro Max design guidelines.
- **Accessibility:** keyboard focus rings, a skip link, labels on every input, `aria-pressed` on toggles and reduced-motion support.

---

## 7. Testing and CI

- **37 tests** with **Vitest** + **Supertest**. They cover the SQL guard (allowed and blocked queries), every main API route (using fake databases), the replay clock, the live "breaking a rule now / earlier" logic, downsampling and the Gemini fallback logic.

**Live rule state.** `/api/live` works out, for each car's current trip, what it has done *so far* in the replay (top speed, idle time, harsh brakes up to this second) by matching the replay offset to the real timestamps in `readings`. A rule is **broken now** while the car is over the speed limit, idling past the idle limit, or within 15 s of the harsh brake that reached the limit; otherwise it was **broken earlier**. Parked cars always report 0 km/h.
- **GitHub Actions** runs lint → tests → build on every push.

---

## 8. Likely interview questions (with answers)

1. **Why ClickHouse over Postgres for readings?** It's a column store with compression, built for aggregations over huge append-only time series. The dashboard query reads 2 columns instead of whole rows. Postgres is better for transactional edits, so I use both.
2. **What is a materialized view in ClickHouse?** An insert trigger that writes pre-aggregated rows into another table. It turned a 4.4M-row scan into a 4,931-row read, about 17× faster.
3. **Why does the query still use GROUP BY on the summary table?** AggregatingMergeTree merges partial rows in the background, at an unknown time. To be correct you always aggregate again when reading.
4. **How do you prevent SQL injection?** Parameterized queries for user input. For AI-written SQL: a whitelist guard plus database-level read-only mode and limits.
5. **How does the live map update?** Polling every 2 s with React Query. The server computes positions from the clock on a 60-minute replay loop. I'd use WebSockets/SSE with a real stream at scale.
6. **How would you scale to 100,000 real vehicles?** Devices → message queue (Kafka) → batch inserts into ClickHouse (it prefers big batches). Partition by month, keep the materialized views, push live updates over WebSockets and cache hot queries.
7. **How did you detect harsh braking?** Deceleration measured over 1 second ≤ −15 km/h per second (~0.42 g), counting only the first reading of each event. The 1-second window avoids fake spikes from 0.2 s readings.
8. **What does React Query give you over useEffect + fetch?** Caching, refetch intervals, loading and error states, deduplication and invalidation after a mutation (for example, alerts refresh after you acknowledge one).
9. **Why virtualize the trips table?** 6,631 rows × 9 cells would be about 60,000 DOM nodes. Virtualization renders only the visible rows, so scrolling stays smooth.
10. **What would you improve next?** Real auth with roles, a separate read-only ClickHouse user for the AI, WebSockets, geofences, a Kafka ingest service and end-to-end tests with Playwright.

---

## 9. Numbers to remember

- **4.43M** readings · **349** vehicles · **6,631** trips · **8** weeks · **34,504 km**
- **≈17×** faster, **898×** fewer rows with the materialized view
- **60** vehicles in the live loop, updated every **2 s**
- **479** alerts at default thresholds: 224 speeding, 106 idling, 149 harsh braking
- **28** tests · **7** pages · **2** databases

## Speed
- **History is cached at the CDN edge.** `/api/overview`, `/api/vehicles(/:id)` and `/api/trips(/:veh/:trip)` send `Cache-Control: s-maxage=86400, stale-while-revalidate`, because 2017 data never changes. Vercel answers repeat requests from its edge without waking the function or ClickHouse (which sleeps after 15 idle minutes). Alerts, rules and live positions are never cached.
- **No waterfalls between pages.** Each page's code chunk and its first data request start together when the pointer or keyboard focus reaches its menu item; after the first page settles, every other page's code is fetched while the browser is idle (`web/src/pages.js`).
- **Live is kept mounted.** Leaving the Live page hides it instead of tearing down the map, so coming back doesn't rebuild Leaflet and 60 markers.
- History queries use `staleTime: Infinity`, so a page revisited in the same session renders from memory.
