// The bar across the top of every page: where you are, a way to jump to any unit,
// the replay controls for the live board, and the light/dark switch.
import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Moon, Pause, Play, Search, Sun, Wrench } from 'lucide-react';
import { useVehicles } from '../api.js';
import { LOOP_MS, followShared, setSpeed, togglePause, useReplay, useReplayPosition } from '../clock.js';
import { toggleTheme, useTheme } from '../theme.js';
import { usePageName } from '../title.js';

const mmss = (ms) => `${String(Math.floor(ms / 60000)).padStart(2, '0')}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`;
const SPEEDS = [1, 4, 16];

// "359" -> Unit 359; "359 2183" or "359/2183" -> that trip
function FindUnit() {
  const navigate = useNavigate();
  const { data } = useVehicles();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const ref = useRef(null);
  const options = useMemo(() => {
    const t = q.trim().toLowerCase().replace(/^unit\s*/, '');
    if (!t || !data) return [];
    const [veh, trip] = t.split(/[\s/·,]+/);
    const units = data.vehicles.filter((v) => String(v.veh_id).startsWith(veh) || v.name.toLowerCase().includes(veh)).slice(0, 6);
    return units.map((v) => (trip && /^\d+$/.test(trip)
      ? { label: `${v.name} · trip ${trip}`, to: `/trips/${v.veh_id}/${trip}` }
      : { label: `${v.name} · ${v.powertrain}`, to: `/vehicles/${v.veh_id}` }));
  }, [q, data]);
  const go = (o) => { if (!o) return; navigate(o.to); setQ(''); setOpen(false); ref.current?.blur(); };
  return (
    <div className="find" role="search">
      <Search size={15} aria-hidden="true" />
      <label className="sr-only" htmlFor="find">Find a unit or trip</label>
      <input
        id="find" ref={ref} className="find-input" placeholder="Find a unit or trip…" autoComplete="off" spellCheck={false}
        role="combobox" aria-expanded={open && options.length > 0} aria-controls="find-list" aria-autocomplete="list"
        aria-activedescendant={open && options[active] ? `find-${active}` : undefined}
        value={q}
        onChange={(e) => { setQ(e.target.value); setOpen(true); setActive(0); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, options.length - 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
          if (e.key === 'Enter') { e.preventDefault(); go(options[active]); }
          if (e.key === 'Escape') { setQ(''); setOpen(false); }
        }}
      />
      {open && q.trim() && (
        <ul className="find-list" id="find-list" role="listbox">
          {options.length === 0 && <li className="find-empty">No unit matches “{q.trim()}”</li>}
          {options.map((o, i) => (
            <li key={o.to} id={`find-${i}`} role="option" aria-selected={i === active}
              onMouseDown={(e) => { e.preventDefault(); go(o); }} onMouseEnter={() => setActive(i)}>{o.label}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ReplayControls() {
  const r = useReplay();
  const pos = useReplayPosition();
  return (
    <div className="replay" role="group" aria-label="Replay controls">
      <button type="button" className="icon-btn" onClick={togglePause} aria-label={r.paused ? 'Play the replay' : 'Pause the replay'} title={r.paused ? 'Play' : 'Pause'}>
        {r.paused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}
      </button>
      <div className="seg speed" role="radiogroup" aria-label="Replay speed">
        {SPEEDS.map((s) => (
          <button key={s} type="button" role="radio" aria-checked={!r.paused && r.speed === s} onClick={() => setSpeed(s)}>{s}×</button>
        ))}
      </div>
      <div className="when">
        <span className="when-time num" aria-live="off">{mmss(pos)}<span className="when-of"> / 60:00</span></span>
        <span className="when-note">
          {r.own ? <button type="button" className="linklike" onClick={followShared}>Back to shared clock</button> : 'Real trips, Nov–Dec 2017'}
        </span>
      </div>
      <div className="when-bar" aria-hidden="true"><i style={{ width: `${(pos / LOOP_MS) * 100}%` }} /></div>
    </div>
  );
}

export default function TopBar() {
  const { name, detail } = usePageName();
  const theme = useTheme();
  return (
    <header className="topbar">
      <div className="crumbs">
        <span className="wordmark">FleetPulse</span>
        {name && <><span className="crumb-sep" aria-hidden="true">/</span><span className="crumb">{name}</span></>}
        {detail && <span className="crumb-detail">{detail}</span>}
      </div>
      <FindUnit />
      <ReplayControls />
      <Link className="icon-btn built-mobile" to="/how-its-built" aria-label="How it's built"><Wrench size={15} aria-hidden="true" /></Link>
      <button type="button" className="icon-btn" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} title={theme === 'dark' ? 'Light theme' : 'Dark theme'}>
        {theme === 'dark' ? <Sun size={15} aria-hidden="true" /> : <Moon size={15} aria-hidden="true" />}
      </button>
    </header>
  );
}
