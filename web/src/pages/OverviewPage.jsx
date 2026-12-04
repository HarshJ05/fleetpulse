import { useState } from 'react';
import { Gauge } from 'lucide-react';
import { api, useOverview } from '../api.js';
import { BarSeries, LineSeries } from '../components/Charts.jsx';
import { fmt, fmtDate } from '../format.js';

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
          <h2 id="bench-title">Under the hood: why this page is fast</h2>
          <p className="small muted">The daily chart above can be computed from all 4.4M raw readings, or from <code>fleet_daily</code>, a table that a ClickHouse materialized view keeps up to date on every insert.</p>
        </div>
        <button type="button" className="btn primary" onClick={run} disabled={state.status === 'loading'}>
          <Gauge size={15} /> {state.status === 'loading' ? 'Running 10 queries…' : 'Run benchmark'}
        </button>
      </div>
      {state.status === 'error' && <div className="panel-body"><div className="error-box">{state.error}</div></div>}
      {d && (
        <table className="table">
          <thead><tr><th>Same report from</th><th className="r">Rows read</th><th className="r">Median time (5 runs)</th></tr></thead>
          <tbody>
            <tr><td>Raw readings table</td><td className="r num">{fmt(d.raw.read_rows)}</td><td className="r num">{fmt(d.raw.median_ms, 1)} ms</td></tr>
            <tr><td>Materialized view (<code>fleet_daily</code>)</td><td className="r num">{fmt(d.materialized.read_rows)}</td><td className="r num">{fmt(d.materialized.median_ms, 1)} ms</td></tr>
            <tr><td><b style={{ fontWeight: 600 }}>Difference</b></td><td className="r num"><b style={{ fontWeight: 600 }}>{fmt(d.rows_ratio)}× fewer rows</b></td><td className="r num"><b style={{ fontWeight: 600 }}>{fmt(d.speedup, 1)}× faster</b></td></tr>
          </tbody>
        </table>
      )}
    </section>
  );
}

export default function OverviewPage() {
  const { data, isLoading, isError, error } = useOverview();
  if (isError) return <div className="page"><div className="error-box">Could not load the overview: {error.message}</div></div>;
  const t = data?.totals;
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Fleet overview</h1>
          <p>{t ? `${fmtDate(t.first_day)} – ${fmtDate(t.last_day)} 2017 · real OBD-II logs` : 'Loading…'}</p>
        </div>
        {data && <span className="badge plain">Loaded in <span className="num">{data.query_ms}</span> ms</span>}
      </div>

      {isLoading ? <div className="skeleton" style={{ height: 74 }} /> : (
        <div className="kpis">
          <div className="kpi"><span className="label">Vehicles</span><span className="value">{fmt(t.vehicles)}</span><span className="sub">ICE, hybrid, plug-in, EV</span></div>
          <div className="kpi"><span className="label">Trips</span><span className="value">{fmt(t.trips)}</span><span className="sub">8 weeks</span></div>
          <div className="kpi"><span className="label">Sensor readings</span><span className="value">{fmt(t.readings / 1e6, 2)}M</span><span className="sub">about 1 per second</span></div>
          <div className="kpi"><span className="label">Distance</span><span className="value">{fmt(t.km)} km</span><span className="sub">all vehicles</span></div>
          <div className="kpi"><span className="label">Fuel used</span><span className="value">{fmt(t.fuel_l)} L</span><span className="sub">logged or estimated</span></div>
          <div className="kpi"><span className="label">Idle time</span><span className="value">{fmt(t.idle_hours)} h</span><span className="sub">engine on, not moving</span></div>
          <div className="kpi"><span className="label">Harsh brakes</span><span className="value">{fmt(t.harsh_brakes)}</span><span className="sub">≥ 15 km/h per second</span></div>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: 16 }}>
        <section className="panel">
          <div className="panel-head"><h2>Distance driven per day</h2><span className="small muted">km</span></div>
          <div className="panel-body">{data ? <LineSeries data={data.daily} x="day" xFormat={fmtDate} series={[{ key: 'km', name: 'km', color: '#24557f' }]} /> : <div className="skeleton" style={{ height: 240 }} />}</div>
        </section>
        <section className="panel">
          <div className="panel-head"><h2>Harsh brakes per day</h2><span className="small muted">events</span></div>
          <div className="panel-body">{data ? <BarSeries data={data.daily} x="day" y="harsh_brakes" name="Harsh brakes" color="#c62828" xFormat={fmtDate} /> : <div className="skeleton" style={{ height: 240 }} />}</div>
        </section>
      </div>

      <section className="panel">
        <div className="panel-head"><h2>Fuel efficiency by powertrain</h2><span className="small muted">litres per 100 km, lower is better</span></div>
        {data && (
          <table className="table">
            <thead><tr><th>Powertrain</th><th className="r">Vehicles</th><th className="r">Distance</th><th className="r">L / 100 km</th><th style={{ width: '40%' }} aria-hidden="true" /></tr></thead>
            <tbody>
              {data.powertrain.map((p) => {
                const max = Math.max(...data.powertrain.map((x) => x.litres_per_100km || 0));
                return (
                  <tr key={p.powertrain}>
                    <td>{{ ICE: 'Petrol (ICE)', HEV: 'Hybrid (HEV)', PHEV: 'Plug-in hybrid (PHEV)', EV: 'Electric (EV)' }[p.powertrain] || p.powertrain}</td>
                    <td className="r num">{fmt(p.vehicles)}</td>
                    <td className="r num">{fmt(p.km)} km</td>
                    <td className="r num">{fmt(p.litres_per_100km, 2)}</td>
                    <td aria-hidden="true"><div style={{ height: 8, width: `${((p.litres_per_100km || 0) / max) * 100}%`, background: 'var(--series-1)', borderRadius: 2 }} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <Benchmark />
    </div>
  );
}
