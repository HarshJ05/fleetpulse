import { useDeferredValue, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Search } from 'lucide-react';
import { useTrips } from '../api.js';
import VirtualTable from '../components/VirtualTable.jsx';
import ErrorBox from '../components/ErrorBox.jsx';
import { fmt, fmtDateTime, RULE_LABEL } from '../format.js';
import RuleBadge from '../components/RuleBadge.jsx';
import { useTitle } from '../title.js';

export function FlagBadges({ flags }) {
  if (!flags?.length) return null;
  return <span className="flags">{flags.map((f) => <RuleBadge key={f} rule={f} />)}</span>;
}

const COLUMNS = [
  { key: 'started_at', label: 'Started', width: '150px', render: (r) => fmtDateTime(r.started_at), num: true },
  { key: 'name', label: 'Vehicle', width: '110px', sortValue: (r) => r.veh_id, hideInCard: true },
  { key: 'powertrain', label: 'Type', width: '70px', hideInCard: true },
  { key: 'km', label: 'Distance', width: '100px', align: 'right', render: (r) => `${fmt(r.km, 1)} km` },
  { key: 'minutes', label: 'Driving', width: '90px', align: 'right', render: (r) => `${fmt(r.minutes)} min` },
  { key: 'max_speed', label: 'Top speed', width: '100px', align: 'right', render: (r) => `${fmt(r.max_speed)} km/h` },
  { key: 'idle_s', label: 'Idle', width: '80px', align: 'right', render: (r) => `${fmt(r.idle_s / 60, 1)} min` },
  { key: 'harsh_brakes', label: 'Harsh brakes', width: '110px', align: 'right' },
  { key: 'flags', label: 'Alerts', width: 'minmax(200px, 1fr)', sortValue: (r) => r.flags.length, render: (r) => <FlagBadges flags={r.flags} />, hideInCard: true },
];

export default function TripsPage() {
  useTitle('Trips');
  const { data, isLoading, isError, error, refetch } = useTrips();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState(params.get('q') || '');
  const flag = params.get('alert') || 'all';
  const setFlag = (v) => setParams(v === 'all' ? {} : { alert: v }, { replace: true });
  const q = useDeferredValue(query.trim().toLowerCase());

  const rows = useMemo(() => (data?.trips || []).filter((t) => {
    if (flag === 'flagged' && t.flags.length === 0) return false;
    if (flag !== 'all' && flag !== 'flagged' && !t.flags.includes(flag)) return false;
    if (q && !t.name.toLowerCase().includes(q) && !String(t.trip).includes(q)) return false;
    return true;
  }), [data, q, flag]);

  return (
    <div className="page flush">
      <div className="page-head">
        <div>
          <h1>Trips</h1>
          <p className="facts">{data ? <>{fmt(data.trips.length)} trips, of which <button type="button" className="linklike" aria-pressed={flag === 'flagged'} onClick={() => setFlag(flag === 'flagged' ? 'all' : 'flagged')}>{fmt(data.trips.filter((t) => t.flags.length).length)} broke a rule</button>.</> : ' '}</p>
        </div>
      </div>
      <section className="panel">
        <div className="toolbar">
          <label className="sr-only" htmlFor="trip-search">Search trips</label>
          <div style={{ position: 'relative' }}>
            <Search size={15} style={{ position: 'absolute', left: 9, top: 9, color: 'var(--ink-3)' }} aria-hidden="true" />
            <input id="trip-search" className="input" style={{ paddingLeft: 30, width: 240 }} name="trip-search" autoComplete="off" placeholder="Search vehicle or trip number…" value={query} onChange={(e) => { setQuery(e.target.value); const p = new URLSearchParams(params); if (e.target.value.trim()) p.set('q', e.target.value.trim()); else p.delete('q'); setParams(p, { replace: true }); }} />
          </div>
          <label className="sr-only" htmlFor="trip-flag">Filter by alert</label>
          <select id="trip-flag" className="select" value={flag} onChange={(e) => setFlag(e.target.value)}>
            <option value="all">All trips</option>
            <option value="flagged">Any alert</option>
            <option value="speeding">Speeding</option>
            <option value="idling">Long idling</option>
            <option value="harsh_braking">Harsh braking</option>
          </select>
          <span className="grow" />
        </div>
        {isError && <div className="panel-body"><ErrorBox what="trips" error={error} onRetry={refetch} /></div>}
        {isLoading ? <div className="panel-body"><div className="skeleton" style={{ height: 480 }} /></div> : (
          <VirtualTable
            columns={COLUMNS}
            rows={rows}
            rowLabel="Trips"
            initialSort={{ key: 'started_at', dir: 'desc' }}
            height="calc(100vh - 300px)"
            onRowClick={(r) => navigate(`/trips/${r.veh_id}/${r.trip}`, { state: { from: `/trips?${params.toString()}`, label: 'Trips' } })}
            cardTitle={(r) => <>{r.name} <span className="muted small">{r.powertrain}</span> <FlagBadges flags={r.flags} /></>}
          />
        )}
      </section>
    </div>
  );
}
