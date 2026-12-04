// AI chat endpoint and the "under the hood" benchmark
import { Router } from 'express';
import { z } from 'zod';
import { askFleet, EXAMPLES } from '../ai/ask.js';

export const RAW_DAILY_SQL = `
SELECT toDate(ts) AS day, round(sum(dist_m) / 1000) AS km,
       round(sum(fuel_lph * dt_s / 3600)) AS fuel_l,
       round(sumIf(dt_s, speed_kmh < 1 AND rpm > 0) / 3600, 1) AS idle_hours,
       sum(harsh_brake) AS harsh_brakes, uniqExact(veh_id) AS active_vehicles
FROM readings GROUP BY day ORDER BY day`;

export const MV_DAILY_SQL = `
SELECT day, round(sum(distance_m) / 1000) AS km, round(sum(fuel_l)) AS fuel_l,
       round(sum(idle_s) / 3600, 1) AS idle_hours, sum(harsh_brakes) AS harsh_brakes,
       uniqExact(veh_id) AS active_vehicles
FROM fleet_daily GROUP BY day ORDER BY day`;

// Runs a query several times and reports the median time and how many rows ClickHouse read
export async function timeQuery(ch, query, runs = 5) {
  const times = [];
  let readRows = 0;
  for (let i = 0; i < runs; i++) {
    const started = performance.now();
    const result = await ch.query({ query, format: 'JSONEachRow', clickhouse_settings: { use_query_cache: 0 } });
    await result.json();
    times.push(performance.now() - started);
    const summary = result.response_headers['x-clickhouse-summary'];
    if (summary) readRows = Number(JSON.parse(summary).read_rows);
  }
  times.sort((a, b) => a - b);
  return { median_ms: Math.round(times[Math.floor(runs / 2)] * 10) / 10, read_rows: readRows };
}

export function askRoutes({ ch, env, askLimiter }) {
  const r = Router();

  r.get('/ask/examples', (_req, res) => {
    res.json({ mode: env.GEMINI_API_KEY ? 'ai' : 'demo', examples: EXAMPLES.map((e) => e.question) });
  });

  r.post('/ask', askLimiter, async (req, res) => {
    const { question } = z.object({ question: z.string().trim().min(3).max(300) }).parse(req.body);
    res.json(await askFleet(ch, question, env));
  });

  // Same daily report computed two ways: from 4.4M raw readings vs the materialized view
  r.get('/benchmark', askLimiter, async (_req, res) => {
    const raw = await timeQuery(ch, RAW_DAILY_SQL);
    const mv = await timeQuery(ch, MV_DAILY_SQL);
    res.json({
      raw: { ...raw, table: 'readings' },
      materialized: { ...mv, table: 'fleet_daily' },
      speedup: Math.round((raw.median_ms / Math.max(mv.median_ms, 0.1)) * 10) / 10,
      rows_ratio: Math.round(raw.read_rows / Math.max(mv.read_rows, 1)),
    });
  });

  return r;
}
