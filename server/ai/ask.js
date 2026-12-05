// "Ask your fleet": turns a plain-English question into ClickHouse SQL.
// 1. The question and a description of the tables go to Gemini.
// 2. Gemini answers with SQL + a chart suggestion (JSON).
// 3. guardSql() checks the SQL, then ClickHouse runs it in read-only mode.
// Without a GEMINI_API_KEY the chat runs in demo mode with prepared questions.
import { guardSql, AI_QUERY_SETTINGS, SqlRejected } from './sqlGuard.js';
import { chQuery } from '../db.js';

export const SCHEMA = `
Tables (ClickHouse). Data: real driving logs of ~350 cars in Ann Arbor, Michigan, 1 Nov - 27 Dec 2017.

readings  -- one row per sensor reading (~1 per second while driving), 4.4M rows
  veh_id UInt16, trip UInt32, ts DateTime64(3,'UTC'), lat Float64, lon Float64,
  speed_kmh Float32, rpm Float32, fuel_lph Float32 (litres/hour), soc Nullable(Float32) (battery %, hybrids/EVs only),
  oat_c Nullable(Float32) (outside air temp), dt_s Float32 (seconds since previous reading),
  dist_m Float32 (metres since previous reading), accel Float32 (km/h per second), harsh_brake UInt8 (1 = harsh-braking event starts)

trip_summary  -- one row per trip. ALWAYS aggregate it: GROUP BY veh_id, trip with min/max/sum as below
  veh_id, trip, started_at (use min), ended_at (use max), samples (sum), distance_m (sum), drive_s (sum),
  idle_s (sum), fuel_l (sum), max_speed (max), harsh_brakes (sum)

fleet_daily  -- one row per vehicle per day. ALWAYS aggregate with sum/max
  day Date, veh_id, samples, distance_m, drive_s, idle_s, fuel_l, max_speed, harsh_brakes

vehicles  -- veh_id UInt16, name String (e.g. 'Unit 008'), powertrain String ('ICE','HEV','PHEV','EV'),
  vehicle_class String ('Car','SUV','Truck'), engine String, weight_lb UInt16
`.trim();

const SYSTEM_PROMPT = `You write ClickHouse SQL for a fleet analytics app.
${SCHEMA}

Rules:
- Answer with JSON only: {"sql": "...", "chart": {"type": "bar"|"line"|"table", "x": "<column>", "y": "<column>"}, "summary": "<one short sentence>"}
- One SELECT statement only. Only the tables above. No EXTRACT(... FROM ...); use toDate(), toHour(), toDayOfWeek().
- Prefer fleet_daily and trip_summary over readings when they can answer the question (they are much faster).
- Show distances in km (distance_m / 1000), time in minutes or hours, round numbers with round(x, 1).
- Join vehicles to show the vehicle name when listing vehicles. Use LIMIT 20 for "top" lists.
- Use "line" for values over time, "bar" for comparing categories, "table" otherwise.`;

// Prepared questions for demo mode (and as suggestions in the UI)
export const EXAMPLES = [
  {
    question: 'Which 10 vehicles drove the most kilometres?',
    sql: `SELECT v.name AS vehicle, round(sum(d.distance_m) / 1000, 1) AS km
FROM fleet_daily d JOIN vehicles v ON v.veh_id = d.veh_id
GROUP BY vehicle ORDER BY km DESC LIMIT 10`,
    chart: { type: 'bar', x: 'vehicle', y: 'km' },
    summary: 'Total distance per vehicle, top 10.',
  },
  {
    question: 'How many kilometres did the fleet drive each day?',
    sql: `SELECT day, round(sum(distance_m) / 1000, 1) AS km
FROM fleet_daily GROUP BY day ORDER BY day`,
    chart: { type: 'line', x: 'day', y: 'km' },
    summary: 'Fleet distance per day.',
  },
  {
    question: 'Which 5 vehicles idled the most?',
    sql: `SELECT v.name AS vehicle, round(sum(d.idle_s) / 3600, 1) AS idle_hours
FROM fleet_daily d JOIN vehicles v ON v.veh_id = d.veh_id
GROUP BY vehicle ORDER BY idle_hours DESC LIMIT 5`,
    chart: { type: 'bar', x: 'vehicle', y: 'idle_hours' },
    summary: 'Hours spent idling (engine on, not moving), top 5.',
  },
  {
    question: 'Do hybrids use less fuel per 100 km than petrol cars?',
    sql: `SELECT v.powertrain AS powertrain,
       round(sum(d.fuel_l) / (sum(d.distance_m) / 100000), 2) AS litres_per_100km
FROM fleet_daily d JOIN vehicles v ON v.veh_id = d.veh_id
GROUP BY powertrain ORDER BY litres_per_100km`,
    chart: { type: 'bar', x: 'powertrain', y: 'litres_per_100km' },
    summary: 'Fuel used per 100 km for each powertrain type.',
  },
  {
    question: 'At what hour of the day do most harsh brakes happen?',
    sql: `SELECT toHour(ts) AS hour, sum(harsh_brake) AS harsh_brakes
FROM readings GROUP BY hour ORDER BY hour`,
    chart: { type: 'bar', x: 'hour', y: 'harsh_brakes' },
    summary: 'Harsh-braking events by hour of day (UTC).',
  },
  {
    question: 'What was the average trip length per weekday?',
    sql: `SELECT toDayOfWeek(started) AS weekday, round(avg(km), 2) AS avg_trip_km, count() AS trips
FROM (SELECT veh_id, trip, min(started_at) AS started, sum(distance_m) / 1000 AS km
      FROM trip_summary GROUP BY veh_id, trip)
GROUP BY weekday ORDER BY weekday`,
    chart: { type: 'bar', x: 'weekday', y: 'avg_trip_km' },
    summary: 'Average trip distance for each weekday (1 = Monday).',
  },
];

function words(text) {
  return new Set(text.toLowerCase().match(/[a-z]+/g) || []);
}

// Demo mode: pick the prepared question that shares the most words with the user's question
export function matchExample(question) {
  const q = words(question);
  let best = null;
  let bestScore = 0;
  for (const ex of EXAMPLES) {
    const e = words(ex.question);
    const overlap = [...q].filter((w) => w.length > 2 && e.has(w)).length;
    const score = overlap / Math.max(e.size, 1);
    if (score > bestScore) { best = ex; bestScore = score; }
  }
  return bestScore >= 0.3 ? best : null;
}

// The listed question closest to what was asked (always one), for "run that instead"
export function closestExample(question) {
  const q = words(question);
  let best = EXAMPLES[0];
  let bestScore = -1;
  for (const ex of EXAMPLES) {
    const overlap = [...q].filter((w) => w.length > 2 && words(ex.question).has(w)).length;
    if (overlap > bestScore) { best = ex; bestScore = overlap; }
  }
  return best;
}

const RETRYABLE = new Set([429, 500, 502, 503, 504]);
const CALL_TIMEOUT_MS = 18_000;   // one Gemini call
const TOTAL_BUDGET_MS = 40_000;   // all attempts together, so the request ends before the host's 60 s limit

// Calls Gemini with a time limit; if a model is slow, busy or retired, the next model is tried
export async function callGemini(question, env = process.env, fetchImpl = fetch, now = Date.now) {
  // The lite model answers fastest and writes this kind of SQL well; bigger models are the fallback
  const models = [env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
    ...(env.GEMINI_FALLBACK_MODELS || 'gemini-3.5-flash,gemini-3.8-flash').split(',')]
    .map((m) => m.trim()).filter((m, i, all) => m && all.indexOf(m) === i);

  // Ask for little "thinking": writing one SQL query doesn't need long reasoning, and it keeps answers fast.
  // If a model doesn't accept that setting (HTTP 400), the same model is retried without it.
  const makeBody = (lowThinking) => ({
    systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
    contents: [{ role: 'user', parts: [{ text: question }] }],
    generationConfig: {
      temperature: 0.1, maxOutputTokens: 1200, responseMimeType: 'application/json',
      ...(lowThinking ? { thinkingConfig: { thinkingLevel: 'low' } } : {}),
    },
  });
  let lowThinking = true;
  const started = now();
  const errors = [];
  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const left = TOTAL_BUDGET_MS - (now() - started);
      if (left < 2_000) throw new Error(`The AI model is busy right now, please try again (${errors.slice(-2).join('; ') || 'timed out'})`);
      const res = await fetchImpl(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': (env.GEMINI_API_KEY || '').trim() },
          body: JSON.stringify(makeBody(lowThinking)),
          signal: AbortSignal.timeout(Math.min(CALL_TIMEOUT_MS, left)),
        },
      ).catch((err) => ({ ok: false, status: err?.name === 'TimeoutError' ? 504 : 503 }));
      if (res.ok) {
        const data = await res.json();
        const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
        const json = JSON.parse(text.replace(/^```(?:json)?|```$/g, '').trim());
        return { ...json, model };
      }
      errors.push(`${model}: ${res.status}`);
      if (res.status === 400 && lowThinking) { lowThinking = false; attempt -= 1; continue; }
      if ([400, 401, 403].includes(res.status)) throw new Error(`Gemini rejected the request (${res.status})`);
      if (!RETRYABLE.has(res.status) || res.status === 504) break; // slow or retired model: go to the next one
      await new Promise((r) => setTimeout(r, 600));
    }
  }
  throw new Error(`The AI model is busy right now, please try again (${errors.slice(-2).join('; ')})`);
}

export async function askFleet(ch, question, env = process.env) {
  let plan;
  let mode;
  if (env.GEMINI_API_KEY) {
    plan = await callGemini(question, env);
    mode = 'ai';
  } else {
    plan = matchExample(question);
    mode = 'demo';
    if (!plan) {
      // Not one of the prepared questions: point to the closest one instead of guessing
      return { mode, unmatched: true, question: closestExample(question).question, columns: [], rows: [] };
    }
  }

  let safeSql;
  try {
    safeSql = guardSql(plan.sql);
  } catch (err) {
    if (err instanceof SqlRejected) {
      return { mode, sql: plan.sql, error: `Blocked by the safety check: ${err.message}` };
    }
    throw err;
  }

  const started = performance.now();
  const rows = await chQuery(ch, safeSql, {}, AI_QUERY_SETTINGS);
  const ms = Math.round(performance.now() - started);
  return {
    mode,
    model: plan.model || 'demo',
    question: plan.question || question,
    sql: plan.sql.trim(),
    chart: plan.chart || { type: 'table' },
    summary: plan.summary || '',
    columns: rows.length ? Object.keys(rows[0]) : [],
    rows,
    ms,
  };
}
