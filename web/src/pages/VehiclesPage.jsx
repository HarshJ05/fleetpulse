import { useDeferredValue, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useVehicles } from '../api.js';
import VirtualTable from '../components/VirtualTable.jsx';
import ErrorBox from '../components/ErrorBox.jsx';
import { fmt, fmtDate } from '../format.js';
import { useTitle } from '../title.js';

// "4-GAS/ELECTRIC 1.8L" -> "4-cyl hybrid · 1.8 L": the raw logger strings are hard to read
export function prettyEngine(raw) {
  if (!raw) return '–';
  const size = raw.match(/(\d+(?:\.\d+)?)\s*L/i)?.[1];
  const cyl = raw.match(/^(\d+)-/)?.[1];
  const kind = /ELECTRIC/i.test(raw) ? 'hybrid' : /T\/C|TURBO/i.test(raw) ? 'turbo' : 'petrol';
  return [cyl && `${cyl}-cyl`, kind, size && `${size} L`].filter(Boolean).join(' · ');
}

// "6-SP AUTOMATIC" -> "6-speed automatic", "CVT" stays CVT
export function prettyGearbox(raw) {
  if (!raw) return null;
  const speeds = raw.match(/(\d+)\s*-?\s*SP/i)?.[1];
  const kind = raw.replace(/(\d+)\s*-?\s*SP(EED)?/i, '').trim().toLowerCase().replace(/\b(awd|4wd|ect|cvt)\b/g, (m) => m.toUpperCase());
  if (/^cvt$/i.test(raw.trim())) return 'CVT';
  return [speeds && `${speeds}-speed`, kind].filter(Boolean).join(' ');
}

const COLUMNS = [
  { key: 'name', label: 'Vehicle', width: '110px', sortValue: (r) => r.veh_id, hideInCard: true },
  { key: 'powertrain', label: 'Type', width: '70px' },
  { key: 'engine', label: 'Engine', width: 'minmax(160px, 1fr)', render: (r) => prettyEngine(r.engine), wideInCard: true },
  { key: 'km', label: 'Distance', width: '110px', align: 'right', render: (r) => `${fmt(r.km)} km` },
  { key: 'drive_hours', label: 'Driving', width: '90px', align: 'right', render: (r) => `${fmt(r.drive_hours, 1)} h` },
  { key: 'idle_hours', label: 'Idle', width: '80px', align: 'right', render: (r) => `${fmt(r.idle_hours, 1)} h` },
  { key: 'harsh_brakes', label: 'Harsh brakes', width: '110px', align: 'right' },
  { key: 'max_speed', label: 'Top speed', width: '100px', align: 'right', render: (r) => `${fmt(r.max_speed)} km/h` },
  { key: 'last_day', label: 'Last seen', width: '90px', render: (r) => fmtDate(r.last_day), num: true },
];

export default function VehiclesPage() {
  useTitle('Vehicles');
  const { data, isLoading, isError, error, refetch } = useVehicles();
  const navigate = useNavigate();
  const [type, setType] = useState('all');
  const [query, setQuery] = useState('');
  const q = useDeferredValue(query.trim().toLowerCase());
  const rows = useMemo(() => (data?.vehicles || []).filter((v) => (type === 'all' || v.powertrain === type)
    && (!q || v.name.toLowerCase().includes(q) || (v.engine || '').toLowerCase().includes(q))), [data, type, q]);

  return (
    <div className="page flush">
      <div className="page-head">
        <div><h1>Vehicles</h1><p className="facts">{data ? `${fmt(data.vehicles.length)} vehicles, driven 1 Nov – 26 Dec 2017.` : ' '}</p></div>
      </div>
      <section className="panel">
        <div className="toolbar">
          <label className="sr-only" htmlFor="veh-search">Search vehicles</label>
          <input id="veh-search" className="input" style={{ width: 220 }} name="vehicle-search" autoComplete="off" placeholder="Search unit or engine…" value={query} onChange={(e) => setQuery(e.target.value)} />
          <div className="tabs" role="group" aria-label="Powertrain">
            {['all', 'ICE', 'HEV', 'PHEV', 'EV'].map((t) => <button key={t} type="button" aria-pressed={type === t} onClick={() => setType(t)}>{t === 'all' ? 'All' : t}</button>)}
          </div>
        </div>
        {isError && <div className="panel-body"><ErrorBox what="vehicles" error={error} onRetry={refetch} /></div>}
        {isLoading ? <div className="panel-body"><div className="skeleton" style={{ height: 420 }} /></div> : (
          <VirtualTable columns={COLUMNS} rows={rows} rowLabel="Vehicles" initialSort={{ key: 'km', dir: 'desc' }} height="calc(100vh - 290px)" onRowClick={(r) => navigate(`/vehicles/${r.veh_id}`)}
            cardTitle={(r) => <>{r.name} <span className="muted small">{r.powertrain}</span></>} />
        )}
      </section>
    </div>
  );
}
