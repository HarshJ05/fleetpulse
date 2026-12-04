import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, X } from 'lucide-react';
import { useLiveFleet } from '../components/AndonStrip.jsx';
import { LiveMap } from '../components/FleetMap.jsx';
import ErrorBox from '../components/ErrorBox.jsx';
import { useAlerts } from '../api.js';
import { alertValue, fmt, fmtDateTime, RULE_TONE, STATUS_LABEL, STATUS_TONE } from '../format.js';

function VehiclePanel({ v, onClose }) {
  return (
    <section className="panel" aria-labelledby="sel-title">
      <div className="panel-head">
        <div>
          <h2 id="sel-title">{v.name}</h2>
          <p className="small muted">{v.powertrain} · replaying trip <span className="num">{v.trip}</span></p>
        </div>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <span className={`badge ${STATUS_TONE[v.status]}`}>{STATUS_LABEL[v.status]}</span>
          <button type="button" className="btn ghost" onClick={onClose} aria-label="Close vehicle details"><X size={16} /></button>
        </div>
      </div>
      {v.alert && (
        <div className="panel-body flags-now">
          {v.alerts.map((a) => <span key={a.id} className={`badge ${RULE_TONE[a.rule_key]}`}>{a.rule_label}: {alertValue(a)}</span>)}
        </div>
      )}
      <dl className="telemetry">
        <div><dt>Speed</dt><dd>{fmt(v.speed_kmh)} <span className="small muted">km/h</span></dd></div>
        <div><dt>Engine</dt><dd>{fmt(v.rpm)} <span className="small muted">rpm</span></dd></div>
        <div><dt>Fuel rate</dt><dd>{fmt(v.fuel_lph, 1)} <span className="small muted">L/h</span></dd></div>
        <div><dt>Battery</dt><dd>{v.soc == null ? '–' : <>{v.soc} <span className="small muted">%</span></>}</dd></div>
      </dl>
      <div className="panel-body" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Link className="btn primary" to={`/trips/${v.veh_id}/${v.trip}`}>Replay this trip <ArrowRight size={15} /></Link>
        <Link className="btn" to={`/vehicles/${v.veh_id}`}>Vehicle history</Link>
      </div>
    </section>
  );
}

// The andon question: which vehicles need attention right now? (Idling at a red light is normal,
// so only vehicles whose current trip broke a rule are listed.)
function CallingNow({ vehicles, onSelect }) {
  const calling = vehicles.filter((v) => v.alert).sort((a, b) => a.veh_id - b.veh_id);
  return (
    <section className="panel" aria-labelledby="calling-title">
      <div className="panel-head">
        <h2 id="calling-title">Needs attention now</h2>
        <span className="small muted num">{calling.length} of {vehicles.length}</span>
      </div>
      {calling.length === 0 ? (
        <p className="panel-body small muted">No vehicle on the road right now has broken a rule on its current trip.</p>
      ) : (
        <ul className="calling">
          {calling.map((v) => (
            <li key={v.veh_id}>
              <button type="button" onClick={() => onSelect(v.veh_id)}>
                <i className="state-chip alert" aria-hidden="true" />
                <b>{v.name}</b>
                <span className="why">{v.alerts.map((a) => a.rule_label).join(', ')}</span>
                <span className="small muted">{STATUS_LABEL[v.status]}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function RecentAlerts() {
  const { data, isLoading } = useAlerts('open');
  const latest = data?.alerts.slice(0, 6) || [];
  return (
    <section className="panel" aria-labelledby="alerts-title">
      <div className="panel-head">
        <h2 id="alerts-title">Most recent alerts in the data</h2>
        <Link to="/alerts" className="small">All {data ? fmt(data.total) : ''}</Link>
      </div>
      {isLoading && <div className="panel-body"><div className="skeleton" style={{ height: 160 }} /></div>}
      <ul className="alert-list">
        {latest.map((a) => (
          <li key={a.id}>
            <Link to={`/trips/${a.veh_id}/${a.trip}?alert=${a.rule_key}`}>
              <span className={`badge ${RULE_TONE[a.rule_key]}`}>{a.rule_label}</span>
              <b>{a.name}</b>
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
  const { vehicles, isError, error, refetch } = useLiveFleet();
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
        {isError && <div className="map-error"><ErrorBox what="live positions" error={error} onRetry={refetch} /></div>}
        <LiveMap vehicles={vehicles} selectedId={selectedId} onSelect={select} flyTarget={flyTarget} />
        <div className="legend">
          <span><i className="state-chip driving" aria-hidden="true" />Driving</span>
          <span><i className="state-chip idling" aria-hidden="true" />Idling</span>
          <span><i className="state-chip parked" aria-hidden="true" />Parked</span>
          <span><i className="state-chip alert" aria-hidden="true" />Alert on this trip</span>
        </div>
      </div>
      <div className="side">
        {selected && <VehiclePanel v={selected} onClose={() => select(null)} />}
        <CallingNow vehicles={vehicles} onSelect={select} />
        <RecentAlerts />
      </div>
    </div>
  );
}
