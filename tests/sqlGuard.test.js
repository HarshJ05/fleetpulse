import { describe, expect, it } from 'vitest';
import { guardSql, SqlRejected, MAX_ROWS } from '../server/ai/sqlGuard.js';

const ok = (sql) => expect(() => guardSql(sql)).not.toThrow();
const blocked = (sql) => expect(() => guardSql(sql)).toThrow(SqlRejected);

describe('guardSql', () => {
  it('allows a normal SELECT and wraps it with a row limit', () => {
    const out = guardSql('SELECT veh_id, sum(distance_m) FROM fleet_daily GROUP BY veh_id');
    expect(out).toContain(`LIMIT ${MAX_ROWS}`);
    expect(out.startsWith('SELECT * FROM (')).toBe(true);
  });

  it('allows joins, sub-queries and CTEs on approved tables', () => {
    ok('SELECT v.name FROM fleet_daily d JOIN vehicles v ON v.veh_id = d.veh_id');
    ok('SELECT avg(km) FROM (SELECT veh_id, trip, sum(distance_m) AS km FROM trip_summary GROUP BY veh_id, trip)');
    ok('WITH t AS (SELECT veh_id FROM readings) SELECT count() FROM t');
    ok('select 1 from readings;');
  });

  it('ignores forbidden words inside string literals', () => {
    ok("SELECT name FROM vehicles WHERE name = 'drop table'");
  });

  it('blocks anything that is not a single SELECT', () => {
    blocked('DROP TABLE readings');
    blocked('INSERT INTO vehicles VALUES (1)');
    blocked('SELECT 1 FROM readings; DROP TABLE readings');
    blocked('ALTER TABLE readings DELETE WHERE 1');
    blocked('');
  });

  it('blocks tables that are not approved', () => {
    blocked('SELECT * FROM system.tables');
    blocked('SELECT * FROM users');
    blocked('SELECT * FROM default.readings');
    blocked('SELECT * FROM information_schema.tables');
  });

  it('blocks table functions that reach files, URLs or other servers', () => {
    blocked("SELECT * FROM url('http://evil.example/x', CSV)");
    blocked("SELECT * FROM file('/etc/passwd')");
    blocked("SELECT * FROM remote('host', db.t)");
    blocked("SELECT * FROM readings WHERE veh_id IN (SELECT * FROM s3('x'))");
  });

  it('blocks settings and output tricks', () => {
    blocked('SELECT * FROM readings SETTINGS readonly = 0');
    blocked("SELECT * FROM readings INTO OUTFILE 'x'");
    blocked('SELECT * FROM readings FORMAT CSV');
  });

  it('blocks comment-hidden statements', () => {
    blocked('SELECT 1 FROM readings /* */; DROP TABLE readings');
  });
});
