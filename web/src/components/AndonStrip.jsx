// The andon board: one light per live vehicle, grouped like a factory line board, with each
// group's count over its own lights. Hatched red = breaking a rule now, violet = broke one earlier
// on this trip, notched amber = idling, green = driving, outlined = parked.
// It is one keyboard stop: arrow keys move between lights, Enter opens one.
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

const GROUP = (v) => GROUPS.indexOf(groupOf(v));
const ruleNames = (v, now) => v.rules.filter((r) => r.now === now).map((r) => r.rule_label.toLowerCase()).join(', ');
const describe = (v) => {
  const state = `${STATUS_LABEL[v.status]} · ${v.speed_kmh} km/h`;
  if (v.rule_state === 'now') return `${v.name} · ${ruleNames(v, true)} now · ${state}`;
  if (v.rule_state === 'earlier') return `${v.name} · ${ruleNames(v, false)} earlier this trip · ${state}`;
  return `${v.name} · ${state}`;
};

export default function AndonStrip() {
  const { vehicles, isLoading, isError } = useLiveFleet();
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

  const LABELS = { now: ['Breaking a rule', 'Breaking'], earlier: ['Broke one earlier', 'Earlier'], idling: ['Idling', 'Idling'], driving: ['Driving', 'Driving'], parked: ['Parked', 'Parked'] };
  const groups = GROUPS.map((g) => ({ g, list: ordered.filter((v) => groupOf(v) === g) }));
  const tipCell = readout && refs.current.get(readout.veh_id);
  const tipLeft = tipCell ? tipCell.offsetLeft + tipCell.offsetWidth / 2 : 0;

  return (
    <section className="strip" aria-label="Live fleet status">
      {isError && <p className="strip-error small">Live feed unavailable. Retrying…</p>}
      <div
        className="board" role={phone ? 'img' : 'toolbar'}
        aria-label={phone
          ? `${vehicles.length} vehicles: ${tally.now} breaking a rule, ${tally.earlier} broke one earlier, ${tally.idling} idling, ${tally.driving} driving, ${tally.parked} parked`
          : 'Vehicles, one light each, grouped by state. Use arrow keys to move, Enter to open.'}
        onKeyDown={phone ? undefined : onKeyDown}
        onMouseLeave={() => setHoverId(null)}
      >
        {groups.map(({ g, list }) => (
          <div key={g} className={`group${list.length === 0 ? ' empty' : ''}`} data-group={g}>
            <div className="group-head" aria-hidden={phone ? undefined : 'true'}>
              <b className="num">{isLoading ? '–' : tally[g]}</b>
              <span className="lg">{LABELS[g][0]}</span><span className="sm">{LABELS[g][1]}</span>
            </div>
            <div className="lights">
              {isLoading && g === 'driving' && Array.from({ length: 40 }, (_, i) => <span key={i} className="cell skeleton" />)}
              {list.map((v) => (phone ? (
                <span key={v.veh_id} className="cell" data-state={v.status} data-rule={v.rule_state || undefined} />
              ) : (
                <button
                  key={v.veh_id}
                  ref={(el) => { if (el) refs.current.set(v.veh_id, el); else refs.current.delete(v.veh_id); }}
                  type="button"
                  className="cell"
                  data-state={v.status}
                  data-rule={v.rule_state || undefined}
                  tabIndex={v.veh_id === activeId ? 0 : -1}
                  aria-pressed={selected === v.veh_id}
                  aria-label={describe(v)}
                  onFocus={() => setFocusId(v.veh_id)}
                  onBlur={() => setFocusId(null)}
                  onMouseEnter={() => setHoverId(v.veh_id)}
                  onClick={() => navigate(`/?v=${v.veh_id}`)}
                />
              )))}
            </div>
          </div>
        ))}
        {!phone && readout && (
          <div className="cell-tip" style={{ left: tipLeft }} aria-hidden="true">{describe(readout)}</div>
        )}
      </div>
    </section>
  );
}
