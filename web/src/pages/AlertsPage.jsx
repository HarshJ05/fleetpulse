import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Undo2 } from 'lucide-react';
import { api, useAlerts, useRules } from '../api.js';
import VirtualTable from '../components/VirtualTable.jsx';
import { alertValue, fmt, fmtDateTime, RULE_TONE } from '../format.js';

function RuleRow({ rule }) {
  const qc = useQueryClient();
  const [value, setValue] = useState(String(rule.threshold));
  const save = useMutation({
    mutationFn: (body) => api(`/rules/${rule.key}`, { method: 'PUT', body: JSON.stringify(body) }),
    onSuccess: () => { qc.invalidateQueries(); },
  });
  const changed = Number(value) !== rule.threshold;
  const valid = Number(value) >= 1 && Number(value) <= 10000;
  return (
    <tr>
      <td><span className={`badge ${RULE_TONE[rule.key]}`}>{rule.label}</span></td>
      <td>
        <form style={{ display: 'flex', gap: 6, alignItems: 'center' }} onSubmit={(e) => { e.preventDefault(); if (valid) save.mutate({ threshold: Number(value) }); }}>
          <label className="sr-only" htmlFor={`rule-${rule.key}`}>{rule.label} threshold</label>
          <input id={`rule-${rule.key}`} className="input num" type="number" min={1} max={10000} value={value} onChange={(e) => setValue(e.target.value)} style={{ width: 90 }} aria-invalid={!valid} />
          <span className="small muted">{rule.unit}</span>
          {changed && <button type="submit" className="btn primary" disabled={!valid || save.isPending}>{save.isPending ? 'Saving…' : 'Save'}</button>}
        </form>
        {save.isError && <span className="small" style={{ color: 'var(--stop)' }}>{save.error.message}</span>}
      </td>
      <td className="r">
        <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
          <input type="checkbox" checked={rule.enabled} disabled={save.isPending} onChange={(e) => save.mutate({ enabled: e.target.checked })} style={{ accentColor: 'var(--action)' }} />
          <span className="small">{rule.enabled ? 'On' : 'Off'}</span>
        </label>
      </td>
    </tr>
  );
}

function AckCell({ alert }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const body = { veh_id: alert.veh_id, trip: alert.trip, rule_key: alert.rule_key };
  const ack = useMutation({
    mutationFn: (method) => api('/alerts/ack', { method, body: JSON.stringify(method === 'POST' ? { ...body, note: note || undefined } : body) }),
    onSuccess: () => { setOpen(false); qc.invalidateQueries({ queryKey: ['alerts'] }); },
  });
  if (alert.acknowledged) {
    return (
      <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }} onClick={(e) => e.stopPropagation()}>
        <span className="badge run" title={alert.note || ''}><Check size={12} /> Acknowledged</span>
        <button type="button" className="btn ghost" style={{ height: 26 }} onClick={() => ack.mutate('DELETE')} aria-label="Reopen alert"><Undo2 size={14} /></button>
      </span>
    );
  }
  if (!open) {
    return <button type="button" className="btn" style={{ height: 26 }} onClick={(e) => { e.stopPropagation(); setOpen(true); }}>Acknowledge</button>;
  }
  return (
    <form style={{ display: 'flex', gap: 4 }} onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); ack.mutate('POST'); }}>
      <label className="sr-only" htmlFor={`note-${alert.id}`}>Note</label>
      <input id={`note-${alert.id}`} autoFocus className="input" style={{ height: 26, width: 140 }} name="note" autoComplete="off" placeholder="Note (optional)…" maxLength={280} value={note} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }} />
      <button type="submit" className="btn primary" style={{ height: 26 }} disabled={ack.isPending}>{ack.isPending ? '…' : 'Save'}</button>
    </form>
  );
}

const COLUMNS = [
  { key: 'started_at', label: 'Trip started (UTC)', width: '150px', render: (r) => fmtDateTime(r.started_at), num: true },
  { key: 'rule_key', label: 'Rule', width: '130px', render: (r) => <span className={`badge ${RULE_TONE[r.rule_key]}`}>{r.rule_label}</span> },
  { key: 'name', label: 'Vehicle', width: '100px', sortValue: (r) => r.veh_id },
  { key: 'value', label: 'Measured', width: '140px', align: 'right', render: alertValue },
  { key: 'km', label: 'Trip', width: '90px', align: 'right', render: (r) => `${fmt(r.km, 1)} km` },
  { key: 'acknowledged', label: 'Status', width: 'minmax(260px, 1fr)', sortValue: (r) => Number(r.acknowledged), render: (r) => <AckCell alert={r} /> },
];

export default function AlertsPage() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') || 'open';
  const rule = params.get('rule') || 'all';
  const update = (key, value, fallback) => {
    const next = new URLSearchParams(params);
    if (value === fallback) next.delete(key); else next.set(key, value);
    setParams(next, { replace: true });
  };
  const setStatus = (v) => update('status', v, 'open');
  const setRule = (v) => update('rule', v, 'all');
  const { data, isLoading, isError, error } = useAlerts(status);
  const rules = useRules();
  const navigate = useNavigate();
  const rows = useMemo(() => (data?.alerts || []).filter((a) => rule === 'all' || a.rule_key === rule), [data, rule]);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Alerts</h1>
          <p>Trips that broke a rule. Change a threshold and the list is recalculated from the trip data right away.</p>
        </div>
      </div>

      <section className="panel">
        <div className="panel-head"><h2>Rules</h2><span className="small muted">stored in PostgreSQL</span></div>
        <table className="table">
          <thead><tr><th>Rule</th><th>Alert when a trip goes over</th><th className="r">Active</th></tr></thead>
          <tbody>{rules.data?.rules.map((r) => <RuleRow key={`${r.key}-${r.updated_at}`} rule={r} />)}</tbody>
        </table>
      </section>

      <section className="panel">
        <div className="toolbar">
          <div className="tabs" role="group" aria-label="Alert status">
            {['open', 'acknowledged', 'all'].map((s) => (
              <button key={s} type="button" aria-pressed={status === s} onClick={() => setStatus(s)}>{s[0].toUpperCase() + s.slice(1)}</button>
            ))}
          </div>
          <label className="sr-only" htmlFor="rule-filter">Filter by rule</label>
          <select id="rule-filter" className="select" value={rule} onChange={(e) => setRule(e.target.value)}>
            <option value="all">All rules</option>
            <option value="speeding">Speeding {data ? `(${data.counts.speeding})` : ''}</option>
            <option value="idling">Long idling {data ? `(${data.counts.idling})` : ''}</option>
            <option value="harsh_braking">Harsh braking {data ? `(${data.counts.harsh_braking})` : ''}</option>
          </select>
          <span className="grow" />
          <span className="small muted">Click a row to replay the trip</span>
        </div>
        {isError && <div className="panel-body"><div className="error-box">Could not load alerts: {error.message}</div></div>}
        {isLoading ? <div className="panel-body"><div className="skeleton" style={{ height: 420 }} /></div> : (
          rows.length === 0 ? (
            <div className="empty">
              <b>{status === 'acknowledged' ? 'No acknowledged alerts yet' : 'No alerts match'}</b>
              <span className="small">{status === 'acknowledged' ? 'Acknowledge an open alert and it moves here.' : 'Try another rule, or lower a threshold above.'}</span>
              {status !== 'open' && <button type="button" className="btn" onClick={() => setStatus('open')}>Show open alerts</button>}
            </div>
          ) : (
            <VirtualTable columns={COLUMNS} rows={rows} rowLabel="Alerts" initialSort={{ key: 'started_at', dir: 'desc' }} height="calc(100vh - 420px)"
              onRowClick={(r) => navigate(`/trips/${r.veh_id}/${r.trip}`)} />
          )
        )}
      </section>
    </div>
  );
}
