import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, X } from 'lucide-react';
import { useLiveFleet } from '../components/AndonStrip.jsx';
import { LiveMap } from '../components/FleetMap.jsx';
import ErrorBox from '../components/ErrorBox.jsx';
import { useAlerts } from '../api.js';
import { alertValue, fmt, STATUS_LABEL, STATUS_TONE } from '../format.js';

const ELECTRIC = new Set(['EV']);
const HAS_BATTERY = new Set(['HEV', 'PHEV', 'EV']);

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
          <button type="button" className="btn ghost" onClick={onClose} aria-label="Close vehicle details (Esc)"><X size={16} /></button>
        </div>
      </div>
      {v.alert && (
        <div className="panel-body flags-now">
          {v.alerts.map((a) => <span key={a.id} className="badge stop">{a.rule_label}: {alertValue(a)}</span>)}
        </div>
      )}
      <dl className="telemetry">
        <div><dt>Speed</dt><dd>{fmt(v.speed_kmh)} <span className="small muted">km/h</span></dd></div>
        {!ELECTRIC.has(v.powertrain) && <div><dt>Engine</dt><dd>{fmt(v.rpm)} <span className="small muted">rpm</span></dd></div>}
        {!ELECTRIC.has(v.powertrain) && <div><dt>Fuel rate</dt><dd>{v.fuel_lph > 0 ? <>{fmt(v.fuel_lph, 1)} <span className="small muted">L/h</span></> : <span className="small muted">not recorded</span>}</dd></div>}
        {HAS_BATTERY.has(v.powertrain) && <div><dt>Battery</dt><dd>{v.soc == null ? <span className="small muted">not recorded</span> : <>{v.soc} <span className="small muted">%</span></>}</dd></div>}
      </dl>
      <div className="panel-body" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Link className="btn primary" to={`/trips/${v.veh_id}/${v.trip}`} state={{ from: `/?v=${v.veh_id}`, label: 'Live map' }}>Replay this trip <ArrowRight size={15} /></Link>
        <Link className="btn" to={`/vehicles/${v.veh_id}`}>Vehicle history</Link>
      </div>
    </section>
  );
}

// Most urgent first: speeding, then the number of rules broken on the current trip
const urgency = (v) => (v.alerts.some((a) => a.rule_key === 'speeding') ? 10 : 0) + v.alerts.length;

function NeedsAttention({ vehicles, onSelect }) {
  const calling = vehicles.filter((v) => v.alert).sort((a, b) => urgency(b) - urgency(a) || a.veh_id - b.veh_id);
  return (
    <section className="panel" aria-labelledby="calling-title" id="needs-attention" tabIndex={-1}>
      <div className="panel-head">
        <h2 id="calling-title">Broke a rule on this trip</h2>
        <span className="small muted num">{calling.length} of {vehicles.length}</span>
      </div>
      {calling.length === 0 ? (
        <p className="panel-body small muted">No vehicle on the road right now has broken a rule on its current trip.</p>
      ) : (
        <ul className="calling">
          {calling.map((v) => (
            <li key={v.veh_id}>
              <button type="button" onClick={() => onSelect(v.veh_id)} aria-label={`${v.name}: ${v.alerts.map((a) => `${a.rule_label} ${alertValue(a)}`).join(', ')}. Now ${STATUS_LABEL[v.status].toLowerCase()} at ${v.speed_kmh} km/h`}>
                <i className={`state-chip ${v.status}`} aria-hidden="true" />
                <b>{v.name}</b>
                <span className="why">
                  {v.alerts.map((a) => <span key={a.id} className="why-item">{a.rule_label} <span className="num">{alertValue(a)}</span></span>)}
                  <span className="now small muted">Now {STATUS_LABEL[v.status].toLowerCase()} · <span className="num">{v.speed_kmh} km/h</span></span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function LivePage() {
  const { vehicles, isError, error, refetch } = useLiveFleet();
  const openAlerts = useAlerts('open');
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('v') ? Number(params.get('v')) : null;
  const selected = vehicles.find((v) => v.veh_id === selectedId);
  const select = (id) => setParams(id == null ? {} : { v: String(id) });

  // Fly to a vehicle once when it is selected, not on every 2-second position update
  const [flyTarget, setFlyTarget] = useState(null);
  const [flownFor, setFlownFor] = useState(null);
  if (!selectedId && flownFor !== null) setFlownFor(null);
  if (selected && flownFor !== selectedId) {
    setFlownFor(selectedId);
    setFlyTarget([selected.lat, selected.lon]);
  }

  // Esc closes the vehicle panel
  useEffect(() => {
    if (!selectedId) return undefined;
    const onKey = (e) => { if (e.key === 'Escape' && !e.target.closest?.('input, textarea')) setParams({}); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedId, setParams]);

  return (
    <div className="live">
      <h1 className="sr-only">Live fleet map</h1>
      <a className="skip" href="#needs-attention">Skip to vehicles that need attention</a>
      <div className="side">
        {selected && <VehiclePanel v={selected} onClose={() => select(null)} />}
        <NeedsAttention vehicles={vehicles} onSelect={select} />
        <Link className="panel history-link" to="/alerts">
          <span><b className="num">{openAlerts.data ? fmt(openAlerts.data.total) : '…'}</b> open alerts across the 8 weeks of data</span>
          <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </div>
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
    </div>
  );
}
