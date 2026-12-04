import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, X } from 'lucide-react';
import { useLiveFleet } from '../components/AndonStrip.jsx';
import { LiveMap } from '../components/FleetMap.jsx';
import { useAlerts } from '../api.js';
import { alertValue, fmt, fmtDateTime, RULE_TONE, STATUS_LABEL, STATUS_TONE } from '../format.js';

function VehiclePanel({ v, onClose }) {
  return (
    <section className="panel" aria-labelledby="sel-title">
      <div className="panel-head">
        <div>
          <h2 id="sel-title">{v.name}</h2>
          <p className="small muted">{v.powertrain} · trip <span className="num">{v.trip}</span></p>
        </div>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <span className={`badge ${STATUS_TONE[v.status]}`}>{STATUS_LABEL[v.status]}</span>
          <button type="button" className="btn ghost" onClick={onClose} aria-label="Close vehicle details"><X size={16} /></button>
        </div>
      </div>
      {v.alert && <div className="panel-body" style={{ paddingBottom: 0 }}><span className="badge stop">This trip broke an alert rule</span></div>}
      <dl className="telemetry" style={{ margin: '12px 0 0' }}>
        <div><dt>Speed</dt><dd>{fmt(v.speed_kmh)} <span className="small muted">km/h</span></dd></div>
        <div><dt>Engine</dt><dd>{fmt(v.rpm)} <span className="small muted">rpm</span></dd></div>
        <div><dt>Fuel rate</dt><dd>{fmt(v.fuel_lph, 1)} <span className="small muted">L/h</span></dd></div>
        <div><dt>Battery</dt><dd>{v.soc == null ? '–' : <>{v.soc} <span className="small muted">%</span></>}</dd></div>
        <div><dt>Last reading</dt><dd>{v.age_s < 3 ? 'now' : `${fmt(v.age_s)} s ago`}</dd></div>
        <div><dt>Position</dt><dd className="small">{v.lat.toFixed(4)}, {v.lon.toFixed(4)}</dd></div>
      </dl>
      <div className="panel-body" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Link className="btn primary" to={`/trips/${v.veh_id}/${v.trip}`}>Replay this trip <ArrowRight size={15} /></Link>
        <Link className="btn" to={`/vehicles/${v.veh_id}`}>Vehicle history</Link>
      </div>
    </section>
  );
}

function OpenAlerts() {
  const { data, isLoading } = useAlerts('open');
  const latest = data?.alerts.slice(0, 8) || [];
  return (
    <section className="panel" aria-labelledby="alerts-title">
      <div className="panel-head">
        <h2 id="alerts-title">Latest open alerts</h2>
        <Link to="/alerts" className="small">All {data ? fmt(data.total) : ''}</Link>
      </div>
      {isLoading && <div className="panel-body"><div className="skeleton" style={{ height: 180 }} /></div>}
      <ul className="alert-list">
        {latest.map((a) => (
          <li key={a.id}>
            <Link to={`/trips/${a.veh_id}/${a.trip}`}>
              <span className={`badge ${RULE_TONE[a.rule_key]}`}>{a.rule_label}</span>
              <b style={{ fontWeight: 500 }}>{a.name}</b>
              <span className="num small">{alertValue(a)}</span>
              <span className="meta">{fmtDateTime(a.started_at)} UTC · trip {a.trip}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function LivePage() {
  const { vehicles, isError, error } = useLiveFleet();
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('v') ? Number(params.get('v')) : null;
  const selected = vehicles.find((v) => v.veh_id === selectedId);
  // Fly to a vehicle once when it is selected, not on every 2-second position update
  const [flyTarget, setFlyTarget] = useState(null);
  const [flownFor, setFlownFor] = useState(null);
  if (!selectedId && flownFor !== null) setFlownFor(null);
  if (selected && flownFor !== selectedId) {
    setFlownFor(selectedId);
    setFlyTarget([selected.lat, selected.lon]);
  }

  const select = (id) => setParams(id == null ? {} : { v: String(id) });

  return (
    <div className="live">
      <h1 className="sr-only">Live fleet map</h1>
      <div className="map-wrap">
        {isError && <div className="error-box" style={{ position: 'absolute', zIndex: 600, top: 12, left: 12 }}>Could not load live positions: {error.message}</div>}
        <LiveMap vehicles={vehicles} selectedId={selectedId} onSelect={select} flyTarget={flyTarget} />
        <div className="legend" aria-hidden="true">
          <span><i className="dot" style={{ background: 'var(--run)' }} />Driving</span>
          <span><i className="dot" style={{ background: 'var(--call)' }} />Idling</span>
          <span><i className="dot" style={{ background: 'var(--standby)' }} />Parked</span>
          <span><i className="dot" style={{ background: 'var(--stop)' }} />Alert trip</span>
        </div>
      </div>
      <div className="side">
        {selected ? <VehiclePanel v={selected} onClose={() => select(null)} /> : (
          <section className="panel">
            <div className="panel-body" style={{ display: 'grid', gap: 6 }}>
              <h2>Select a vehicle</h2>
              <p className="small muted">Click a light in the strip above or a square on the map to see live telemetry. Positions update every 2 seconds from real trips recorded in Ann Arbor, Michigan.</p>
            </div>
          </section>
        )}
        <OpenAlerts />
      </div>
    </div>
  );
}
