// Checks SQL written by the AI before it is allowed to run.
// Layer 1 (here): only one SELECT, only approved tables, no dangerous functions, always a LIMIT.
// Layer 2 (in ask.js): ClickHouse itself runs the query in read-only mode with time and row limits.

export const ALLOWED_TABLES = ['readings', 'trip_summary', 'fleet_daily', 'vehicles'];
export const MAX_ROWS = 200;

const FORBIDDEN_WORDS = [
  'insert', 'update', 'delete', 'drop', 'alter', 'create', 'truncate', 'rename',
  'attach', 'detach', 'optimize', 'grant', 'revoke', 'kill', 'system', 'set',
  'outfile', 'format', 'settings', 'exchange', 'move',
];

// Table functions that can read files, other servers or run programs.
const FORBIDDEN_FUNCTIONS = [
  'url', 'file', 's3', 's3cluster', 'hdfs', 'remote', 'remotesecure', 'cluster',
  'clusterallreplicas', 'mysql', 'postgresql', 'mongodb', 'redis', 'jdbc', 'odbc',
  'executable', 'input', 'dictionary', 'merge', 'numbers', 'generaterandom',
  'azureblobstorage', 'iceberg', 'deltalake', 'hudi', 'sqlite', 'gcs',
];

export class SqlRejected extends Error {}

export function guardSql(raw) {
  if (typeof raw !== 'string' || !raw.trim()) throw new SqlRejected('Empty query');

  // Remove comments, then a single trailing semicolon
  let sql = raw.replace(/--[^\n]*/g, ' ').replace(/\/\*[\s\S]*?\*\//g, ' ').trim();
  sql = sql.replace(/;\s*$/, '').trim();

  if (sql.length > 4000) throw new SqlRejected('Query is too long');
  if (sql.includes(';')) throw new SqlRejected('Only one statement is allowed');

  // Look at the query with string literals blanked out, so words inside quotes don't count
  const code = sql.replace(/'(?:[^'\\]|\\.)*'/g, "''").toLowerCase();

  if (!/^(select|with)\b/.test(code)) throw new SqlRejected('Only SELECT queries are allowed');

  for (const word of FORBIDDEN_WORDS) {
    if (new RegExp(`\\b${word}\\b`).test(code)) throw new SqlRejected(`"${word.toUpperCase()}" is not allowed`);
  }
  for (const fn of FORBIDDEN_FUNCTIONS) {
    if (new RegExp(`\\b${fn}\\s*\\(`).test(code)) throw new SqlRejected(`Function ${fn}() is not allowed`);
  }
  if (/[`"]/.test(code)) throw new SqlRejected('Quoted identifiers are not allowed');
  if (/\b(system|information_schema)\s*\./.test(code)) throw new SqlRejected('System tables are not allowed');

  // Names defined in WITH ... AS ( ... ) are allowed as table names too
  const cteNames = [...code.matchAll(/(?:\bwith|,)\s*([a-z_][a-z0-9_]*)\s+as\s*\(/g)].map((m) => m[1]);

  // Every table after FROM or JOIN must be approved (sub-queries start with "(" and are checked separately)
  const tables = [...code.matchAll(/\b(?:from|join)\s+([a-z_][a-z0-9_.]*)/g)].map((m) => m[1]);
  if (tables.length === 0) throw new SqlRejected('The query must read from a table');
  for (const t of tables) {
    if (t.includes('.')) throw new SqlRejected(`Database prefixes are not allowed (${t})`);
    if (!ALLOWED_TABLES.includes(t) && !cteNames.includes(t)) {
      throw new SqlRejected(`Table "${t}" is not allowed. Allowed: ${ALLOWED_TABLES.join(', ')}`);
    }
  }

  // Always cap the number of rows, whatever LIMIT the AI wrote
  return `SELECT * FROM (\n${sql}\n) LIMIT ${MAX_ROWS}`;
}

// ClickHouse settings applied to every AI query (layer 2)
export const AI_QUERY_SETTINGS = {
  readonly: '2',               // read-only: any write or schema change is refused by the database
  max_execution_time: 10,      // seconds
  max_result_rows: '1000',
  max_rows_to_read: '50000000',
  max_memory_usage: '2000000000',
};
