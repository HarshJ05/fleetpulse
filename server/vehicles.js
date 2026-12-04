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

export async function getRules(pg) {
  const { rows } = await pg.query('SELECT key, label, threshold, unit, enabled, updated_at FROM alert_rules ORDER BY key');
  return rows;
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
