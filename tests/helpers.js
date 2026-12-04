// Fake databases for API tests: they answer by matching the SQL text
export function fakeClickHouse(handlers) {
  const calls = [];
  return {
    calls,
    ping: async () => ({ success: true }),
    query: async ({ query, query_params, clickhouse_settings }) => {
      calls.push({ query, query_params, clickhouse_settings });
      const handler = handlers.find(([pattern]) => pattern.test(query));
      const rows = handler ? handler[1](query_params) : [];
      return { json: async () => rows, response_headers: { 'x-clickhouse-summary': JSON.stringify({ read_rows: '10' }) } };
    },
  };
}

export function fakePostgres(state = {}) {
  const rules = state.rules || [
    { key: 'harsh_braking', label: 'Harsh braking', threshold: 3, unit: 'hard stops per trip', enabled: true },
    { key: 'idling', label: 'Long idling', threshold: 600, unit: 'seconds idle per trip', enabled: true },
    { key: 'speeding', label: 'Speeding', threshold: 120, unit: 'km/h', enabled: true },
  ];
  const acks = state.acks || [];
  const vehicles = state.vehicles || [{ veh_id: 8, name: 'Unit 008', powertrain: 'ICE', vehicle_class: 'Car' }];
  const queries = [];
  return {
    queries,
    query: async (sql, params = []) => {
      queries.push({ sql, params });
      if (/FROM vehicles/.test(sql)) return { rows: vehicles };
      if (/FROM alert_rules/.test(sql)) return { rows: rules };
      if (/FROM alert_acks/.test(sql)) return { rows: acks };
      if (/UPDATE alert_rules/.test(sql)) {
        const r = rules.find((x) => x.key === params[0]);
        if (params[1] != null) r.threshold = params[1];
        if (params[2] != null) r.enabled = params[2];
        return { rows: [r] };
      }
      if (/INSERT INTO alert_acks/.test(sql) && Array.isArray(params[0])) {
        params[0].forEach((v, i) => acks.push({ veh_id: v, trip: params[1][i], rule_key: params[2][i], note: params[3] }));
        return { rows: [] };
      }
      if (/INSERT INTO alert_acks/.test(sql)) { acks.push({ veh_id: params[0], trip: params[1], rule_key: params[2], note: params[3] }); return { rows: [] }; }
      return { rows: [{ '?column?': 1 }] };
    },
  };
}
