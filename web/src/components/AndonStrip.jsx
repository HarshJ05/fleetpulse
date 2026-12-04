// The andon strip: one light per live vehicle, like a factory line board.
// Green = driving, amber = idling, grey = parked, red = its current trip broke an alert rule.
import { useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAlerts, useLive } from '../api.js';
import { STATUS_LABEL } from '../format.js';

export function useLiveFleet() {
  const live = useLive();
  const alerts = useAlerts('open');
  // Which open alerts belong to the trip each vehicle is replaying right now
  const alertsByTrip = useMemo(() => {
    const m = new Map();
    for (const a of alerts.data?.alerts || []) {
      const k = `${a.veh_id}:${a.trip}`;
      m.set(k, [...(m.get(k) || []), a]);
    }
    return m;
  }, [alerts.data]);
  const vehicles = useMemo(
    () => (live.data?.vehicles || [])
      .map((v) => {
        const tripAlerts = alertsByTrip.get(`${v.veh_id}:${v.trip}`) || [];
        return { ...v, alert: tripAlerts.length > 0, alerts: tripAlerts };
      })
      .sort((a, b) => a.veh_id - b.veh_id),
    [live.data, alertsByTrip],
  );
  return { ...live, vehicles };
}

const mmss = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`;

export default function AndonStrip() {
  const { vehicles, isLoading, isError, data } = useLiveFleet();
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
        <div className="tally"><b>{tally.alert}</b><span><i className="dot stop" />Alert</span></div>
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
      <span className="replay-tag" title="Real trips recorded in Ann Arbor, Michigan between 1 Nov and 26 Dec 2017, replayed on a 60-minute loop">
        {isError ? 'Live feed unavailable' : (
          <>Replay of Nov–Dec 2017 trips <span className="num">{data ? mmss(data.loop_ms) : '0:00'}</span><span className="muted">/60:00</span></>
        )}
      </span>
    </header>
  );
}
