// Alerts: trips that break a rule. Rules and acknowledgements are stored in PostgreSQL,
// the trip numbers come from ClickHouse, and the two are combined here.
import { Router } from 'express';
import { z } from 'zod';
import { chQuery } from '../db.js';
import { getVehicles, getRules, tripFlags } from '../vehicles.js';
import { TRIP_SUMMARY_SQL } from './fleet.js';

const RULE_KEYS = ['speeding', 'idling', 'harsh_braking'];

const ackSchema = z.object({
  veh_id: z.number().int().min(0).max(65535),
  trip: z.number().int().min(0),
  rule_key: z.enum(RULE_KEYS),
  note: z.string().trim().max(280).optional(),
});

const keySchema = ackSchema.omit({ note: true });
// Bulk acknowledge: one request and one statement, so 50 alerts don't hit the write rate limit 50 times
const bulkSchema = z.object({
  items: z.array(keySchema).min(1).max(200),
  note: z.string().trim().max(280).optional(),
});

const ruleSchema = z.object({
  threshold: z.number().min(1).max(10_000).optional(),
  enabled: z.boolean().optional(),
}).refine((b) => b.threshold !== undefined || b.enabled !== undefined, 'Nothing to update');

export function alertRoutes({ ch, pg, writeLimiter }) {
  const r = Router();

  r.get('/alerts', async (req, res) => {
    const status = z.enum(['open', 'acknowledged', 'all']).catch('open').parse(req.query.status);
    const rules = await getRules(pg, req.query);
    const active = Object.fromEntries(rules.filter((x) => x.enabled).map((x) => [x.key, x.threshold]));

    // Only fetch trips that break at least one enabled rule. Thresholds are sent as
    // parameters; a disabled rule gets an impossible threshold.
    const trips = await chQuery(ch, `${TRIP_SUMMARY_SQL}
      GROUP BY veh_id, trip
      HAVING max_speed > {speed:Float64} OR idle_s > {idle:Float64} OR harsh_brakes >= {brakes:Float64}
      ORDER BY started_at DESC`, {
      speed: active.speeding ?? 1e9,
      idle: active.idling ?? 1e9,
      brakes: active.harsh_braking ?? 1e9,
    });

    const [vehicles, acks] = await Promise.all([
      getVehicles(pg),
      pg.query('SELECT veh_id, trip, rule_key, note, acked_at FROM alert_acks'),
    ]);
    const ackMap = new Map(acks.rows.map((a) => [`${a.veh_id}:${a.trip}:${a.rule_key}`, a]));
    const ruleBy = Object.fromEntries(rules.map((x) => [x.key, x]));

    const alerts = [];
    for (const t of trips) {
      for (const flag of tripFlags(t, rules)) {
        const ack = ackMap.get(`${t.veh_id}:${t.trip}:${flag}`);
        if (status === 'open' && ack) continue;
        if (status === 'acknowledged' && !ack) continue;
        const value = flag === 'speeding' ? t.max_speed : flag === 'idling' ? t.idle_s : t.harsh_brakes;
        alerts.push({
          id: `${t.veh_id}-${t.trip}-${flag}`,
          veh_id: t.veh_id,
          trip: t.trip,
          name: vehicles.get(t.veh_id)?.name || `Unit ${t.veh_id}`,
          rule_key: flag,
          rule_label: ruleBy[flag].label,
          value,
          threshold: ruleBy[flag].threshold,
          unit: ruleBy[flag].unit,
          started_at: t.started_at,
          km: t.km,
          acknowledged: Boolean(ack),
          note: ack?.note || null,
          acked_at: ack?.acked_at || null,
        });
      }
    }
    const counts = { speeding: 0, idling: 0, harsh_braking: 0 };
    for (const a of alerts) counts[a.rule_key] += 1;
    res.json({ status, counts, total: alerts.length, alerts });
  });

  r.post('/alerts/ack', writeLimiter, async (req, res) => {
    const body = ackSchema.parse(req.body);
    await pg.query(
      `INSERT INTO alert_acks (veh_id, trip, rule_key, note) VALUES ($1, $2, $3, $4)
       ON CONFLICT (veh_id, trip, rule_key) DO UPDATE SET note = EXCLUDED.note, acked_at = now()`,
      [body.veh_id, body.trip, body.rule_key, body.note || null],
    );
    res.status(201).json({ ok: true });
  });

  r.post('/alerts/ack/bulk', writeLimiter, async (req, res) => {
    const { items, note } = bulkSchema.parse(req.body);
    await pg.query(
      `INSERT INTO alert_acks (veh_id, trip, rule_key, note)
       SELECT v, t, k, $4 FROM unnest($1::int[], $2::bigint[], $3::text[]) AS u(v, t, k)
       ON CONFLICT (veh_id, trip, rule_key) DO UPDATE SET note = EXCLUDED.note, acked_at = now()`,
      [items.map((i) => i.veh_id), items.map((i) => i.trip), items.map((i) => i.rule_key), note || null],
    );
    res.status(201).json({ ok: true, count: items.length });
  });

  r.delete('/alerts/ack/bulk', writeLimiter, async (req, res) => {
    const { items } = bulkSchema.omit({ note: true }).parse(req.body);
    await pg.query(
      `DELETE FROM alert_acks a USING unnest($1::int[], $2::bigint[], $3::text[]) AS u(v, t, k)
       WHERE a.veh_id = u.v AND a.trip = u.t AND a.rule_key = u.k`,
      [items.map((i) => i.veh_id), items.map((i) => i.trip), items.map((i) => i.rule_key)],
    );
    res.json({ ok: true, count: items.length });
  });

  r.delete('/alerts/ack', writeLimiter, async (req, res) => {
    const body = ackSchema.omit({ note: true }).parse(req.body);
    await pg.query('DELETE FROM alert_acks WHERE veh_id = $1 AND trip = $2 AND rule_key = $3',
      [body.veh_id, body.trip, body.rule_key]);
    res.json({ ok: true });
  });

  r.get('/rules', async (req, res) => {
    res.json({ rules: await getRules(pg, req.query) });
  });

  r.put('/rules/:key', writeLimiter, async (req, res) => {
    const key = z.enum(RULE_KEYS).parse(req.params.key);
    const body = ruleSchema.parse(req.body);
    const { rows } = await pg.query(
      `UPDATE alert_rules
         SET threshold = COALESCE($2, threshold), enabled = COALESCE($3, enabled), updated_at = now()
       WHERE key = $1 RETURNING key, label, threshold, unit, enabled, updated_at`,
      [key, body.threshold ?? null, body.enabled ?? null],
    );
    res.json({ rule: rows[0] });
  });

  return r;
}
