import { Link } from 'react-router-dom';
import { useOverview } from '../api.js';
import ErrorBox from '../components/ErrorBox.jsx';
import { BarSeries, LineSeries } from '../components/Charts.jsx';
import { fmt, fmtDate } from '../format.js';
import { useTitle } from '../title.js';

export default function OverviewPage() {
  useTitle('Fleet overview');
  const { data, isLoading, isError, error, refetch } = useOverview();
  if (isError) return <div className="page"><ErrorBox what="the overview" error={error} onRetry={refetch} /></div>;
  const t = data?.totals;
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Fleet overview</h1>
          <p>{t ? `${fmtDate(t.first_day)} – ${fmtDate(t.last_day)} 2017 · real OBD-II logs` : 'Loading…'}</p>
        </div>
      </div>

      {isLoading ? <div className="skeleton" style={{ height: 74 }} /> : (
        <section className="panel ledger" aria-label="Fleet totals">
          <p className="ledger-lede">
            <Link to="/vehicles"><span className="num">{fmt(t.vehicles)}</span> vehicles</Link> made <Link to="/trips"><span className="num">{fmt(t.trips)}</span> trips</Link> and drove{' '}
            <span className="num">{fmt(t.km)}&nbsp;km</span>, burning about <span className="num">{fmt(t.fuel_l)}&nbsp;L</span> of fuel.
            Engines <Link to="/trips?sort=idle_s:desc">idled for <span className="num">{fmt(t.idle_hours)}&nbsp;h</span></Link> and drivers <Link to="/trips?sort=harsh_brakes:desc">braked hard <span className="num">{fmt(t.harsh_brakes)}</span> times</Link>.
          </p>
          <p className="small muted">
            From <span className="num">{fmt(t.readings)}</span> sensor readings, about one per second while driving. Fuel is logged or estimated from air flow.
            A harsh brake is slowing down faster than 15 km/h per second. <Link to="/how-its-built">How this is computed</Link>
          </p>
        </section>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 380px), 1fr))', gap: 16 }}>
        <section className="panel">
          <div className="panel-head"><h2>Distance driven per day</h2><span className="small muted">km</span></div>
          <div className="panel-body">{data ? <LineSeries data={data.daily} x="day" xFormat={fmtDate} series={[{ key: 'km', name: 'km', color: '#24557f' }]} /> : <div className="skeleton" style={{ height: 240 }} />}</div>
        </section>
        <section className="panel">
          <div className="panel-head"><h2>Harsh brakes per day</h2><span className="small muted">events</span></div>
          <div className="panel-body">{data ? <BarSeries data={data.daily} x="day" y="harsh_brakes" name="Harsh brakes" color="#4a5b6b" xFormat={fmtDate} /> : <div className="skeleton" style={{ height: 240 }} />}</div>
        </section>
      </div>

      <section className="panel">
        <div className="panel-head"><h2>Fuel efficiency by powertrain</h2><span className="small muted">litres per 100 km, lower is better</span></div>
        {data && (
          <table className="table">
            <thead><tr><th>Powertrain</th><th className="r">Vehicles</th><th className="r">Distance</th><th className="r">L / 100 km</th><th className="bar-col" style={{ width: '40%' }} aria-hidden="true" /></tr></thead>
            <tbody>
              {data.powertrain.map((p) => {
                const max = Math.max(...data.powertrain.map((x) => x.litres_per_100km || 0));
                return (
                  <tr key={p.powertrain}>
                    <td>{{ ICE: 'Petrol (ICE)', HEV: 'Hybrid (HEV)', PHEV: 'Plug-in hybrid (PHEV)', EV: 'Electric (EV)' }[p.powertrain] || p.powertrain}</td>
                    <td className="r num">{fmt(p.vehicles)}</td>
                    <td className="r num">{fmt(p.km)} km</td>
                    <td className="r num">{p.powertrain === 'EV' ? <span className="muted">electric</span> : fmt(p.litres_per_100km, 2)}</td>
                    <td className="bar-col" aria-hidden="true"><div style={{ height: 8, width: `${((p.litres_per_100km || 0) / max) * 100}%`, background: 'var(--series-1)', borderRadius: 2 }} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

    </div>
  );
}
