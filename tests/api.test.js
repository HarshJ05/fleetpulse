import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../server/app.js';
import { clearVehicleCache } from '../server/vehicles.js';
import { fakeClickHouse, fakePostgres } from './helpers.js';
import { LOOP_MS, loopPosition, vehicleStatus } from '../server/replay.js';
import { downsample } from '../server/routes/trips.js';
import { matchExample } from '../server/ai/ask.js';

const trip = (over = {}) => ({ veh_id: 8, trip: 706, started_at: '2017-11-01T14:04:46.663Z', km: 5, minutes: 9, idle_s: 30, fuel_l: 0.5, max_speed: 80, harsh_brakes: 0, ...over });

function setup({ trips = [trip()], env = {}, acks } = {}) {
  clearVehicleCache();
  const ch = fakeClickHouse([
    [/FROM live_replay/, () => [{ veh_id: 8, loop_ms: 1000, trip: 706, lat: 42.27, lon: -83.7, speed_kmh: 50.4, rpm: 1500, fuel_lph: 4.26, soc: null }]],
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
  it('explains demo mode for unknown questions', async () => {
    const { app } = setup();
    const res = await request(app).post('/api/ask').send({ question: 'tell me a joke please' });
    expect(res.body.error).toMatch(/Demo mode/);
    expect(res.body.suggestions.length).toBeGreaterThan(0);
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
