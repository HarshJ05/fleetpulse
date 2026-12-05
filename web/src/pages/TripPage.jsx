import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Pause, Play, RotateCcw } from 'lucide-react';
import { CartesianGrid, Line, LineChart, ReferenceArea, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAlerts, useRules, useTrip } from '../api.js';
import ErrorBox, { isMissing, NotFoundPage } from '../components/ErrorBox.jsx';
import { AckControl, Toast, useToast } from './AlertsPage.jsx';
import { TripMap } from '../components/FleetMap.jsx';
import { alertValue, fmt, fmtDateTime, fmtDuration, fmtTime, ruleText, TZ_LABEL } from '../format.js';
import RuleBadge from '../components/RuleBadge.jsx';
import { useTitle } from '../title.js';

const SPEEDS = [10, 30, 60];
const axis = { fontSize: 11, fill: '#4a5b6b', fontFamily: 'Fira Code, monospace' };
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// Plays the trip back: moves a cursor through the points, `speed` times faster than real time
function usePlayback(points) {
  const [cursor, setCursor] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(30);
  const state = useRef({ t: 0, last: 0 });

  useEffect(() => {
    if (!playing || !points.length) return undefined;
    let raf;
    state.current.last = performance.now();
    state.current.t = points[cursor].t;
    const tick = (now) => {
      const dt = (now - state.current.last) / 1000;
      state.current.last = now;
      state.current.t += dt * speed;
      let i = cursor;
      while (i < points.length - 1 && points[i + 1].t <= state.current.t) i += 1;
      if (i >= points.length - 1) { setCursor(points.length - 1); setPlaying(false); return; }
      setCursor((c) => (c === i ? c : i));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, points]); // eslint-disable-line react-hooks/exhaustive-deps

  return { cursor, setCursor, playing, setPlaying, speed, setSpeed };
}

export default function TripPage() {
  const { vehId, trip } = useParams();
  useTitle(`Unit ${vehId} · trip ${trip}`);
  const { data, isLoading, isError, error, refetch } = useTrip(vehId, trip);
  const rules = useRules();
  const allAlerts = useAlerts('all');
  const [search] = useSearchParams();
  const { toast, notify, close } = useToast();
  const location = useLocation();
  const back = location.state?.from ? { to: location.state.from, label: location.state.label } : { to: '/trips', label: 'All trips' };
  const tripAlerts = (allAlerts.data?.alerts || []).filter((a) => a.veh_id === Number(vehId) && a.trip === Number(trip));
  const speedLimit = rules.data?.rules.find((r) => r.key === 'speeding')?.threshold;

  const points = useMemo(() => {
    if (!data) return [];
    const t0 = new Date(data.points[0].ts).getTime();
    return data.points.map((p) => ({ ...p, t: (new Date(p.ts).getTime() - t0) / 1000 }));
  }, [data]);
  const brakes = useMemo(() => points.filter((p) => p.harsh_brake === 1), [points]);
  // Stretches where the engine ran while standing still (30 s or longer), and the fastest moment
  const idleSpans = useMemo(() => {
    const spans = [];
    let start = null;
    points.forEach((p, i) => {
      const idle = p.speed_kmh < 1 && p.rpm > 0;
      if (idle && start === null) start = i;
      if ((!idle || i === points.length - 1) && start !== null) {
        const end = idle ? i : i - 1;
        if (points[end].t - points[start].t >= 30) spans.push({ from: start, to: end, s: points[end].t - points[start].t });
        start = null;
      }
    });
    return spans;
  }, [points]);
  const topPoint = useMemo(() => points.reduce((best, p) => (best && best.speed_kmh >= p.speed_kmh ? best : p), null), [points]);
  const { cursor, setCursor, playing, setPlaying, speed, setSpeed } = usePlayback(points);

  if (isError && isMissing(error)) return <NotFoundPage title="Trip not found" text={`Unit ${vehId} has no trip “${trip}”.`} link={<Link to={`/vehicles/${vehId}`}>See this vehicle's trips</Link>} />;
  if (isError) return <div className="page"><Link to="/trips" className="btn ghost"><ArrowLeft size={15} /> Trips</Link><ErrorBox what="this trip" error={error} onRetry={refetch} notFound={{ text: `Unit ${vehId} has no trip ${trip}.`, link: <Link to={`/vehicles/${vehId}`}>See this vehicle's trips</Link> }} /></div>;
  if (isLoading) return <div className="page"><div className="skeleton" style={{ height: 30, width: 300 }} /><div className="skeleton" style={{ height: 480 }} /></div>;

  const s = data.summary;
  const jump = (i) => { setPlaying(false); setCursor(i); };
  const current = points[cursor];
  const duration = points.at(-1)?.t || 0;
  // Show the speeding line only when the trip came close to it; otherwise it would squash the chart
  const top = Math.max(...points.map((p) => p.speed_kmh), 1);
  const limitShown = speedLimit && speedLimit <= top * 1.25;
  const yMax = Math.ceil((Math.max(top * 1.1, limitShown ? speedLimit + 5 : 0)) / 10) * 10;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <Link to={back.to} className="small" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><ArrowLeft size={14} /> {back.label}</Link>
          <h1 style={{ marginTop: 4 }}>{data.vehicle?.name || `Unit ${vehId}`} · trip <span className="num">{trip}</span></h1>
          <p>{fmtDateTime(s.started_at)} {TZ_LABEL} · {[data.vehicle?.powertrain, data.vehicle?.vehicle_class?.toLowerCase()].filter(Boolean).join(' ')} · {fmt(data.total_points)} readings</p>
        </div>
        <Link to={`/vehicles/${vehId}`} className="btn">Vehicle history</Link>
      </div>

      {tripAlerts.length > 0 && (
        <section className="panel trip-alerts" aria-label="Alerts on this trip">
          {tripAlerts.map((a) => (
            <div key={a.id} className={`trip-alert${search.get('alert') === a.rule_key ? ' focus' : ''}`}>
              <RuleBadge rule={a.rule_key} label={a.rule_label} />
              <span><b className="num">{alertValue(a)}</b> <span className="muted small">rule: {ruleText(a.rule_key, a.threshold)}</span></span>
              <AckControl alert={a} onDone={notify} />
            </div>
          ))}
        </section>
      )}

      <section className="panel ledger trip-ledger" aria-label="Trip totals">
        <p>
          <span className="num">{fmt(s.km, 1)}&nbsp;km</span> in <span className="num">{fmtDuration(s.minutes * 60)}</span> of driving,
          top speed <span className="num">{fmt(s.max_speed)}&nbsp;km/h</span>, idling for <span className="num">{fmt(s.idle_s / 60, 1)}&nbsp;min</span>,{' '}
          <span className="num">{fmt(s.harsh_brakes)}</span> harsh {s.harsh_brakes === 1 ? 'brake' : 'brakes'},{' '}
          {data.vehicle?.powertrain === 'EV' ? 'no fuel (electric).'
            : s.fuel_l > 0 ? <><span className="num">{fmt(s.fuel_l, 2)}&nbsp;L</span> of fuel (est.).</>
              : 'fuel not recorded for this trip.'}
        </p>
      </section>

      <div className="trip-grid">
        <section className="panel trip-map">
          <TripMap points={points} cursor={cursor} />
        </section>
        <section className="panel">
          <div className="panel-head">
            <h2>Replay</h2>
            <div className="tabs" role="group" aria-label="Playback speed">
              {SPEEDS.map((x) => <button key={x} type="button" aria-pressed={speed === x} onClick={() => setSpeed(x)}>{x}×</button>)}
            </div>
          </div>
          <div className="panel-body" style={{ display: 'grid', gap: 12 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <button type="button" className="btn primary" onClick={() => { if (cursor >= points.length - 1) setCursor(0); setPlaying((p) => !p); }} aria-label={playing ? 'Pause' : 'Play'} style={{ width: 84 }}>
                {playing ? <><Pause size={15} /> Pause</> : <><Play size={15} /> Play</>}
              </button>
              <button type="button" className="btn ghost" onClick={() => { setPlaying(false); setCursor(0); }} aria-label="Back to start"><RotateCcw size={15} /></button>
              <label className="sr-only" htmlFor="scrub">Position in trip</label>
              <input id="scrub" type="range" min={0} max={points.length - 1} value={cursor} onChange={(e) => { setPlaying(false); setCursor(Number(e.target.value)); }} style={{ flex: 1, accentColor: 'var(--action)' }} />
              <span className="num small">{mmss(current.t)} / {mmss(duration)}</span>
            </div>
            <dl className="telemetry flat">
              <div><dt>Time</dt><dd className="small">{fmtTime(current.ts)}</dd></div>
              <div><dt>Speed</dt><dd>{fmt(current.speed_kmh)} <span className="small muted">km/h</span></dd></div>
              <div><dt>Engine</dt><dd>{fmt(current.rpm)} <span className="small muted">rpm</span></dd></div>
              <div><dt>Acceleration</dt><dd style={{ color: current.accel <= -15 ? 'var(--stop)' : undefined }}>{fmt(current.accel, 1)} <span className="small muted">km/h/s</span></dd></div>
            </dl>
            <div style={{ display: 'grid', gap: 6 }}>
              <h3>Jump to</h3>
              <ul className="jump-list">
                {topPoint && (
                  <li>
                    <button type="button" onClick={() => jump(points.indexOf(topPoint))}>
                      <span><i className="mk top" aria-hidden="true" />Top speed at <span className="num">{mmss(topPoint.t)}</span>{speedLimit && topPoint.speed_kmh > speedLimit && <span className="over">over the limit</span>}</span>
                      <span className="num">{fmt(topPoint.speed_kmh)}&nbsp;km/h</span>
                    </button>
                  </li>
                )}
                {idleSpans.map((sp) => (
                  <li key={`idle-${sp.from}`}>
                    <button type="button" onClick={() => jump(sp.from)}>
                      <span><i className="mk idle" aria-hidden="true" />Idling from <span className="num">{mmss(points[sp.from].t)}</span></span>
                      <span className="num">{fmt(sp.s / 60, 1)}&nbsp;min</span>
                    </button>
                  </li>
                ))}
                {brakes.map((b) => (
                  <li key={b.ts}>
                    <button type="button" onClick={() => jump(points.indexOf(b))}>
                      <span><i className="mk brake" aria-hidden="true" />Harsh brake at <span className="num">{mmss(b.t)}</span> from {fmt(b.speed_kmh - b.accel)}&nbsp;km/h</span>
                      <span className="num">{fmt(b.accel, 1)} km/h/s</span>
                    </button>
                  </li>
                ))}
              </ul>
              {brakes.length === 0 && <p className="small muted">No harsh brakes: every stop stayed under 15 km/h per second.</p>}
            </div>
          </div>
        </section>
      </div>

      <section className="panel">
        <div className="panel-head">
          <h2>Speed over the trip</h2>
          <span className="small muted chart-key">
            <span><i className="mk idle" aria-hidden="true" />idling</span>
            <span><i className="mk top" aria-hidden="true" />top speed</span>
            <span><i className="mk brake" aria-hidden="true" />harsh brake</span>
            <span>{limitShown ? `dashed line = speeding rule (${fmt(speedLimit)} km/h)` : `speeding rule ${fmt(speedLimit)} km/h, not reached`}</span>
          </span>
        </div>
        <div className="panel-body">
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={points} margin={{ top: 8, right: 24, left: -8, bottom: 0 }}
              onClick={(e) => { if (e?.activeTooltipIndex != null) { setPlaying(false); setCursor(Number(e.activeTooltipIndex)); } }}>
              <CartesianGrid stroke="#e6ebef" vertical={false} />
              {idleSpans.map((sp) => <ReferenceArea key={sp.from} x1={points[sp.from].t} x2={points[sp.to].t} fill="#f2a900" fillOpacity={0.18} stroke="none" ifOverflow="hidden" />)}
              <XAxis dataKey="t" type="number" domain={[0, duration]} allowDataOverflow tickFormatter={mmss} tick={axis} tickLine={false} axisLine={{ stroke: '#bfc9d2' }} />
              <YAxis tick={axis} axisLine={false} tickLine={false} unit=" km/h" width={72} domain={[0, yMax]} />
              <Tooltip labelFormatter={(t) => `+${mmss(t)}`} formatter={(v) => [`${v} km/h`, 'Speed']} contentStyle={{ border: '1px solid #d9e0e6', borderRadius: 6, fontSize: 12 }} />
              {limitShown && <ReferenceLine y={speedLimit} stroke="#c62828" strokeDasharray="4 3" />}
              <Line dataKey="speed_kmh" stroke="#24557f" strokeWidth={1.8} dot={false} isAnimationActive={false} />
              {topPoint && <ReferenceDot x={topPoint.t} y={topPoint.speed_kmh} r={5} fill="#14202b" stroke="#fff" strokeWidth={2} shape={(p) => <path d={`M${p.cx},${p.cy - 6} L${p.cx + 6},${p.cy + 4} L${p.cx - 6},${p.cy + 4} Z`} fill="#14202b" stroke="#fff" strokeWidth={1.5} />} />}
              {brakes.map((b) => <ReferenceDot key={b.ts} x={b.t} y={b.speed_kmh} r={5} fill="#fff" stroke="#c62828" strokeWidth={2} />)}
              <ReferenceLine x={current.t} stroke="#14202b" strokeWidth={1.5} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>
      <Toast toast={toast} onClose={close} />
    </div>
  );
}
