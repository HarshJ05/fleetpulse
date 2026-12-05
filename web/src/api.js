// Small fetch helpers + React Query hooks shared by every page
import { useQuery } from '@tanstack/react-query';
import { overrideQuery, useRuleOverrides } from './rules.js';
import { replayPosition, useReplay } from './clock.js';

export async function api(path, options = {}) {
  const res = await fetch(`/api${path}`, {
    ...options,
    headers: { 'content-type': 'application/json', ...(options.headers || {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) { const err = new Error(body.error || `Request failed (${res.status})`); err.status = res.status; throw err; }
  return body;
}

// Live positions refresh every 2 seconds (the server works out the replay position from the clock)
// Hooks whose answer depends on the alert rules pass the visitor's own thresholds along
const withRules = (path, q) => (q ? `${path}${path.includes('?') ? '&' : '?'}${q}` : path);
export const useLive = () => {
  // The server decides "breaking a rule now" vs "broke one earlier", using this visitor's thresholds
  const q = overrideQuery(useRuleOverrides());
  const replay = useReplay();
  return useQuery({
    queryKey: ['live', q, replay.own, replay.paused, replay.speed],
    queryFn: () => {
      const at = replay.own ? `${q ? '&' : '?'}at=${replayPosition()}` : '';
      return api(`${withRules('/live', q)}${at}`);
    },
    refetchInterval: replay.paused ? false : 2000, staleTime: 0,
    refetchIntervalInBackground: false, placeholderData: (prev) => prev,
  });
};
// Hooks whose answer depends on the alert rules pass the visitor's own thresholds along

export const useAlerts = (status = 'open') => {
  const q = overrideQuery(useRuleOverrides());
  return useQuery(alertsQuery(status, q));
};
// The 2017 history never changes, so it is fetched once per visit (and kept at the CDN edge)
export const overviewQuery = { queryKey: ['overview'], queryFn: () => api('/overview'), staleTime: Infinity };
export const vehiclesQuery = { queryKey: ['vehicles'], queryFn: () => api('/vehicles'), staleTime: Infinity };
export const tripsQuery = (q) => ({ queryKey: ['trips', q], queryFn: () => api(withRules('/trips', q)), staleTime: Infinity });
export const alertsQuery = (status, q) => ({ queryKey: ['alerts', status, q], queryFn: () => api(withRules(`/alerts?status=${status}`, q)), staleTime: 30_000 });
export const useOverview = () => useQuery(overviewQuery);
export const useVehicles = () => useQuery(vehiclesQuery);
export const useVehicle = (id) => {
  const q = overrideQuery(useRuleOverrides());
  return useQuery({ queryKey: ['vehicle', id, q], queryFn: () => api(withRules(`/vehicles/${id}`, q)), enabled: id != null, staleTime: Infinity });
};
export const useTrips = () => {
  const q = overrideQuery(useRuleOverrides());
  return useQuery(tripsQuery(q));
};
export const useTrip = (vehId, trip) => {
  const q = overrideQuery(useRuleOverrides());
  return useQuery({ queryKey: ['trip', vehId, trip, q], queryFn: () => api(withRules(`/trips/${vehId}/${trip}`, q)), staleTime: Infinity });
};
export const useRules = () => {
  const q = overrideQuery(useRuleOverrides());
  return useQuery({ queryKey: ['rules', q], queryFn: () => api(withRules('/rules', q)), placeholderData: (prev) => prev });
};
