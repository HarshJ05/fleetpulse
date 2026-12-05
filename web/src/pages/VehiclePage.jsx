import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMemo, useState } from 'react';
import { ArrowLeft, Radio } from 'lucide-react';
import { useVehicle } from '../api.js';
import { useLiveFleet } from '../components/AndonStrip.jsx';
import { BarSeries } from '../components/Charts.jsx';
import VirtualTable from '../components/VirtualTable.jsx';
import ErrorBox, { isMissing, NotFoundPage } from '../components/ErrorBox.jsx';
import { FlagBadges } from './TripsPage.jsx';
import { prettyEngine, prettyGearbox } from './VehiclesPage.jsx';
import { fmt, fmtDate, fmtDateTime, STATUS_LABEL, STATUS_TONE } from '../format.js';
import { useTitle } from '../title.js';

const TRIP_COLUMNS = [
  { key: 'started_at', label: 'Started', width: '150px', render: (r) => fmtDateTime(r.started_at), num: true },
  { key: 'km', label: 'Distance', width: '100px', align: 'right', render: (r) => `${fmt(r.km, 1)} km` },
  { key: 'minutes', label: 'Driving', width: '90px', align: 'right', render: (r) => `${fmt(r.minutes)} min` },
  { key: 'max_speed', label: 'Top speed', width: '100px', align: 'right', render: (r) => `${fmt(r.max_speed)} km/h` },
  { key: 'harsh_brakes', label: 'Harsh brakes', width: '110px', align: 'right' },
  { key: 'flags', label: 'Alerts', width: 'minmax(200px, 1fr)', sortValue: (r) => r.flags.length, render: (r) => <FlagBadges flags={r.flags} /> },
];

export default function VehiclePage() {
  const { id } = useParams();
  useTitle(`Unit ${id}`);
  const navigate = useNavigate();
  const { data, isLoading, isError, error, refetch } = useVehicle(id);
  const { vehicles } = useLiveFleet();
  const live = vehicles.find((v) => v.veh_id === Number(id));
  const [onlyFlagged, setOnlyFlagged] = useState(false);

  // Fill in days with no driving, so the chart's spacing matches the calendar
  const daily = useMemo(() => {
    const rows = data?.daily || [];
    if (rows.length < 2) return rows;
    const byDay = new Map(rows.map((r) => [r.day, r]));
    const out = [];
    for (let d = new Date(`${rows[0].day}T00:00:00Z`); d <= new Date(`${rows.at(-1).day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) {
      const key = d.toISOString().slice(0, 10);
      out.push(byDay.get(key) || { day: key, km: 0 });
    }
    return out;
  }, [data]);

  if (isError && isMissing(error)) return <NotFoundPage title="Vehicle not found" text={`There is no unit “${id}” in this fleet.`} link={<Link to="/vehicles">See all 349 vehicles</Link>} />;
  if (isError) return <div className="page"><ErrorBox what="this vehicle" error={error} onRetry={refetch} notFound={{ text: `There is no unit ${id} in this fleet.`, link: <Link to="/vehicles">See all vehicles</Link> }} /></div>;
  if (isLoading) return <div className="page"><div className="skeleton" style={{ height: 30, width: 260 }} /><div className="skeleton" style={{ height: 400 }} /></div>;

  const v = data.vehicle;
  const totals = data.trips.reduce((acc, t) => ({ km: acc.km + t.km, idle: acc.idle + t.idle_s, brakes: acc.brakes + t.harsh_brakes, flagged: acc.flagged + (t.flags.length > 0) }), { km: 0, idle: 0, brakes: 0, flagged: 0 });

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <Link to="/vehicles" className="small" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><ArrowLeft size={14} /> All vehicles</Link>
          <h1 style={{ marginTop: 4 }}>{v.name}</h1>
          <p>{[v.powertrain, v.vehicle_class, v.engine && prettyEngine(v.engine), prettyGearbox(v.transmission), v.drive_wheels, v.weight_lb && `${fmt(v.weight_lb * 0.000453592, 1)} t weight class`].filter(Boolean).join(' · ')}</p>
        </div>
        {live ? (
          <Link to={`/?v=${v.veh_id}`} className="btn"><Radio size={15} /> On the live map · <span className={`badge ${STATUS_TONE[live.status]}`}>{STATUS_LABEL[live.status]}</span></Link>
        ) : <span className="badge plain">Not in the live replay</span>}
      </div>
      <section className="panel ledger trip-ledger" aria-label="Vehicle totals">
        <p>
          <span className="num">{fmt(data.trips.length)}</span> trips, <span className="num">{fmt(totals.km)}&nbsp;km</span>,{' '}
          <span className="num">{fmt(totals.idle / 3600, 1)}&nbsp;h</span> idling and <span className="num">{fmt(totals.brakes)}</span> harsh brakes.{' '}
          {totals.flagged > 0
            ? <button type="button" className="linklike" onClick={() => setOnlyFlagged((x) => !x)} aria-pressed={onlyFlagged}><span className="num">{fmt(totals.flagged)}</span> {totals.flagged === 1 ? 'trip' : 'trips'} broke a rule{onlyFlagged ? ' (showing only these)' : ''}</button>
            : 'No trip broke a rule.'}
        </p>
      </section>
      <section className="panel">
        <div className="panel-head"><h2>Distance per day</h2><span className="small muted">km</span></div>
        <div className="panel-body"><BarSeries data={daily} x="day" y="km" name="km" xFormat={fmtDate} height={200} /></div>
      </section>
      <section className="panel">
        <div className="panel-head"><h2>{onlyFlagged ? 'Trips that broke a rule' : 'Trips'}</h2>{onlyFlagged && <button type="button" className="btn ghost" onClick={() => setOnlyFlagged(false)}>Show all trips</button>}</div>
        <VirtualTable columns={TRIP_COLUMNS} rows={onlyFlagged ? data.trips.filter((t) => t.flags.length > 0) : data.trips} rowLabel="Trips of this vehicle" initialSort={{ key: 'started_at', dir: 'desc' }} height={Math.min(420, 40 + data.trips.length * 36)} onRowClick={(r) => navigate(`/trips/${r.veh_id}/${r.trip}`, { state: { from: `/vehicles/${id}`, label: v.name } })} />
      </section>
    </div>
  );
}
