// Vehicle names and types live in PostgreSQL. They rarely change,
// so they are cached in memory for 5 minutes instead of being read on every request.
const TTL_MS = 5 * 60 * 1000;
let cache = { at: 0, byId: null };

export async function getVehicles(pg) {
  if (cache.byId && Date.now() - cache.at < TTL_MS) return cache.byId;
  const { rows } = await pg.query(
    'SELECT veh_id, name, powertrain, vehicle_class, engine, transmission, drive_wheels, weight_lb FROM vehicles ORDER BY veh_id',
  );
  cache = { at: Date.now(), byId: new Map(rows.map((r) => [r.veh_id, r])) };
  return cache.byId;
}

export function clearVehicleCache() {
  cache = { at: 0, byId: null };
}

// Default rules come from PostgreSQL. On the public demo each visitor can try their own
// thresholds: the browser sends them as query parameters (speeding, idling, harsh_braking,
// "off" to disable), and they apply to that request only, so nobody changes the rules for others.
export async function getRules(pg, query = {}) {
  const { rows } = await pg.query('SELECT key, label, threshold, unit, enabled, updated_at FROM alert_rules ORDER BY key');
  return rows.map((r) => {
    const raw = query[r.key];
    if (raw === undefined) return { ...r, default_threshold: r.threshold, custom: false };
    if (raw === 'off') return { ...r, default_threshold: r.threshold, enabled: false, custom: true };
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= 0 || n > 10000) return { ...r, default_threshold: r.threshold, custom: false };
    return { ...r, default_threshold: r.threshold, threshold: n, enabled: true, custom: true };
  });
}

// Which alert rules a trip breaks, given its summary and the current thresholds
export function tripFlags(trip, rules) {
  const flags = [];
  for (const rule of rules) {
    if (!rule.enabled) continue;
    if (rule.key === 'speeding' && trip.max_speed > rule.threshold) flags.push('speeding');
    if (rule.key === 'idling' && trip.idle_s > rule.threshold) flags.push('idling');
    if (rule.key === 'harsh_braking' && trip.harsh_brakes >= rule.threshold) flags.push('harsh_braking');
  }
  return flags;
}
