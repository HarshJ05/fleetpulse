import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Radio } from 'lucide-react';
import { useVehicle } from '../api.js';
import { useLiveFleet } from '../components/AndonStrip.jsx';
import { BarSeries } from '../components/Charts.jsx';
import VirtualTable from '../components/VirtualTable.jsx';
import ErrorBox from '../components/ErrorBox.jsx';
import { FlagBadges } from './TripsPage.jsx';
import { fmt, fmtDate, fmtDateTime, STATUS_LABEL, STATUS_TONE } from '../format.js';

const TRIP_COLUMNS = [
  { key: 'started_at', label: 'Started (UTC)', width: '150px', render: (r) => fmtDateTime(r.started_at), num: true },
  { key: 'km', label: 'Distance', width: '100px', align: 'right', render: (r) => `${fmt(r.km, 1)} km` },
  { key: 'minutes', label: 'Driving', width: '90px', align: 'right', render: (r) => `${fmt(r.minutes)} min` },
  { key: 'max_speed', label: 'Top speed', width: '100px', align: 'right', render: (r) => `${fmt(r.max_speed)} km/h` },
  { key: 'harsh_brakes', label: 'Harsh brakes', width: '110px', align: 'right' },
  { key: 'flags', label: 'Alerts', width: 'minmax(200px, 1fr)', sortValue: (r) => r.flags.length, render: (r) => <FlagBadges flags={r.flags} /> },
];

export default function VehiclePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data, isLoading, isError, error, refetch } = useVehicle(id);
  const { vehicles } = useLiveFleet();
  const live = vehicles.find((v) => v.veh_id === Number(id));

  if (isError) return <div className="page"><ErrorBox what="this vehicle" error={error} onRetry={refetch} /></div>;
  if (isLoading) return <div className="page"><div className="skeleton" style={{ height: 30, width: 260 }} /><div className="skeleton" style={{ height: 400 }} /></div>;

  const v = data.vehicle;
  const totals = data.trips.reduce((acc, t) => ({ km: acc.km + t.km, idle: acc.idle + t.idle_s, brakes: acc.brakes + t.harsh_brakes, flagged: acc.flagged + (t.flags.length > 0) }), { km: 0, idle: 0, brakes: 0, flagged: 0 });

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <Link to="/vehicles" className="small" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><ArrowLeft size={14} /> All vehicles</Link>
          <h1 style={{ marginTop: 4 }}>{v.name}</h1>
          <p>{[v.powertrain, v.vehicle_class, v.engine, v.transmission, v.drive_wheels, v.weight_lb && `${fmt(v.weight_lb)} lb class`].filter(Boolean).join(' · ')}</p>
        </div>
        {live ? (
          <Link to={`/?v=${v.veh_id}`} className="btn"><Radio size={15} /> On the live map · <span className={`badge ${STATUS_TONE[live.status]}`}>{STATUS_LABEL[live.status]}</span></Link>
        ) : <span className="badge plain">Not in the live replay</span>}
      </div>
      <div className="kpis">
        <div className="kpi"><span className="label">Trips</span><span className="value">{fmt(data.trips.length)}</span></div>
        <div className="kpi"><span className="label">Distance</span><span className="value">{fmt(totals.km)} km</span></div>
        <div className="kpi"><span className="label">Idle</span><span className="value">{fmt(totals.idle / 3600, 1)} h</span></div>
        <div className="kpi"><span className="label">Harsh brakes</span><span className="value">{fmt(totals.brakes)}</span></div>
        <div className="kpi"><span className="label">Trips with alerts</span><span className="value">{fmt(totals.flagged)}</span></div>
      </div>
      <section className="panel">
        <div className="panel-head"><h2>Distance per day</h2><span className="small muted">km</span></div>
        <div className="panel-body"><BarSeries data={data.daily} x="day" y="km" name="km" xFormat={fmtDate} height={200} /></div>
      </section>
      <section className="panel">
        <div className="panel-head"><h2>Trips</h2><span className="small muted">click to replay</span></div>
        <VirtualTable columns={TRIP_COLUMNS} rows={data.trips} rowLabel="Trips of this vehicle" initialSort={{ key: 'started_at', dir: 'desc' }} height={Math.min(420, 40 + data.trips.length * 36)} onRowClick={(r) => navigate(`/trips/${r.veh_id}/${r.trip}`)} />
      </section>
    </div>
  );
}
