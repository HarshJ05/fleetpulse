// Small fetch helpers + React Query hooks shared by every page
import { useQuery } from '@tanstack/react-query';

export async function api(path, options = {}) {
  const res = await fetch(`/api${path}`, {
    ...options,
    headers: { 'content-type': 'application/json', ...(options.headers || {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Request failed (${res.status})`);
  return body;
}

// Live positions refresh every 2 seconds (the server works out the replay position from the clock)
export const useLive = () => useQuery({
  queryKey: ['live'], queryFn: () => api('/live'), refetchInterval: 2000, staleTime: 0,
  refetchIntervalInBackground: false,
});
export const useAlerts = (status = 'open') => useQuery({
  queryKey: ['alerts', status], queryFn: () => api(`/alerts?status=${status}`), staleTime: 30_000,
});
export const useOverview = () => useQuery({ queryKey: ['overview'], queryFn: () => api('/overview'), staleTime: 5 * 60_000 });
export const useVehicles = () => useQuery({ queryKey: ['vehicles'], queryFn: () => api('/vehicles'), staleTime: 5 * 60_000 });
export const useVehicle = (id) => useQuery({ queryKey: ['vehicle', id], queryFn: () => api(`/vehicles/${id}`), enabled: id != null });
export const useTrips = () => useQuery({ queryKey: ['trips'], queryFn: () => api('/trips'), staleTime: 60_000 });
export const useTrip = (vehId, trip) => useQuery({ queryKey: ['trip', vehId, trip], queryFn: () => api(`/trips/${vehId}/${trip}`), staleTime: Infinity });
export const useRules = () => useQuery({ queryKey: ['rules'], queryFn: () => api('/rules') });
