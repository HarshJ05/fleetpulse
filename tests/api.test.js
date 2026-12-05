import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../server/app.js';
import { clearVehicleCache } from '../server/vehicles.js';
import { fakeClickHouse, fakePostgres } from './helpers.js';
import { LOOP_MS, loopPosition, vehicleStatus } from '../server/replay.js';
import { downsample } from '../server/routes/trips.js';
import { matchExample } from '../server/ai/ask.js';
import { ruleState } from '../server/routes/live.js';

const trip = (over = {}) => ({ veh_id: 8, trip: 706, started_at: '2017-11-01T14:04:46.663Z', km: 5, minutes: 9, idle_s: 30, fuel_l: 0.5, max_speed: 80, harsh_brakes: 0, ...over });

function setup({ trips = [trip()], env = {}, acks } = {}) {
  clearVehicleCache();
  const ch = fakeClickHouse([
    [/so_far/, () => []],
    [/FROM live_replay/, () => [{ veh_id: 8, loop_ms: 1000, start_loop: 0, trip: 706, lat: 42.27, lon: -83.7, speed_kmh: 50.4, rpm: 1500, fuel_lph: 4.26, soc: null }]],
    [/HAVING max_speed/, () => trips],
    [/FROM trip_summary/, () => trips],
    [/FROM readings WHERE veh_id/, () => [{ ts: 'a', lat: 1, lon: 2, speed_kmh: 10, harsh_brake: 0 }]],
    [/FROM fleet_daily/, () => [{ day: '2017-11-01', km: 10 }]],
  ]);
  const pg = fakePostgres({ acks });
  const app = createApp({ ch, pg, env, now: () => 2000, limits: false });
  return { app, ch, pg };
}

describe('replay clock', () => {
  it('maps any time onto the 60-minute loop', () => {
    expect(loopPosition(LOOP_MS + 5)).toBe(5);
    expect(loopPosition(0)).toBe(0);
  });
  it('derives a status from age, speed and rpm', () => {
    expect(vehicleStatus({ ageMs: 100, speed_kmh: 30, rpm: 1500 })).toBe('driving');
    expect(vehicleStatus({ ageMs: 100, speed_kmh: 0, rpm: 800 })).toBe('idling');
    expect(vehicleStatus({ ageMs: 100, speed_kmh: 0, rpm: 0 })).toBe('parked');
    expect(vehicleStatus({ ageMs: 60_000, speed_kmh: 50, rpm: 1500 })).toBe('parked');
  });
});

describe('GET /api/live', () => {
  it('returns vehicles with names from PostgreSQL and a status', async () => {
    const { app } = setup();
    const res = await request(app).get('/api/live');
    expect(res.status).toBe(200);
    expect(res.body.vehicles[0]).toMatchObject({ veh_id: 8, name: 'Unit 008', status: 'driving', speed_kmh: 50, fuel_lph: 4.3 });
    expect(res.headers['cache-control']).toBe('no-store');
  });
});

describe('live rule state', () => {
  const rules = [
    { key: 'speeding', label: 'Speeding', threshold: 120, enabled: true },
    { key: 'idling', label: 'Long idling', threshold: 600, enabled: true },
    { key: 'harsh_braking', label: 'Harsh braking', threshold: 3, enabled: true },
  ];
  it('says "now" only while the rule is being broken', () => {
    const fast = ruleState({ status: 'driving', speed_kmh: 130 }, { max_speed: 131, idle_s: 0, harsh_brakes: 0, last_brake_s: null }, rules);
    expect(fast).toEqual([{ rule_key: 'speeding', rule_label: 'Speeding', value: 131, now: true }]);
    const slowedDown = ruleState({ status: 'driving', speed_kmh: 60 }, { max_speed: 131, idle_s: 0, harsh_brakes: 0, last_brake_s: null }, rules);
    expect(slowedDown[0].now).toBe(false);
    const braked = ruleState({ status: 'driving', speed_kmh: 30 }, { max_speed: 80, idle_s: 900, harsh_brakes: 3, last_brake_s: 4 }, rules);
    expect(braked.map((r) => [r.rule_key, r.now])).toEqual([['idling', false], ['harsh_braking', true]]);
  });
  it('never says a parked car is braking right now', () => {
    const r = ruleState({ status: 'parked', speed_kmh: 0 }, { max_speed: 60, idle_s: 0, harsh_brakes: 3, last_brake_s: 2 }, rules);
    expect(r).toEqual([{ rule_key: 'harsh_braking', rule_label: 'Harsh braking', value: 3, now: false }]);
  });
  it('replays from the position a visitor asks for', async () => {
    clearVehicleCache();
    let seenPos;
    const ch = fakeClickHouse([
      [/so_far/, () => []],
      [/FROM live_replay/, (p) => { seenPos = p.pos; return []; }],
    ]);
    const app = createApp({ ch, pg: fakePostgres(), env: {}, now: () => 90_000, limits: false });
    await request(app).get('/api/live?at=1234567');
    expect(seenPos).toBe(1234567);
    await request(app).get('/api/live?at=99999999');
    expect(seenPos).toBe(90_000);
  });
  it('lets the CDN keep history but never live positions or alerts', async () => {
    const { app } = setup();
    expect((await request(app).get('/api/trips')).headers['cache-control']).toMatch(/s-maxage=86400/);
    expect((await request(app).get('/api/alerts')).headers['cache-control'] || '').not.toMatch(/s-maxage/);
  });
  it('ignores rules a visitor switched off', () => {
    const off = rules.map((r) => (r.key === 'speeding' ? { ...r, enabled: false } : r));
    expect(ruleState({ status: 'driving', speed_kmh: 130 }, { max_speed: 131, idle_s: 0, harsh_brakes: 0, last_brake_s: null }, off)).toEqual([]);
  });
  it('shows a parked car standing still', async () => {
    clearVehicleCache();
    const ch = fakeClickHouse([
      [/so_far/, () => [{ veh_id: 8, trip: 706, max_speed: 95, idle_s: 0, harsh_brakes: 0, last_brake_ms: -1, cut_ms: 5000 }]],
      [/FROM live_replay/, () => [{ veh_id: 8, loop_ms: 1000, start_loop: 0, trip: 706, lat: 1, lon: 2, speed_kmh: 95, rpm: 2500, fuel_lph: 6, soc: null }]],
    ]);
    const app = createApp({ ch, pg: fakePostgres(), env: {}, now: () => 90_000, limits: false });
    const v = (await request(app).get('/api/live')).body.vehicles[0];
    expect(v).toMatchObject({ status: 'parked', speed_kmh: 0, rpm: 0 });
    expect(v.rule_state).toBeNull();
  });
});

describe('alerts', () => {
  it('turns trips over a threshold into alerts', async () => {
    const { app } = setup({ trips: [trip({ max_speed: 131 }), trip({ trip: 707, idle_s: 900, harsh_brakes: 4 })] });
    const res = await request(app).get('/api/alerts');
    expect(res.status).toBe(200);
    expect(res.body.counts).toEqual({ speeding: 1, idling: 1, harsh_braking: 1 });
    expect(res.body.alerts.map((a) => a.rule_key).sort()).toEqual(['harsh_braking', 'idling', 'speeding']);
  });

  it('sends thresholds to ClickHouse as parameters, not inside the SQL', async () => {
    const { app, ch } = setup();
    await request(app).get('/api/alerts');
    const call = ch.calls.find((c) => /HAVING/.test(c.query));
    expect(call.query).toContain('{speed:Float64}');
    expect(call.query_params).toEqual({ speed: 120, idle: 600, brakes: 3 });
  });

  it('applies a visitor\'s own thresholds to their request only', async () => {
    const { app, ch } = setup({ trips: [trip({ max_speed: 115 })] });
    const res = await request(app).get('/api/alerts?speeding=110&idling=off');
    expect(res.body.counts.speeding).toBe(1);
    const call = ch.calls.find((c) => /HAVING/.test(c.query));
    expect(call.query_params).toMatchObject({ speed: 110, idle: 1e9 });
    const rules = await request(app).get('/api/rules?speeding=110');
    expect(rules.body.rules.find((r) => r.key === 'speeding')).toMatchObject({ threshold: 110, default_threshold: 120, custom: true });
  });

  it('ignores invalid visitor thresholds', async () => {
    const { app, ch } = setup();
    await request(app).get('/api/alerts?speeding=-5');
    expect(ch.calls.find((c) => /HAVING/.test(c.query)).query_params.speed).toBe(120);
  });

  it('hides acknowledged alerts from the open list', async () => {
    const { app } = setup({ trips: [trip({ max_speed: 131 })], acks: [{ veh_id: 8, trip: 706, rule_key: 'speeding' }] });
    const open = await request(app).get('/api/alerts?status=open');
    const acked = await request(app).get('/api/alerts?status=acknowledged');
    expect(open.body.total).toBe(0);
    expect(acked.body.total).toBe(1);
  });

  it('validates acknowledgements', async () => {
    const { app } = setup();
    expect((await request(app).post('/api/alerts/ack').send({ veh_id: 8, trip: 706, rule_key: 'nope' })).status).toBe(400);
    expect((await request(app).post('/api/alerts/ack').send({ veh_id: 8, trip: 706, rule_key: 'speeding', note: 'Talked to driver' })).status).toBe(201);
  });

  it('acknowledges several alerts in one request', async () => {
    const { app } = setup({ trips: [trip({ max_speed: 131 })] });
    expect((await request(app).post('/api/alerts/ack/bulk').send({ items: [] })).status).toBe(400);
    const res = await request(app).post('/api/alerts/ack/bulk').send({ items: [{ veh_id: 8, trip: 706, rule_key: 'speeding' }], note: 'Checked' });
    expect(res.status).toBe(201);
    expect(res.body.count).toBe(1);
    expect((await request(app).get('/api/alerts?status=acknowledged')).body.total).toBe(1);
  });

  it('updates a rule threshold within limits', async () => {
    const { app } = setup();
    expect((await request(app).put('/api/rules/speeding').send({ threshold: 130 })).body.rule.threshold).toBe(130);
    expect((await request(app).put('/api/rules/speeding').send({ threshold: -5 })).status).toBe(400);
    expect((await request(app).put('/api/rules/unknown').send({ threshold: 5 })).status).toBe(400);
  });
});

describe('trips', () => {
  it('rejects a non-numeric trip id', async () => {
    const { app } = setup();
    expect((await request(app).get('/api/trips/abc/1')).status).toBe(400);
  });
  it('keeps harsh-brake points when downsampling', () => {
    const points = Array.from({ length: 5000 }, (_, i) => ({ i, harsh_brake: i === 2501 ? 1 : 0 }));
    const out = downsample(points, 1000);
    expect(out.length).toBeLessThanOrEqual(1100);
    expect(out.some((p) => p.i === 2501)).toBe(true);
  });
});

describe('ask your fleet (demo mode)', () => {
  it('matches a prepared question and runs it read-only', async () => {
    const { app, ch } = setup();
    const res = await request(app).post('/api/ask').send({ question: 'which vehicles idled the most?' });
    expect(res.status).toBe(200);
    expect(res.body.mode).toBe('demo');
    const call = ch.calls.at(-1);
    expect(call.clickhouse_settings.readonly).toBe('2');
    expect(call.query).toMatch(/LIMIT 200$/);
  });
  it('points unknown questions to the closest listed one', async () => {
    const { app } = setup();
    const res = await request(app).post('/api/ask').send({ question: 'tell me a joke about vehicles' });
    expect(res.body.unmatched).toBe(true);
    expect(res.body.question).toMatch(/vehicles/);
    expect(JSON.stringify(res.body)).not.toMatch(/GEMINI/);
  });
  it('matches examples by shared words', () => {
    expect(matchExample('hybrids fuel per 100 km')?.chart.y).toBe('litres_per_100km');
    expect(matchExample('xyz')).toBeNull();
  });
  it('validates question length', async () => {
    const { app } = setup();
    expect((await request(app).post('/api/ask').send({ question: 'a' })).status).toBe(400);
  });
});

describe('errors', () => {
  it('returns JSON 404 for unknown API routes', async () => {
    const { app } = setup();
    const res = await request(app).get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Not found');
  });
});
