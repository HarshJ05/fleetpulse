// Trip list (all trips, for the virtualized table) and the points of one trip (for replay)
import { Router } from 'express';
import { z } from 'zod';
import { chQuery } from '../db.js';
import { getVehicles, getRules, tripFlags } from '../vehicles.js';
import { TRIP_SUMMARY_SQL } from './fleet.js';

const MAX_POINTS = 1500;

// Keep at most MAX_POINTS evenly spaced points, but never drop a harsh-braking moment
export function downsample(points, max = MAX_POINTS) {
  if (points.length <= max) return points;
  const step = points.length / max;
  return points.filter((p, i) => p.harsh_brake === 1 || Math.floor(i / step) !== Math.floor((i - 1) / step) || i === points.length - 1);
}

export function tripRoutes({ ch, pg }) {
  const r = Router();

  r.get('/trips', async (req, res) => {
    const [trips, vehicles, rules] = await Promise.all([
      chQuery(ch, `${TRIP_SUMMARY_SQL} GROUP BY veh_id, trip ORDER BY started_at DESC`),
      getVehicles(pg),
      getRules(pg, req.query),
    ]);
    res.json({
      trips: trips.map((t) => ({
        ...t,
        name: vehicles.get(t.veh_id)?.name || `Unit ${t.veh_id}`,
        powertrain: vehicles.get(t.veh_id)?.powertrain || null,
        flags: tripFlags(t, rules),
      })),
    });
  });

  r.get('/trips/:vehId/:trip', async (req, res) => {
    const vehId = z.coerce.number().int().min(0).max(65535).parse(req.params.vehId);
    const trip = z.coerce.number().int().min(0).max(4294967295).parse(req.params.trip);
    const [points, summary, vehicles, rules] = await Promise.all([
      chQuery(ch, `
        SELECT ts, lat, lon, speed_kmh, rpm, round(fuel_lph, 2) AS fuel_lph, round(accel, 1) AS accel, harsh_brake
        FROM readings WHERE veh_id = {vehId:UInt16} AND trip = {trip:UInt32} ORDER BY ts`, { vehId, trip }),
      chQuery(ch, `${TRIP_SUMMARY_SQL} WHERE veh_id = {vehId:UInt16} AND trip = {trip:UInt32} GROUP BY veh_id, trip`, { vehId, trip }),
      getVehicles(pg),
      getRules(pg, req.query),
    ]);
    if (!summary.length) return res.status(404).json({ error: 'Trip not found' });
    res.json({
      vehicle: vehicles.get(vehId) || null,
      summary: { ...summary[0], flags: tripFlags(summary[0], rules) },
      total_points: points.length,
      points: downsample(points),
    });
  });

  return r;
}
