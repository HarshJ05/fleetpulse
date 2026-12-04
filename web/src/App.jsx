import { lazy, Suspense } from 'react';
import { NavLink, Route, Routes } from 'react-router-dom';
import { BarChart3, BellRing, Route as RouteIcon, Car, Wrench } from 'lucide-react';
import AndonStrip from './components/AndonStrip.jsx';
import { useAlerts } from './api.js';

// Each page is its own chunk, so the first load only downloads what it shows
const LivePage = lazy(() => import('./pages/LivePage.jsx'));
const OverviewPage = lazy(() => import('./pages/OverviewPage.jsx'));
const AlertsPage = lazy(() => import('./pages/AlertsPage.jsx'));
const TripsPage = lazy(() => import('./pages/TripsPage.jsx'));
const TripPage = lazy(() => import('./pages/TripPage.jsx'));
const VehiclesPage = lazy(() => import('./pages/VehiclesPage.jsx'));
const VehiclePage = lazy(() => import('./pages/VehiclePage.jsx'));
const AskPage = lazy(() => import('./pages/AskPage.jsx'));
const BuiltPage = lazy(() => import('./pages/BuiltPage.jsx'));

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

function Rail() {
  const { data } = useAlerts('open');
  return (
    <aside className="rail">
      <NavLink to="/" className="brand" aria-label="FleetPulse home">
        <span className="brand-lights" aria-hidden="true">
          <span style={{ background: 'var(--run)' }} />
          <span style={{ background: 'var(--call)' }} />
          <span style={{ background: 'var(--stop)' }} />
        </span>
        <span className="brand-name">FleetPulse</span>
      </NavLink>
      <nav className="nav" aria-label="Main">
        {NAV.map(({ to, label, short, icon: Icon, end, count }) => (
          <NavLink key={to} to={to} end={end} className={({ isActive }) => (isActive ? 'active' : undefined)}>
            <Icon size={17} strokeWidth={1.8} aria-hidden="true" />
            <span className="label">{label}</span>
            <span className="short" aria-hidden="true">{short}</span>
            {count && data?.total > 0 && <span className="count" title="Open alerts in the 8 weeks of data" aria-label={`${data.total} open alerts`}>{data.total}</span>}
          </NavLink>
        ))}
      </nav>
      <div className="rail-foot">
        <NavLink to="/how-its-built" className="built-link"><Wrench size={14} aria-hidden="true" /> How it's built</NavLink>
        <span>Real data: Vehicle Energy Dataset, 349 cars, Ann Arbor MI, Nov–Dec 2017</span>
        <a href="https://github.com/HarshJ05/fleetpulse" target="_blank" rel="noreferrer">Source on GitHub</a>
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
  return (
    <div className="shell">
      <a href="#main" className="skip">Skip to content</a>
      <Rail />
      <AndonStrip />
      <main className="main" id="main">
        <Suspense fallback={<PageFallback />}>
          <Routes>
            <Route path="/" element={<LivePage />} />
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
