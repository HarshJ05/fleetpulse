import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { BarChart3, BellRing, Route as RouteIcon, Car, PanelLeftClose, PanelLeftOpen, Wrench } from 'lucide-react';
import TopBar from './components/TopBar.jsx';
import AndonStrip from './components/AndonStrip.jsx';
import { useQueryClient } from '@tanstack/react-query';
import { useAlerts } from './api.js';
import { loaders, prefetchRoute, preloadAllWhenIdle } from './pages.js';

// Each page is its own chunk, so the first load only downloads what it shows
const LivePage = lazy(loaders.live);
const OverviewPage = lazy(loaders.overview);
const AlertsPage = lazy(loaders.alerts);
const TripsPage = lazy(loaders.trips);
const TripPage = lazy(loaders.trip);
const VehiclesPage = lazy(loaders.vehicles);
const VehiclePage = lazy(loaders.vehicle);
const AskPage = lazy(loaders.ask);
const BuiltPage = lazy(loaders.built);

// Custom glyphs for the two screens that are FleetPulse's own: the andon lights and the query prompt
function AndonIcon({ size = 17 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <rect x="2" y="3" width="3.5" height="12" rx="0.8" /><rect x="7.25" y="3" width="3.5" height="12" rx="0.8" fill="currentColor" /><rect x="12.5" y="3" width="3.5" height="12" rx="0.8" />
    </svg>
  );
}
function QueryIcon({ size = 17 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
      <path d="M3 5.5l3 3-3 3" /><path d="M8.5 12.5h6.5" />
    </svg>
  );
}

const NAV = [
  { to: '/', label: 'Live', short: 'Live', icon: AndonIcon, end: true },
  { to: '/overview', label: 'Overview', short: 'Overview', icon: BarChart3 },
  { to: '/alerts', label: 'Alerts', short: 'Alerts', icon: BellRing, count: true },
  { to: '/trips', label: 'Trips', short: 'Trips', icon: RouteIcon },
  { to: '/vehicles', label: 'Vehicles', short: 'Vehicles', icon: Car },
  { to: '/ask', label: 'Ask your fleet', short: 'Ask', icon: QueryIcon },
];

// The menu can be slimmed to an icon strip; hovering (or tabbing into) it shows the full menu over the page.
// The choice is remembered in this browser.
const RAIL_KEY = 'fleetpulse.rail';
// Auto-hidden by default (the map gets the room); "Keep menu open" is remembered
function readCollapsed() {
  try { return localStorage.getItem(RAIL_KEY) !== 'open'; } catch { return true; }
}

// Auto-hide: the slim strip opens when the pointer rests on it (or keyboard focus enters it)
// and closes a moment after the pointer leaves. Right after you choose auto-hide it stays shut
// until the pointer has left once, so the click itself doesn't pop it back open.
function useAutoOpen(collapsed) {
  const [open, setOpen] = useState(false);
  const [hold, setHold] = useState(false);
  const timer = useRef(null);
  const later = (fn, ms) => { clearTimeout(timer.current); timer.current = setTimeout(fn, ms); };
  useEffect(() => () => clearTimeout(timer.current), []);
  if (!collapsed && (open || hold)) { setOpen(false); setHold(false); }
  return {
    open: collapsed && open,
    hold: () => { clearTimeout(timer.current); setOpen(false); setHold(true); },
    handlers: collapsed ? {
      onMouseEnter: () => { if (!hold) later(() => setOpen(true), 120); },
      onMouseLeave: () => { setHold(false); later(() => setOpen(false), 220); },
      onFocus: (e) => { if (e.target.matches(':focus-visible')) { clearTimeout(timer.current); setOpen(true); } },
      onBlur: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) later(() => setOpen(false), 0); },
    } : {},
  };
}

function Rail({ collapsed, onToggle }) {
  const { data } = useAlerts('open');
  const qc = useQueryClient();
  // start loading a page's code and data as soon as the pointer or focus reaches its menu item
  const warm = (to) => () => prefetchRoute(qc, to);
  const auto = useAutoOpen(collapsed);
  const toggle = () => { if (!collapsed) auto.hold(); onToggle(); };
  return (
    <aside className="rail" aria-label="Menu" data-open={auto.open} {...auto.handlers}>
      <NavLink to="/" className="brand" aria-label="FleetPulse home">
        <span className="brand-lights" aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
        <span className="brand-name">FleetPulse</span>
      </NavLink>
      <nav className="nav" aria-label="Main">
        {NAV.map(({ to, label, short, icon: Icon, end, count }) => (
          <NavLink key={to} to={to} end={end} className={({ isActive }) => (isActive ? 'active' : undefined)}
            onPointerEnter={warm(to)} onFocus={warm(to)} onTouchStart={warm(to)}>
            <Icon size={17} strokeWidth={1.6} aria-hidden="true" />
            <span className="label">{label}</span>
            <span className="short" aria-hidden="true">{short}</span>
            {count && data?.total > 0 && <span className="count" title="Open alerts in the 8 weeks of data" aria-label={`${data.total} open alerts`}>{data.total}</span>}
          </NavLink>
        ))}
      </nav>
      <div className="rail-foot">
        <button type="button" className="rail-toggle" onClick={toggle} aria-pressed={collapsed}
          title={collapsed ? 'Keep the menu open all the time' : 'Hide the menu to icons; it opens when you point at it'}>
          {collapsed ? <PanelLeftOpen size={16} aria-hidden="true" /> : <PanelLeftClose size={16} aria-hidden="true" />}
          <span className="label">{collapsed ? 'Keep menu open' : 'Auto-hide menu'}</span>
        </button>
        <NavLink to="/how-its-built" className="built-link"><Wrench size={14} aria-hidden="true" /> <span className="label">How it's built</span></NavLink>
        <span className="rail-note">Real data: Vehicle Energy Dataset, 349 cars, Ann Arbor MI, Nov–Dec 2017</span>
        <a className="rail-note" href="https://github.com/HarshJ05/fleetpulse" target="_blank" rel="noreferrer">Source on GitHub</a>
      </div>
    </aside>
  );
}

function PageFallback() {
  return (
    <div className="page" aria-busy="true">
      <div className="skeleton" style={{ height: 28, width: 220 }} />
      <div className="skeleton" style={{ height: 320 }} />
    </div>
  );
}

export default function App() {
  const [collapsed, setCollapsed] = useState(readCollapsed);
  useEffect(() => { preloadAllWhenIdle(); }, []);
  // Live is mounted on first visit and then kept (hidden elsewhere), so the map isn't rebuilt each time
  const { pathname } = useLocation();
  const onLive = pathname === '/';
  const [liveKept, setLiveKept] = useState(onLive);
  if (onLive && !liveKept) setLiveKept(true);
  const toggle = () => setCollapsed((c) => {
    try { localStorage.setItem(RAIL_KEY, c ? 'open' : 'collapsed'); } catch { /* storage blocked: keep it for this visit */ }
    return !c;
  });
  return (
    <div className={`shell${collapsed ? ' rail-collapsed' : ''}`}>
      <a href="#main" className="skip">Skip to content</a>
      <Rail collapsed={collapsed} onToggle={toggle} />
      <TopBar />
      <AndonStrip />
      <main className="main" id="main">
        {liveKept && (
          <div className="live-keep" hidden={!onLive}>
            <Suspense fallback={<PageFallback />}><LivePage active={onLive} /></Suspense>
          </div>
        )}
        <Suspense fallback={<PageFallback />}>
          <Routes>
            <Route path="/" element={null} />
            <Route path="/overview" element={<OverviewPage />} />
            <Route path="/alerts" element={<AlertsPage />} />
            <Route path="/trips" element={<TripsPage />} />
            <Route path="/trips/:vehId/:trip" element={<TripPage />} />
            <Route path="/vehicles" element={<VehiclesPage />} />
            <Route path="/vehicles/:id" element={<VehiclePage />} />
            <Route path="/ask" element={<AskPage />} />
            <Route path="/how-its-built" element={<BuiltPage />} />
            <Route path="*" element={<div className="page"><h1>Page not found</h1><p className="muted">Try the Live map from the menu.</p></div>} />
          </Routes>
        </Suspense>
      </main>
    </div>
  );
}
