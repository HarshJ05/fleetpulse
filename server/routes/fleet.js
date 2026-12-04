// Fleet overview, vehicle list and vehicle detail
import { Router } from 'express';
import { z } from 'zod';
import { chQuery } from '../db.js';
import { getVehicles, getRules, tripFlags } from '../vehicles.js';

export const TRIP_SUMMARY_SQL = `
SELECT veh_id, trip,
       min(started_at)            AS started_at,
       max(ended_at)              AS ended_at,
       round(sum(distance_m) / 1000, 2) AS km,
       round(sum(drive_s) / 60, 1)      AS minutes,
       round(sum(idle_s))               AS idle_s,
       round(sum(fuel_l), 2)            AS fuel_l,
       max(max_speed)                   AS max_speed,
       sum(harsh_brakes)                AS harsh_brakes
FROM trip_summary`;

export function fleetRoutes({ ch, pg }) {
  const r = Router();

  // KPIs and daily series for the overview page. Reads the pre-aggregated
  // fleet_daily table (a few thousand rows) instead of 4.4M raw readings.
  r.get('/overview', async (_req, res) => {
    const started = performance.now();
    const [totals, daily, trips, powertrain] = await Promise.all([
      chQuery(ch, `
        SELECT uniqExact(veh_id) AS vehicles, sum(samples) AS readings,
               round(sum(distance_m) / 1000) AS km, round(sum(fuel_l)) AS fuel_l,
               round(sum(idle_s) / 3600) AS idle_hours, sum(harsh_brakes) AS harsh_brakes,
               min(day) AS first_day, max(day) AS last_day
        FROM fleet_daily`),
      chQuery(ch, `
        SELECT day, round(sum(distance_m) / 1000) AS km, round(sum(fuel_l)) AS fuel_l,
               round(sum(idle_s) / 3600, 1) AS idle_hours, sum(harsh_brakes) AS harsh_brakes,
               uniqExact(veh_id) AS active_vehicles
        FROM fleet_daily GROUP BY day ORDER BY day`),
      chQuery(ch, 'SELECT count() AS trips FROM (SELECT veh_id, trip FROM trip_summary GROUP BY veh_id, trip)'),
      chQuery(ch, `
        SELECT v.powertrain AS powertrain, uniqExact(d.veh_id) AS vehicles,
               round(sum(d.distance_m) / 1000) AS km,
               round(sum(d.fuel_l) / (sum(d.distance_m) / 100000), 2) AS litres_per_100km
        FROM fleet_daily d JOIN vehicles v ON v.veh_id = d.veh_id
        GROUP BY powertrain ORDER BY km DESC`),
    ]);
    res.json({
      totals: { ...totals[0], trips: trips[0].trips },
      daily,
      powertrain,
      query_ms: Math.round(performance.now() - started),
    });
  });

  // Every vehicle with its totals (PostgreSQL metadata + ClickHouse stats, merged here)
  r.get('/vehicles', async (_req, res) => {
    const [vehicles, stats] = await Promise.all([
      getVehicles(pg),
      chQuery(ch, `
        SELECT veh_id, round(sum(distance_m) / 1000, 1) AS km, round(sum(fuel_l), 1) AS fuel_l,
               round(sum(idle_s) / 3600, 1) AS idle_hours, sum(harsh_brakes) AS harsh_brakes,
               max(max_speed) AS max_speed, round(sum(drive_s) / 3600, 1) AS drive_hours,
               max(day) AS last_day
        FROM fleet_daily GROUP BY veh_id`),
    ]);
    const byId = new Map(stats.map((s) => [s.veh_id, s]));
    const rows = [...vehicles.values()].map((v) => ({ ...v, ...(byId.get(v.veh_id) || {}) }));
    res.json({ vehicles: rows });
  });

  r.get('/vehicles/:id', async (req, res) => {
    const id = z.coerce.number().int().min(0).max(65535).parse(req.params.id);
    const vehicles = await getVehicles(pg);
    const vehicle = vehicles.get(id);
    if (!vehicle) return res.status(404).json({ error: 'Vehicle not found' });

    const [daily, trips, rules] = await Promise.all([
      chQuery(ch, `
        SELECT day, round(sum(distance_m) / 1000, 1) AS km, round(sum(fuel_l), 2) AS fuel_l,
               round(sum(idle_s) / 60, 1) AS idle_minutes, sum(harsh_brakes) AS harsh_brakes,
               max(max_speed) AS max_speed
        FROM fleet_daily WHERE veh_id = {id:UInt16} GROUP BY day ORDER BY day`, { id }),
      chQuery(ch, `${TRIP_SUMMARY_SQL} WHERE veh_id = {id:UInt16}
        GROUP BY veh_id, trip ORDER BY started_at DESC`, { id }),
      getRules(pg, req.query),
    ]);
    res.json({
      vehicle,
      daily,
      trips: trips.map((t) => ({ ...t, flags: tripFlags(t, rules) })),
    });
  });

  return r;
}
