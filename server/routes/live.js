// Live positions of the fleet, read from the 60-minute replay loop
import { Router } from 'express';
import { chQuery } from '../db.js';
import { getVehicles } from '../vehicles.js';
import { LOOP_MS, loopPosition, vehicleStatus } from '../replay.js';

export function liveRoutes({ ch, pg, now = Date.now }) {
  const r = Router();

  r.get('/live', async (_req, res) => {
    const pos = loopPosition(now());
    // For each vehicle take its newest reading at or before the current loop position.
    // "rank" pushes readings from before `pos` above those after it, so a vehicle that
    // has not started yet in this loop shows where it ended in the previous loop.
    const rows = await chQuery(ch, `
      SELECT veh_id,
             argMax(loop_ms, rank) AS loop_ms, argMax(trip, rank) AS trip,
             argMax(lat, rank) AS lat, argMax(lon, rank) AS lon,
             argMax(speed_kmh, rank) AS speed_kmh, argMax(rpm, rank) AS rpm,
             argMax(fuel_lph, rank) AS fuel_lph, argMax(soc, rank) AS soc
      FROM (
        SELECT *, if(loop_ms <= {pos:UInt32}, loop_ms + {loop:UInt32}, loop_ms) AS rank
        FROM live_replay
      )
      GROUP BY veh_id`, { pos, loop: LOOP_MS });

    const vehicles = await getVehicles(pg);
    const list = rows.map(({ veh_id, loop_ms: loopMs, trip, lat, lon, speed_kmh, rpm, fuel_lph, soc }) => {
      const ageMs = loopMs <= pos ? pos - loopMs : pos + LOOP_MS - loopMs;
      const v = vehicles.get(veh_id) || {};
      return {
        veh_id, trip, lat, lon,
        speed_kmh: Math.round(speed_kmh),
        rpm: Math.round(rpm),
        fuel_lph: Math.round(fuel_lph * 10) / 10,
        soc: soc === null ? null : Math.round(soc),
        name: v.name || `Unit ${veh_id}`,
        powertrain: v.powertrain || 'ICE',
        status: vehicleStatus({ ageMs, speed_kmh, rpm }),
        age_s: Math.round(ageMs / 1000),
      };
    });
    res.set('Cache-Control', 'no-store');
    res.json({ loop_ms: pos, server_time: new Date(now()).toISOString(), vehicles: list });
  });

  return r;
}
