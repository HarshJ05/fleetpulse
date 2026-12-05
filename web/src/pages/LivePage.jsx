import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, X } from 'lucide-react';
import { GROUPS, groupOf, useLiveFleet } from '../components/AndonStrip.jsx';
import { MarkerGlyph, markerState } from '../components/Markers.jsx';
import { LiveMap } from '../components/FleetMap.jsx';
import ErrorBox from '../components/ErrorBox.jsx';
import { useAlerts } from '../api.js';
import { alertValue, fmt, STATUS_LABEL } from '../format.js';
import { useTitle } from '../title.js';

const ELECTRIC = new Set(['EV']);
const HAS_BATTERY = new Set(['HEV', 'PHEV', 'EV']);

// The callout beside the selected vehicle on the map
function Callout({ v, onClose }) {
  return (
    <div className="callout-body" role="dialog" aria-label={`${v.name} details`}>
      <div className="callout-head">
        <b>{v.name}</b>
        <span className="muted small">{v.powertrain} · trip <span className="num">{v.trip}</span></span>
        <button type="button" className="icon-btn sm" onClick={onClose} aria-label="Close (Esc)"><X size={14} aria-hidden="true" /></button>
      </div>
      {v.rules.map((r) => (
        <div key={r.rule_key} className="callout-rule">
          {r.rule_label} · <b className="num">{alertValue(r)}</b> <span className="muted">{r.now ? 'now' : 'earlier on this trip'}</span>
        </div>
      ))}
      <dl className="callout-facts">
        <div><dt>{STATUS_LABEL[v.status]}</dt><dd className="num">{fmt(v.speed_kmh)}&nbsp;km/h</dd></div>
        {!ELECTRIC.has(v.powertrain) && <div><dt>Engine</dt><dd className="num">{fmt(v.rpm)}&nbsp;rpm</dd></div>}
        {HAS_BATTERY.has(v.powertrain) && <div><dt>Battery</dt><dd className="num">{v.soc == null ? '–' : `${v.soc}%`}</dd></div>}
      </dl>
      <div className="callout-links">
        <Link to={`/trips/${v.veh_id}/${v.trip}`} state={{ from: `/?v=${v.veh_id}`, label: 'Live' }}>Replay this trip <ArrowRight size={13} aria-hidden="true" /></Link>
        <Link to={`/vehicles/${v.veh_id}`}>History</Link>
      </div>
    </div>
  );
}

function Row({ v, selected, onSelect, showRules }) {
  return (
    <li>
      <button type="button" className={`vrow${selected ? ' sel' : ''}`} aria-pressed={selected} onClick={() => onSelect(selected ? null : v.veh_id)}
        aria-label={`${v.name}: ${v.rules.map((r) => `${r.rule_label} ${alertValue(r)} ${r.now ? 'now' : 'earlier on this trip'}`).join(', ')}${v.rules.length ? '. ' : ''}${STATUS_LABEL[v.status]} at ${v.speed_kmh} km/h`}>
        <MarkerGlyph state={markerState(v)} size={16} />
        <span className="vrow-main">
          <span className="vrow-top"><b>{v.name}</b><span className="muted small">trip <span className="num">{v.trip}</span></span></span>
          {showRules && v.rules.map((r) => <span key={r.rule_key} className="vrow-rule">{r.rule_label} <b className="num">{alertValue(r)}</b></span>)}
          <span className="vrow-state">{STATUS_LABEL[v.status]} · <span className="num">{v.speed_kmh}&nbsp;km/h</span></span>
        </span>
      </button>
      {selected && (
        <div className="vrow-actions">
          <Link to={`/trips/${v.veh_id}/${v.trip}`} state={{ from: `/?v=${v.veh_id}`, label: 'Live' }}>Replay this trip <ArrowRight size={13} aria-hidden="true" /></Link>
          <Link to={`/vehicles/${v.veh_id}`}>History</Link>
        </div>
      )}
    </li>
  );
}

// Breaking a rule right now first (speeding before the rest), then those that broke one earlier
const urgency = (v) => (v.rules.some((r) => r.rule_key === 'speeding') ? 10 : 0) + v.rules.length;
const HEADS = { now: 'Breaking a rule now', earlier: 'Broke a rule earlier on this trip', idling: 'Idling', driving: 'Driving', parked: 'Parked' };

function VehicleLists({ vehicles, selectedId, onSelect, tab, setTab, openTotal }) {
  const breaking = vehicles.filter((v) => v.rule_state);
  const groups = tab === 'breaks' ? ['now', 'earlier'] : GROUPS;
  return (
    <aside className="live-panel" aria-label="Vehicles" id="vehicle-list" tabIndex={-1}>
      <div className="ptabs" role="tablist" aria-label="Lists">
        <button type="button" role="tab" aria-selected={tab === 'breaks'} onClick={() => setTab('breaks')}>Rule breaks <span className="num">{breaking.length}</span></button>
        <button type="button" role="tab" aria-selected={tab === 'all'} onClick={() => setTab('all')}>All vehicles <span className="num">{vehicles.length}</span></button>
        <Link className="ptab-link" to="/alerts">Alerts <span className="num">{openTotal ?? '…'}</span></Link>
      </div>
      <div className="plist" role="tabpanel">
        {tab === 'breaks' && breaking.length === 0 && <p className="pempty">No vehicle has broken a rule on its current trip so far.</p>}
        {groups.map((g) => {
          const list = vehicles.filter((v) => groupOf(v) === g).sort((a, b) => urgency(b) - urgency(a) || a.veh_id - b.veh_id);
          if (!list.length) return null;
          return (
            <section key={g} aria-label={HEADS[g]}>
              <h2 className="phead">{HEADS[g]} <span className="num">{list.length}</span></h2>
              <ul className="vlist">{list.map((v) => <Row key={v.veh_id} v={v} selected={v.veh_id === selectedId} onSelect={onSelect} showRules={g === 'now' || g === 'earlier'} />)}</ul>
            </section>
          );
        })}
      </div>
      <Link className="pfoot" to="/alerts">All {openTotal ?? ''} open alerts from the 8 weeks <ArrowRight size={14} aria-hidden="true" /></Link>
    </aside>
  );
}

// Live stays mounted while you visit other pages (hidden, still updating), so coming back is instant
export default function LivePage({ active = true }) {
  const { vehicles, isError, error, refetch } = useLiveFleet();
  useTitle('Live', { detail: vehicles.length ? `${vehicles.length} vehicles on the replay loop` : '', enabled: active });
  const openAlerts = useAlerts('open');
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState('breaks');
  const selectedId = active && params.get('v') ? Number(params.get('v')) : null;
  const selected = vehicles.find((v) => v.veh_id === selectedId);
  const select = (id) => setParams(id == null ? {} : { v: String(id) });

  // Fly to a vehicle once when it is selected, not on every 2-second position update
  const [flyTarget, setFlyTarget] = useState(null);
  const [flownFor, setFlownFor] = useState(null);
  if (!selectedId && flownFor !== null) setFlownFor(null);
  if (selected && flownFor !== selectedId) {
    // a vehicle picked from the board that isn't breaking a rule shows up under "All vehicles"
    if (!selected.rule_state && tab === 'breaks') setTab('all');
    setFlownFor(selectedId);
    setFlyTarget([selected.lat, selected.lon]);
  }

  // Esc closes the callout
  useEffect(() => {
    if (!selectedId || !active) return undefined;
    const onKey = (e) => { if (e.key === 'Escape' && !e.target.closest?.('input, textarea')) setParams({}); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedId, setParams, active]);

  return (
    <div className="live">
      <h1 className="sr-only">Live fleet map</h1>
      <a className="skip" href="#vehicle-list">Skip to the vehicle list</a>
      <div className="map-wrap">
        {isError && <div className="map-error"><ErrorBox what="live positions" error={error} onRetry={refetch} /></div>}
        <LiveMap vehicles={vehicles} selectedId={selectedId} onSelect={select} flyTarget={flyTarget}
          callout={selected ? <Callout v={selected} onClose={() => select(null)} /> : null} />
        <div className="legend" aria-label="Map key">
          {['driving', 'idling', 'parked', 'now', 'earlier'].map((k) => (
            <span key={k}><MarkerGlyph state={k} />{{ driving: 'Driving', idling: 'Idling', parked: 'Parked', now: 'Breaking a rule now', earlier: 'Broke one earlier' }[k]}</span>
          ))}
        </div>
      </div>
      <VehicleLists vehicles={vehicles} selectedId={selectedId} onSelect={select} tab={tab} setTab={setTab}
        openTotal={openAlerts.data ? fmt(openAlerts.data.total) : null} />
    </div>
  );
}
