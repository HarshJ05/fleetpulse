// Creates the tables in both databases and loads the data (only if a table is still empty).
// Runs locally with `npm run setup-db`, and automatically on every Vercel build.
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@clickhouse/client';
import { createClickHouse, createPostgres } from '../server/db.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, 'data');

if (process.argv.includes('--if-configured') && (!process.env.DATABASE_URL || !process.env.CLICKHOUSE_URL)) {
  console.log('setup-db: DATABASE_URL or CLICKHOUSE_URL not set, skipping database setup');
  process.exit(0);
}

function readVehiclesCsv() {
  const [header, ...lines] = fs.readFileSync(path.join(dataDir, 'vehicles.csv'), 'utf8').trim().split('\n');
  const cols = header.split(',');
  return lines.map((line) => {
    const values = line.split(',');
    const row = Object.fromEntries(cols.map((c, i) => [c, values[i] === '' ? null : values[i]]));
    return { ...row, veh_id: Number(row.veh_id), weight_lb: row.weight_lb ? Number(row.weight_lb) : null };
  });
}

async function setupPostgres(vehicles) {
  const pg = createPostgres();
  await pg.query(fs.readFileSync(path.join(root, 'db/postgres.sql'), 'utf8'));
  for (const v of vehicles) {
    await pg.query(
      `INSERT INTO vehicles (veh_id, name, powertrain, vehicle_class, engine, transmission, drive_wheels, weight_lb)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (veh_id) DO NOTHING`,
      [v.veh_id, v.name, v.powertrain, v.vehicle_class, v.engine, v.transmission, v.drive_wheels, v.weight_lb],
    );
  }
  const { rows } = await pg.query('SELECT count(*)::int AS n FROM vehicles');
  console.log(`postgres: ${rows[0].n} vehicles, rules ready`);
  await pg.end();
}

async function count(ch, table) {
  const r = await ch.query({ query: `SELECT count() AS n FROM ${table}`, format: 'JSONEachRow' });
  return Number((await r.json())[0].n);
}

async function setupClickHouse(vehicles) {
  const db = process.env.CLICKHOUSE_DB || 'fleetpulse';
  const admin = createClient({
    url: process.env.CLICKHOUSE_URL.trim(), username: (process.env.CLICKHOUSE_USER || 'default').trim(),
    password: (process.env.CLICKHOUSE_PASSWORD || '').trim(),
  });
  await admin.command({ query: `CREATE DATABASE IF NOT EXISTS ${db}` });
  await admin.close();

  const ch = createClickHouse();
  const statements = fs.readFileSync(path.join(root, 'db/clickhouse.sql'), 'utf8')
    .split(/;\s*\n/).map((s) => s.replace(/--[^\n]*/g, '').trim()).filter(Boolean);
  for (const query of statements) await ch.command({ query });

  if ((await count(ch, 'readings')) === 0) {
    const files = fs.readdirSync(dataDir).filter((f) => /^readings_\d+\.parquet$/.test(f)).sort();
    for (const f of files) {
      await ch.insert({ table: 'readings', values: fs.createReadStream(path.join(dataDir, f)), format: 'Parquet' });
      console.log(`clickhouse: loaded ${f}`);
    }
  }
  if ((await count(ch, 'live_replay')) === 0) {
    await ch.insert({ table: 'live_replay', values: fs.createReadStream(path.join(dataDir, 'live_replay.parquet')), format: 'Parquet' });
  }
  if ((await count(ch, 'vehicles')) === 0) {
    await ch.insert({
      table: 'vehicles',
      format: 'JSONEachRow',
      values: vehicles.map((v) => ({
        veh_id: v.veh_id, name: v.name, powertrain: v.powertrain || '', vehicle_class: v.vehicle_class || '',
        engine: v.engine || '', weight_lb: v.weight_lb || 0,
      })),
    });
  }
  console.log(`clickhouse: ${await count(ch, 'readings')} readings, ${await count(ch, 'live_replay')} live rows, ${await count(ch, 'vehicles')} vehicles`);
  await ch.close();
}

const vehicles = readVehiclesCsv();
await setupPostgres(vehicles);
await setupClickHouse(vehicles);
