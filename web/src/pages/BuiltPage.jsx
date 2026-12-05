// "How it's built": the engineering story, kept off the operator screens
import { useState } from 'react';
import { Timer } from 'lucide-react';
import { api, useOverview } from '../api.js';
import { fmt } from '../format.js';
import { useTitle } from '../title.js';

function Benchmark() {
  const [state, setState] = useState({ status: 'idle' });
  const run = async () => {
    setState({ status: 'loading' });
    try { setState({ status: 'done', data: await api('/benchmark') }); } catch (e) { setState({ status: 'error', error: e.message }); }
  };
  const d = state.data;
  return (
    <section className="panel" aria-labelledby="bench-title">
      <div className="panel-head">
        <div>
          <h2 id="bench-title">Benchmark: raw data vs materialized view</h2>
          <p className="small muted">The same daily report, computed from all 4.4M raw readings and from <code>fleet_daily</code>. Each runs 5 times on the live database.</p>
        </div>
        <button type="button" className="btn primary" onClick={run} disabled={state.status === 'loading'}>
          <Timer size={15} aria-hidden="true" /> {state.status === 'loading' ? 'Running 10 queries…' : d ? 'Run again' : 'Run benchmark'}
        </button>
      </div>
      {state.status === 'error' && <div className="panel-body"><div className="error-box">The benchmark could not run: {state.error}. Try again in a moment.</div></div>}
      {!d && state.status !== 'error' && (
        <p className="panel-body small muted">Last measured on the live service: about <b className="num">17×</b> faster and <b className="num">898×</b> fewer rows read (≈170 ms → ≈10 ms). Run it to measure again now.</p>
      )}
      {d && (
        <table className="table">
          <thead><tr><th>Same report from</th><th className="r">Rows read</th><th className="r">Median time</th></tr></thead>
          <tbody>
            <tr><td>Raw readings table</td><td className="r num">{fmt(d.raw.read_rows)}</td><td className="r num">{fmt(d.raw.median_ms, 1)} ms</td></tr>
            <tr><td>Materialized view (<code>fleet_daily</code>)</td><td className="r num">{fmt(d.materialized.read_rows)}</td><td className="r num">{fmt(d.materialized.median_ms, 1)} ms</td></tr>
            <tr><td><b>Difference</b></td><td className="r num"><b>{fmt(d.rows_ratio)}× fewer rows</b></td><td className="r num"><b>{fmt(d.speedup, 1)}× faster</b></td></tr>
          </tbody>
        </table>
      )}
    </section>
  );
}

// One stage of the pipeline: a name, what it holds or does, and the real numbers behind it
function Stage({ title, tech, children }) {
  return (
    <li className="flow-stage">
      <h3>{title}</h3>
      {tech && <p className="flow-tech">{tech}</p>}
      <ul className="flow-facts">{children}</ul>
    </li>
  );
}

function Flow({ t }) {
  const n = (x) => (t ? fmt(x) : '…');
  return (
    <section className="panel" aria-labelledby="flow-title">
      <div className="panel-head"><h2 id="flow-title">How data moves through FleetPulse</h2></div>
      <ol className="flow">
        <Stage title="Raw logs" tech="Vehicle Energy Dataset, CSV">
          <li><b className="num">{n(t?.vehicles)}</b> cars, Ann Arbor MI</li>
          <li>1 Nov – 26 Dec 2017</li>
          <li>GPS, speed, rpm, air flow, fuel, battery</li>
        </Stage>
        <Stage title="Prepare" tech="Python, pandas → Parquet">
          <li>Distance from speed × time</li>
          <li>Braking over ≥ 0.8 s windows</li>
          <li>Harsh brake: ≤ −15 km/h per second</li>
        </Stage>
        <Stage title="Store" tech="ClickHouse + PostgreSQL">
          <li><b className="num">{n(t?.readings)}</b> readings, sorted by car, trip, time</li>
          <li>Views keep <b className="num">{n(t?.trips)}</b> trip rows and daily rows current on insert</li>
          <li>Postgres: rules, acknowledgements, vehicle list</li>
        </Stage>
        <Stage title="Serve" tech="Node.js, Express, Zod">
          <li>Parameterised queries only</li>
          <li>Live view: a 60-min loop of real trips, worked out from the clock</li>
          <li>Rules applied per request, per visitor</li>
        </Stage>
        <Stage title="Screens" tech="React, React Query, Leaflet">
          <li>Live board polls every 2 s</li>
          <li>Virtualized tables render only visible rows</li>
          <li>Alerts → trip replay → acknowledge</li>
        </Stage>
      </ol>
      <div className="flow-branch">
        <h3>Ask your fleet</h3>
        <p>Question → Gemini writes one SQL query → whitelist check (one <code>SELECT</code>, four tables, no functions that write) → ClickHouse runs it read-only with time and row limits → chart and table.</p>
      </div>
    </section>
  );
}

const DECISIONS = [
  ['Two databases', 'Readings are append-only and scanned in bulk, so they live in a column store. Rules and acknowledgements are small and edited by people, so they live in Postgres with keys and transactions.'],
  ['Views instead of bigger servers', 'The dashboard reads pre-aggregated rows, not 4.4M raw ones. The benchmark below measures the difference on the live database.'],
  ['A replay loop instead of a live feed', 'The data is from 2017, so "live" is real trips replayed on a 60-minute loop. Position comes from the clock, so there is no background worker to keep alive on a serverless host.'],
  ['Rule edits stay in your browser', 'Anyone can try stricter or looser thresholds without changing the demo for the next visitor; the thresholds travel with each request.'],
  ['Demo mode without an AI key', 'If the model is unavailable, six prepared questions still run through the same safety check and the same read-only path.'],
];

const NEXT = [
  'Real-time ingest from vehicles (MQTT or Kafka) into the same tables',
  'Sign-in and roles, so acknowledgements carry a name',
  'Geofences and alerts on where a car is, not only how it drives',
];

export default function BuiltPage() {
  useTitle("How it's built");
  const { data } = useOverview();
  const t = data?.totals;
  return (
    <div className="page" style={{ maxWidth: 1080 }}>
      <div className="page-head">
        <div>
          <h1>How it's built</h1>
          <p>FleetPulse is a portfolio project by Harsh Jindal. This page is the engineering view; the rest of the app is written for a fleet manager.</p>
        </div>
        <a className="btn" href="https://github.com/HarshJ05/fleetpulse" target="_blank" rel="noreferrer">Source on GitHub</a>
      </div>

      <Flow t={t} />

      <div className="built-cols">
        <section className="panel" aria-labelledby="dec-title">
          <div className="panel-head"><h2 id="dec-title">Decisions and trade-offs</h2></div>
          <dl className="built">
            {DECISIONS.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
          </dl>
        </section>
        <div className="built-side">
          <section className="panel" aria-labelledby="checks-title">
            <div className="panel-head"><h2 id="checks-title">Checks on every push</h2></div>
            <ul className="panel-body check-list">
              <li><b className="num">37</b> API tests (Vitest, Supertest) against fake databases, including the SQL guard</li>
              <li>ESLint and a production build</li>
              <li>GitHub Actions runs all three; Vercel deploys when they pass</li>
              {data && <li>Overview just answered in <b className="num">{data.query_ms}&nbsp;ms</b> (4 queries in parallel)</li>}
            </ul>
          </section>
          <section className="panel" aria-labelledby="next-title">
            <div className="panel-head"><h2 id="next-title">What's next</h2></div>
            <ul className="panel-body check-list">{NEXT.map((x) => <li key={x}>{x}</li>)}</ul>
          </section>
        </div>
      </div>

      <Benchmark />
    </div>
  );
}
