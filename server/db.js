// Connections to the two databases.
//   ClickHouse -> millions of sensor readings (fast analytics)
//   PostgreSQL -> vehicles, alert rules and acknowledged alerts (things people edit)
import { createClient } from '@clickhouse/client';
import pg from 'pg';

export function createClickHouse(env = process.env) {
  return createClient({
    url: (env.CLICKHOUSE_URL || 'http://localhost:8123').trim(),
    username: (env.CLICKHOUSE_USER || 'default').trim(),
    password: (env.CLICKHOUSE_PASSWORD || '').trim(), // pasted values often carry a stray space
    database: env.CLICKHOUSE_DB || 'fleetpulse',
    request_timeout: 60_000,
    clickhouse_settings: {
      output_format_json_quote_64bit_integers: 0, // numbers as numbers, not strings
      date_time_output_format: 'iso',             // 2017-11-01T14:04:46.663Z
    },
  });
}

export function createPostgres(env = process.env) {
  const url = env.DATABASE_URL || 'postgres://postgres@localhost:5432/fleetpulse';
  const isLocal = /localhost|127\.0\.0\.1/.test(url);
  return new pg.Pool({
    connectionString: url,
    ssl: isLocal ? false : { rejectUnauthorized: false },
    max: 3, // serverless functions should keep the pool small
  });
}

// Small helper: run a ClickHouse query with named parameters and get plain rows back.
// Parameters are sent separately from the SQL text ({name:Type} placeholders),
// so user input can never change the query itself.
export async function chQuery(ch, query, params = {}, settings = {}) {
  const result = await ch.query({
    query,
    query_params: params,
    format: 'JSONEachRow',
    clickhouse_settings: settings,
  });
  return result.json();
}
