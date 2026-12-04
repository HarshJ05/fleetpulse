import { useDeferredValue, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useVehicles } from '../api.js';
import VirtualTable from '../components/VirtualTable.jsx';
import { fmt, fmtDate } from '../format.js';

const COLUMNS = [
  { key: 'name', label: 'Vehicle', width: '110px', sortValue: (r) => r.veh_id },
  { key: 'powertrain', label: 'Type', width: '70px' },
  { key: 'vehicle_class', label: 'Class', width: '80px' },
  { key: 'engine', label: 'Engine', width: 'minmax(160px, 1fr)', render: (r) => r.engine || '–' },
  { key: 'km', label: 'Distance', width: '110px', align: 'right', render: (r) => `${fmt(r.km)} km` },
  { key: 'drive_hours', label: 'Driving', width: '90px', align: 'right', render: (r) => `${fmt(r.drive_hours, 1)} h` },
  { key: 'idle_hours', label: 'Idle', width: '80px', align: 'right', render: (r) => `${fmt(r.idle_hours, 1)} h` },
  { key: 'harsh_brakes', label: 'Hard stops', width: '100px', align: 'right' },
  { key: 'max_speed', label: 'Top speed', width: '100px', align: 'right', render: (r) => `${fmt(r.max_speed)} km/h` },
  { key: 'last_day', label: 'Last seen', width: '90px', render: (r) => fmtDate(r.last_day), num: true },
];

export default function VehiclesPage() {
  const { data, isLoading, isError, error } = useVehicles();
  const navigate = useNavigate();
  const [type, setType] = useState('all');
  const [query, setQuery] = useState('');
  const q = useDeferredValue(query.trim().toLowerCase());
  const rows = useMemo(() => (data?.vehicles || []).filter((v) => (type === 'all' || v.powertrain === type)
    && (!q || v.name.toLowerCase().includes(q) || (v.engine || '').toLowerCase().includes(q))), [data, type, q]);

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Vehicles</h1><p>All {data ? fmt(data.vehicles.length) : ''} vehicles with their totals for the 8 weeks. Details come from PostgreSQL, totals from ClickHouse.</p></div>
      </div>
      <section className="panel">
        <div className="toolbar">
          <label className="sr-only" htmlFor="veh-search">Search vehicles</label>
          <input id="veh-search" className="input" style={{ width: 220 }} name="vehicle-search" autoComplete="off" placeholder="Search unit or engine…" value={query} onChange={(e) => setQuery(e.target.value)} />
          <div className="tabs" role="group" aria-label="Powertrain">
            {['all', 'ICE', 'HEV', 'PHEV', 'EV'].map((t) => <button key={t} type="button" aria-pressed={type === t} onClick={() => setType(t)}>{t === 'all' ? 'All' : t}</button>)}
          </div>
        </div>
        {isError && <div className="panel-body"><div className="error-box">{error.message}</div></div>}
        {isLoading ? <div className="panel-body"><div className="skeleton" style={{ height: 420 }} /></div> : (
          <VirtualTable columns={COLUMNS} rows={rows} rowLabel="Vehicles" initialSort={{ key: 'km', dir: 'desc' }} height="calc(100vh - 290px)" onRowClick={(r) => navigate(`/vehicles/${r.veh_id}`)} />
        )}
      </section>
    </div>
  );
}
