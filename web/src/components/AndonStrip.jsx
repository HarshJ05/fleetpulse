// The andon strip: one light per live vehicle, grouped like a factory line board.
// Hatched red = its current trip broke an alert rule, notched amber = idling, green = driving,
// outlined grey = parked. It is one keyboard stop: arrow keys move between lights, Enter opens one.
import { useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useLive } from '../api.js';
import { STATUS_LABEL } from '../format.js';
import { useMedia } from '../media.js';

// Each vehicle carries the rules its current trip has broken *so far* in the replay.
// rule_state: 'now' = breaking one this moment, 'earlier' = broke one earlier on this trip.
export function useLiveFleet() {
  const live = useLive();
  const vehicles = useMemo(
    () => (live.data?.vehicles || []).map((v) => ({ ...v, rules: v.rules || [] })).sort((a, b) => a.veh_id - b.veh_id),
    [live.data],
  );
  return { ...live, vehicles };
}

// The five groups of the board, in order: the calls for help come first
export const GROUPS = ['now', 'earlier', 'idling', 'driving', 'parked'];
export const groupOf = (v) => v.rule_state || v.status;

const mmss = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`;
const GROUP = (v) => GROUPS.indexOf(groupOf(v));
const ruleNames = (v, now) => v.rules.filter((r) => r.now === now).map((r) => r.rule_label.toLowerCase()).join(', ');
const describe = (v) => {
  const state = `${STATUS_LABEL[v.status]} · ${v.speed_kmh} km/h`;
  if (v.rule_state === 'now') return `${v.name} · ${ruleNames(v, true)} now · ${state}`;
  if (v.rule_state === 'earlier') return `${v.name} · ${ruleNames(v, false)} earlier this trip · ${state}`;
  return `${v.name} · ${state}`;
};

export default function AndonStrip() {
  const { vehicles, isLoading, isError, data } = useLiveFleet();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const selected = Number(params.get('v'));
  const [focusId, setFocusId] = useState(null);
  const [hoverId, setHoverId] = useState(null);
  const refs = useRef(new Map());
  // On phones the lights are too small to tap: show them as a picture, and let the list below do the work
  const phone = useMedia('(max-width: 900px)');

  // Grouped by state, like a real andon board: the calls for help come first
  const ordered = useMemo(() => [...vehicles].sort((a, b) => GROUP(a) - GROUP(b) || a.veh_id - b.veh_id), [vehicles]);
  // Same groups as the lights, so the four numbers always add up to the fleet size
  const tally = Object.fromEntries(GROUPS.map((g) => [g, 0]));
  for (const v of vehicles) tally[groupOf(v)] += 1;

  const activeId = ordered.some((v) => v.veh_id === focusId) ? focusId : ordered[0]?.veh_id;
  const readout = ordered.find((v) => v.veh_id === (hoverId ?? focusId));

  const onKeyDown = (e) => {
    const i = ordered.findIndex((v) => v.veh_id === activeId);
    const go = (j) => {
      const v = ordered[Math.max(0, Math.min(ordered.length - 1, j))];
      if (!v) return;
      setFocusId(v.veh_id);
      refs.current.get(v.veh_id)?.focus();
    };
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); go(i + 1); }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); go(i - 1); }
    if (e.key === 'Home') { e.preventDefault(); go(0); }
    if (e.key === 'End') { e.preventDefault(); go(ordered.length - 1); }
  };

  return (
    <header className="strip" aria-label="Live fleet status">
      <div className="strip-tally">
        <div className="tally"><b>{tally.now}</b><span><i className="dot stop" /><span className="lg">Breaking a rule</span><span className="sm">Breaking</span></span></div>
        <div className="tally"><b>{tally.earlier}</b><span><i className="dot mark" /><span className="lg">Broke one earlier</span><span className="sm">Earlier</span></span></div>
        <div className="tally"><b>{tally.idling}</b><span><i className="dot call" />Idling</span></div>
        <div className="tally"><b>{tally.driving}</b><span><i className="dot run" />Driving</span></div>
        <div className="tally"><b>{tally.parked}</b><span><i className="dot standby" />Parked</span></div>
      </div>
      <div className="strip-board">
        {phone ? (
          <div className="strip-cells" role="img" aria-label={`${vehicles.length} vehicles: ${tally.now} breaking a rule, ${tally.earlier} broke one earlier, ${tally.idling} idling, ${tally.driving} driving, ${tally.parked} parked`}>
            {ordered.map((v, i) => (
              <span key={v.veh_id} className={`cell${i > 0 && GROUP(ordered[i - 1]) !== GROUP(v) ? ' group-start' : ''}`} data-state={v.status} data-rule={v.rule_state || undefined} />
            ))}
          </div>
        ) : (
        <div className="strip-cells" role="toolbar" aria-label="Vehicles, one light each. Use arrow keys to move." onKeyDown={onKeyDown}
          onMouseLeave={() => setHoverId(null)}>
          {isLoading && Array.from({ length: 60 }, (_, i) => <span key={i} className="cell skeleton" />)}
          {ordered.map((v, i) => (
            <button
              key={v.veh_id}
              ref={(el) => { if (el) refs.current.set(v.veh_id, el); else refs.current.delete(v.veh_id); }}
              type="button"
              className={`cell${i > 0 && GROUP(ordered[i - 1]) !== GROUP(v) ? ' group-start' : ''}`}
              data-state={v.status}
              data-rule={v.rule_state || undefined}
              tabIndex={v.veh_id === activeId ? 0 : -1}
              aria-pressed={selected === v.veh_id}
              aria-label={describe(v)}
              onFocus={() => setFocusId(v.veh_id)}
              onMouseEnter={() => setHoverId(v.veh_id)}
              onClick={() => navigate(`/?v=${v.veh_id}`)}
            />
          ))}
        </div>
        )}
        <div className="strip-readout small" aria-hidden="true">{readout ? describe(readout) : ' '}</div>
      </div>
      <span className="replay-tag" title="Real trips recorded in Ann Arbor, Michigan between 1 Nov and 26 Dec 2017, replayed on a 60-minute loop">
        {isError ? 'Live feed unavailable' : (
          <>Replay of Nov–Dec 2017 trips <span className="num">{data ? mmss(data.loop_ms) : '0:00'}</span><span className="muted">/60:00</span></>
        )}
      </span>
    </header>
  );
}
