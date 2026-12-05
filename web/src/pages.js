// Each page's code is its own chunk. The same loader is used by React.lazy and by the prefetcher,
// so a chunk fetched early (on hover, or while the browser is idle) is the one the page renders from.
import { alertsQuery, overviewQuery, tripsQuery, vehiclesQuery } from './api.js';
import { overrideQuery, readRuleOverrides } from './rules.js';

export const loaders = {
  live: () => import('./pages/LivePage.jsx'),
  overview: () => import('./pages/OverviewPage.jsx'),
  alerts: () => import('./pages/AlertsPage.jsx'),
  trips: () => import('./pages/TripsPage.jsx'),
  trip: () => import('./pages/TripPage.jsx'),
  vehicles: () => import('./pages/VehiclesPage.jsx'),
  vehicle: () => import('./pages/VehiclePage.jsx'),
  ask: () => import('./pages/AskPage.jsx'),
  built: () => import('./pages/BuiltPage.jsx'),
};

// What each menu item needs: its code and its first data request, fetched side by side
const ROUTES = {
  '/': ['live'],
  '/overview': ['overview', () => overviewQuery],
  '/alerts': ['alerts', (q) => alertsQuery('open', q)],
  '/trips': ['trips', (q) => tripsQuery(q)],
  '/vehicles': ['vehicles', () => vehiclesQuery],
  '/ask': ['ask'],
  '/how-its-built': ['built', () => overviewQuery],
};

export function prefetchRoute(queryClient, path) {
  const r = ROUTES[path];
  if (!r) return;
  loaders[r[0]]();
  if (r[1]) queryClient.prefetchQuery(r[1](overrideQuery(readRuleOverrides())));
}

// Once the first page has settled, fetch every other page's code while the browser is idle
export function preloadAllWhenIdle() {
  const run = () => Object.values(loaders).forEach((load) => load());
  if ('requestIdleCallback' in window) requestIdleCallback(run, { timeout: 4000 });
  else setTimeout(run, 2500);
}
