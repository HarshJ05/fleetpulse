// Live positions of the fleet, read from the 60-minute replay loop
import { Router } from 'express';
import { chQuery } from '../db.js';
import { getRules, getVehicles } from '../vehicles.js';
import { LOOP_MS, loopPosition, vehicleStatus } from '../replay.js';

// A harsh brake counts as "happening now" for this long after it starts
export const HARSH_NOW_S = 15;

// Which rules this trip has broken up to the replay position, and whether it is breaking one right now.
// "Now" means: over the speed limit at this moment, idling right now past the idle limit,
// or a harsh brake in the last 15 s that took the trip to the harsh-brake limit.
export function ruleState(v, soFar, rules) {
  const on = Object.fromEntries(rules.filter((r) => r.enabled).map((r) => [r.key, r]));
  const out = [];
  if (!soFar) return out;
  if (on.speeding && soFar.max_speed > on.speeding.threshold) {
    out.push({ rule_key: 'speeding', rule_label: on.speeding.label, value: Math.round(soFar.max_speed),
      now: v.status === 'driving' && v.speed_kmh > on.speeding.threshold });
  }
  if (on.idling && soFar.idle_s > on.idling.threshold) {
    out.push({ rule_key: 'idling', rule_label: on.idling.label, value: Math.round(soFar.idle_s), now: v.status === 'idling' });
  }
  if (on.harsh_braking && soFar.harsh_brakes >= on.harsh_braking.threshold) {
    // a parked car can't be braking right now, however recent its last brake was
    out.push({ rule_key: 'harsh_braking', rule_label: on.harsh_braking.label, value: soFar.harsh_brakes,
      now: v.status !== 'parked' && soFar.last_brake_s !== null && soFar.last_brake_s <= HARSH_NOW_S });
  }
  return out;
}

export function liveRoutes({ ch, pg, now = Date.now }) {
  const r = Router();

  r.get('/live', async (req, res) => {
    // The replay position comes from the clock, unless the visitor paused or sped up their replay
    // and sends their own position (?at=, milliseconds into the 60-minute loop)
    const at = Number(req.query.at);
    const pos = Number.isInteger(at) && at >= 0 && at < LOOP_MS ? at : loopPosition(now());
    // For each vehicle take its newest reading at or before the current loop position.
    // "rank" pushes readings from before `pos` above those after it, so a vehicle that
    // has not started yet in this loop shows where it ended in the previous loop.
    const rows = await chQuery(ch, `
      SELECT l.*, s.start_loop AS start_loop FROM (
        SELECT veh_id,
               argMax(loop_ms, rank) AS loop_ms, argMax(trip, rank) AS trip,
               argMax(lat, rank) AS lat, argMax(lon, rank) AS lon,
               argMax(speed_kmh, rank) AS speed_kmh, argMax(rpm, rank) AS rpm,
               argMax(fuel_lph, rank) AS fuel_lph, argMax(soc, rank) AS soc
        FROM (
          SELECT *, if(loop_ms <= {pos:UInt32}, loop_ms + {loop:UInt32}, loop_ms) AS rank
          FROM live_replay
        )
        GROUP BY veh_id
      ) AS l
      LEFT JOIN (SELECT veh_id, trip, min(loop_ms) AS start_loop FROM live_replay GROUP BY veh_id, trip) AS s
        ON l.veh_id = s.veh_id AND l.trip = s.trip`, { pos, loop: LOOP_MS });

    // How far into its trip each vehicle is. Replay offsets match the real timestamps,
    // so the same offset picks the readings driven "so far" from the full readings table.
    const offsets = rows.map((x) => Math.max(0, (x.loop_ms ?? 0) - (x.start_loop ?? x.loop_ms ?? 0)));
    const [soFarRows, vehicles, rules] = await Promise.all([
      rows.length ? chQuery(ch, `
        -- so_far: each current trip's totals up to the replay position
        SELECT veh_id, trip,
               max(speed_kmh) AS max_speed,
               sumIf(dt_s, speed_kmh < 1 AND rpm > 0) AS idle_s,
               sum(harsh_brake) AS harsh_brakes,
               max(if(harsh_brake = 1, t_ms, -1)) AS last_brake_ms,
               any(off_ms) AS cut_ms
        FROM (
          SELECT r.veh_id AS veh_id, r.trip AS trip, r.speed_kmh AS speed_kmh, r.rpm AS rpm, r.dt_s AS dt_s,
                 r.harsh_brake AS harsh_brake, c.off_ms AS off_ms,
                 toInt64(toUnixTimestamp64Milli(r.ts)) - min(toInt64(toUnixTimestamp64Milli(r.ts))) OVER (PARTITION BY r.veh_id, r.trip) AS t_ms
          FROM readings AS r
          INNER JOIN (
            SELECT tupleElement(x, 1) AS veh_id, tupleElement(x, 2) AS trip, tupleElement(x, 3) AS off_ms
            FROM (SELECT arrayJoin(arrayZip({v:Array(UInt16)}, {t:Array(UInt32)}, {o:Array(Int64)})) AS x)
          ) AS c ON r.veh_id = c.veh_id AND r.trip = c.trip
          -- only the current trips' readings (primary key: veh_id, trip, ts)
          WHERE (r.veh_id, r.trip) IN (SELECT tupleElement(y, 1), tupleElement(y, 2) FROM (SELECT arrayJoin(arrayZip({v:Array(UInt16)}, {t:Array(UInt32)})) AS y))
        )
        WHERE t_ms <= off_ms
        GROUP BY veh_id, trip`, { v: rows.map((x) => x.veh_id), t: rows.map((x) => x.trip), o: offsets }) : [],
      getVehicles(pg),
      getRules(pg, req.query),
    ]);
    const soFar = new Map(soFarRows.map((s) => [`${s.veh_id}:${s.trip}`, s]));

    const list = rows.map(({ veh_id, loop_ms: loopMs, trip, lat, lon, speed_kmh, rpm, fuel_lph, soc }) => {
      const ageMs = loopMs <= pos ? pos - loopMs : pos + LOOP_MS - loopMs;
      const v = vehicles.get(veh_id) || {};
      const status = vehicleStatus({ ageMs, speed_kmh, rpm });
      // A parked car is standing still with the engine off, whatever its last reading said
      const parked = status === 'parked';
      const item = {
        veh_id, trip, lat, lon,
        speed_kmh: parked ? 0 : Math.round(speed_kmh),
        rpm: parked ? 0 : Math.round(rpm),
        fuel_lph: parked ? 0 : Math.round(fuel_lph * 10) / 10,
        soc: soc === null ? null : Math.round(soc),
        name: v.name || `Unit ${veh_id}`,
        powertrain: v.powertrain || 'ICE',
        status,
        age_s: Math.round(ageMs / 1000),
      };
      const s = soFar.get(`${veh_id}:${trip}`);
      const facts = s && {
        max_speed: s.max_speed, idle_s: s.idle_s, harsh_brakes: Number(s.harsh_brakes),
        last_brake_s: s.last_brake_ms >= 0 ? (s.cut_ms - s.last_brake_ms + ageMs) / 1000 : null,
      };
      item.rules = ruleState(item, facts, rules);
      item.rule_state = item.rules.some((x) => x.now) ? 'now' : item.rules.length ? 'earlier' : null;
      return item;
    });
    res.set('Cache-Control', 'no-store');
    res.json({ loop_ms: pos, server_time: new Date(now()).toISOString(), vehicles: list });
  });

  return r;
}
