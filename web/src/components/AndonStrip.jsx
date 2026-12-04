// The andon strip: one light per live vehicle, like a factory line board.
// Green = driving, amber = idling, grey = parked, red = its current trip broke an alert rule.
import { useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAlerts, useLive } from '../api.js';
import { STATUS_LABEL } from '../format.js';

export function useLiveFleet() {
  const live = useLive();
  const alerts = useAlerts('open');
  const alertTrips = useMemo(
    () => new Set((alerts.data?.alerts || []).map((a) => `${a.veh_id}:${a.trip}`)),
    [alerts.data],
  );
  const vehicles = useMemo(
    () => (live.data?.vehicles || [])
      .map((v) => ({ ...v, alert: alertTrips.has(`${v.veh_id}:${v.trip}`) }))
      .sort((a, b) => a.veh_id - b.veh_id),
    [live.data, alertTrips],
  );
  return { ...live, vehicles };
}

export default function AndonStrip() {
  const { vehicles, isLoading, isError } = useLiveFleet();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const selected = Number(params.get('v'));

  const tally = { driving: 0, idling: 0, parked: 0, alert: 0 };
  for (const v of vehicles) { tally[v.status] += 1; if (v.alert) tally.alert += 1; }

  return (
    <header className="strip" aria-label="Live fleet status">
      <div className="strip-tally">
        <div className="tally"><b>{tally.driving}</b><span><i className="dot" style={{ background: 'var(--run)' }} />Driving</span></div>
        <div className="tally"><b>{tally.idling}</b><span><i className="dot" style={{ background: 'var(--call)' }} />Idling</span></div>
        <div className="tally"><b>{tally.parked}</b><span><i className="dot" style={{ background: 'var(--standby)' }} />Parked</span></div>
        <div className="tally"><b>{tally.alert}</b><span><i className="dot" style={{ background: 'var(--stop)' }} />On alert trip</span></div>
      </div>
      <div className="strip-cells" role="group" aria-label="Vehicles, one light each">
        {isLoading && Array.from({ length: 60 }, (_, i) => <span key={i} className="cell skeleton" />)}
        {vehicles.map((v) => (
          <button
            key={v.veh_id}
            type="button"
            className="cell"
            data-state={v.status}
            data-alert={v.alert}
            aria-pressed={selected === v.veh_id}
            title={`${v.name} · ${STATUS_LABEL[v.status]}${v.alert ? ' · alert on this trip' : ''} · ${v.speed_kmh} km/h`}
            aria-label={`${v.name}, ${STATUS_LABEL[v.status]}${v.alert ? ', alert on this trip' : ''}`}
            onClick={() => navigate(`/?v=${v.veh_id}`)}
          />
        ))}
      </div>
      <span className="replay-tag" title="Real trips recorded in Nov 2017, replayed on a 60-minute loop">
        <i className="pulse" aria-hidden="true" />
        {isError ? 'Live feed unavailable' : 'Replaying real trips · Nov 2017'}
      </span>
    </header>
  );
}
