// "How it's built": the engineering story, kept off the operator screens
import { useState } from 'react';
import { Gauge } from 'lucide-react';
import { api, useOverview } from '../api.js';
import { fmt } from '../format.js';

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
          <Gauge size={15} aria-hidden="true" /> {state.status === 'loading' ? 'Running 10 queries…' : d ? 'Run again' : 'Run benchmark'}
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

const PARTS = [
  ['Data', 'The Vehicle Energy Dataset: OBD-II logs (GPS, speed, rpm, air flow, fuel, battery) from 349 cars in Ann Arbor, Michigan, 1 Nov to 26 Dec 2017. A Python script cleans it and works out distance, acceleration and harsh-brake events.'],
  ['ClickHouse', 'Stores the 4.4M readings in a column store sorted by vehicle, trip and time. Two materialized views keep one row per trip and one row per vehicle per day up to date on every insert, so dashboards read thousands of rows instead of millions.'],
  ['PostgreSQL', 'Stores what people edit: the vehicle list, the alert rules and acknowledgements, with keys and transactions.'],
  ['API', 'Node.js and Express. Queries use parameters, never pasted values; inputs are checked with Zod; writes are rate-limited. The live map is a 60-minute loop of real trips worked out from the clock, so it needs no background process.'],
  ['Ask your fleet', 'Gemini writes SQL from your question. A whitelist check allows one SELECT on four tables, and ClickHouse runs it read-only with time and row limits.'],
  ['Frontend', 'React with React Query, Leaflet maps, Recharts and a virtualized table that renders only the rows on screen.'],
];

export default function BuiltPage() {
  const { data } = useOverview();
  return (
    <div className="page" style={{ maxWidth: 1000 }}>
      <div className="page-head">
        <div>
          <h1>How it's built</h1>
          <p>FleetPulse is a portfolio project by Harsh Jindal. This page explains the engineering; the rest of the app is written for a fleet manager.</p>
        </div>
        <a className="btn" href="https://github.com/HarshJ05/fleetpulse" target="_blank" rel="noreferrer">Source on GitHub</a>
      </div>
      <section className="panel">
        <dl className="built">
          {PARTS.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
          {data && <div><dt>Speed</dt><dd>The Overview page ran 4 queries in parallel in <span className="num">{data.query_ms} ms</span> just now.</dd></div>}
        </dl>
      </section>
      <Benchmark />
    </div>
  );
}
