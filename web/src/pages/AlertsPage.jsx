import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, SlidersHorizontal, Undo2 } from 'lucide-react';
import { api, useAlerts, useRules } from '../api.js';
import VirtualTable from '../components/VirtualTable.jsx';
import ErrorBox from '../components/ErrorBox.jsx';
import { alertValue, fmt, fmtDateTime, RULE_TONE } from '../format.js';

// Idling is stored in seconds but people think in minutes, so the form shows minutes
const RULE_UI = {
  speeding: { unit: 'km/h top speed', toForm: (v) => v, toApi: (v) => v },
  idling: { unit: 'minutes idle in one trip', toForm: (v) => v / 60, toApi: (v) => v * 60 },
  harsh_braking: { unit: 'harsh brakes in one trip', toForm: (v) => v, toApi: (v) => v },
};

function RuleRow({ rule }) {
  const qc = useQueryClient();
  const ui = RULE_UI[rule.key];
  const [value, setValue] = useState(String(ui.toForm(rule.threshold)));
  const save = useMutation({
    mutationFn: (body) => api(`/rules/${rule.key}`, { method: 'PUT', body: JSON.stringify(body) }),
    onSuccess: () => { qc.invalidateQueries(); },
  });
  const changed = Number(value) !== ui.toForm(rule.threshold);
  const valid = Number(value) > 0 && ui.toApi(Number(value)) <= 10000;
  return (
    <tr>
      <td><span className={`badge ${RULE_TONE[rule.key]}`}>{rule.label}</span></td>
      <td>
        <form style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }} onSubmit={(e) => { e.preventDefault(); if (valid) save.mutate({ threshold: ui.toApi(Number(value)) }); }}>
          <label className="sr-only" htmlFor={`rule-${rule.key}`}>{rule.label} threshold</label>
          <span className="small muted">over</span>
          <input id={`rule-${rule.key}`} name={`rule-${rule.key}`} className="input num" type="number" min={1} step="any" value={value} onChange={(e) => setValue(e.target.value)} style={{ width: 80 }} aria-invalid={!valid} />
          <span className="small muted">{ui.unit}</span>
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

export function AckControl({ alert, onDone }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const body = { veh_id: alert.veh_id, trip: alert.trip, rule_key: alert.rule_key };
  const ack = useMutation({
    mutationFn: (method) => api('/alerts/ack', { method, body: JSON.stringify(method === 'POST' ? { ...body, note: note || undefined } : body) }),
    onSuccess: (_d, method) => {
      setOpen(false);
      onDone?.(
        method === 'POST' ? `${alert.name} · ${alert.rule_label} acknowledged` : `${alert.name} · ${alert.rule_label} reopened`,
        method === 'POST'
          ? () => api('/alerts/ack', { method: 'DELETE', body: JSON.stringify(body) }).then(() => qc.invalidateQueries({ queryKey: ['alerts'] }))
          : null,
      );
      qc.invalidateQueries({ queryKey: ['alerts'] });
    },
  });
  if (alert.acknowledged) {
    return (
      <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
        <span className="badge run" title={alert.note || ''}><Check size={12} /> Acknowledged</span>
        <button type="button" className="btn ghost" style={{ height: 26 }} onClick={() => ack.mutate('DELETE')} aria-label={`Reopen ${alert.rule_label} alert for ${alert.name}`}><Undo2 size={14} /></button>
      </span>
    );
  }
  if (!open) {
    return <button type="button" className="btn" style={{ height: 26 }} onClick={() => setOpen(true)}>Acknowledge</button>;
  }
  return (
    <form style={{ display: 'flex', gap: 4 }} onSubmit={(e) => { e.preventDefault(); ack.mutate('POST'); }}>
      <label className="sr-only" htmlFor={`note-${alert.id}`}>Note</label>
      <input id={`note-${alert.id}`} name="note" autoComplete="off" autoFocus className="input" style={{ height: 26, width: 150 }} placeholder="Note (optional)…" maxLength={280} value={note} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }} />
      <button type="submit" className="btn primary" style={{ height: 26 }} disabled={ack.isPending}>{ack.isPending ? 'Saving…' : 'Save'}</button>
    </form>
  );
}

export function Toast({ toast, onClose }) {
  if (!toast) return null;
  return (
    <div className="toast" role="status">
      <Check size={15} color="var(--run)" aria-hidden="true" /> <span>{toast.text}</span>
      {toast.undo && <button type="button" className="btn ghost" onClick={() => { toast.undo(); onClose(); }}>Undo</button>}
      <button type="button" className="btn ghost" onClick={onClose} aria-label="Dismiss">×</button>
    </div>
  );
}

export function useToast() {
  const [toast, setToast] = useState(null);
  const [timer, setTimer] = useState(null);
  const notify = (text, undo) => {
    if (timer) window.clearTimeout(timer);
    setToast({ text, undo });
    setTimer(window.setTimeout(() => setToast(null), 6000));
  };
  return { toast, notify, close: () => setToast(null) };
}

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
  const { data, isLoading, isError, error, refetch } = useAlerts(status);
  const rules = useRules();
  const navigate = useNavigate();
  const { toast, notify, close } = useToast();
  const rows = useMemo(() => (data?.alerts || []).filter((a) => rule === 'all' || a.rule_key === rule), [data, rule]);

  const columns = [
    { key: 'started_at', label: 'Trip started (UTC)', width: '150px', render: (r) => fmtDateTime(r.started_at), num: true },
    { key: 'rule_key', label: 'Rule', width: '130px', render: (r) => <span className={`badge ${RULE_TONE[r.rule_key]}`}>{r.rule_label}</span>, hideInCard: true },
    { key: 'name', label: 'Vehicle', width: '100px', sortValue: (r) => r.veh_id, hideInCard: true },
    { key: 'value', label: 'Measured', width: '150px', align: 'right', render: alertValue },
    { key: 'km', label: 'Trip', width: '90px', align: 'right', render: (r) => `${fmt(r.km, 1)} km` },
    { key: 'acknowledged', label: 'Status', width: 'minmax(260px, 1fr)', sortValue: (r) => Number(r.acknowledged), render: (r) => <AckControl alert={r} onDone={notify} />, wideInCard: true },
  ];

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Alerts</h1>
          <p>Trips that broke a rule. Open a row to replay the trip, or acknowledge it with a note.</p>
        </div>
      </div>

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
        </div>
        {isError && <div className="panel-body"><ErrorBox what="alerts" error={error} onRetry={refetch} /></div>}
        {isLoading ? <div className="panel-body"><div className="skeleton" style={{ height: 420 }} /></div> : !isError && (
          rows.length === 0 ? (
            <div className="empty">
              <b>{status === 'acknowledged' ? 'No acknowledged alerts yet' : 'No alerts match'}</b>
              <span className="small">{status === 'acknowledged' ? 'Acknowledge an open alert and it moves here.' : 'Try another rule, or change a threshold in the rules below.'}</span>
              {status !== 'open' && <button type="button" className="btn" onClick={() => setStatus('open')}>Show open alerts</button>}
            </div>
          ) : (
            <VirtualTable columns={columns} rows={rows} rowLabel="Alerts" initialSort={{ key: 'started_at', dir: 'desc' }} height="calc(100vh - 300px)"
              onRowClick={(r) => navigate(`/trips/${r.veh_id}/${r.trip}?alert=${r.rule_key}`)}
              cardTitle={(r) => <><span className={`badge ${RULE_TONE[r.rule_key]}`}>{r.rule_label}</span> {r.name}</>} />
          )
        )}
      </section>

      <details className="panel rules">
        <summary className="panel-head">
          <h2><SlidersHorizontal size={15} aria-hidden="true" /> Alert rules ({rules.data ? rules.data.rules.filter((r) => r.enabled).length : '…'} on)</h2>
          <span className="small muted">Changing a rule recalculates every alert at once</span>
        </summary>
        <table className="table">
          <tbody>{rules.data?.rules.map((r) => <RuleRow key={`${r.key}-${r.updated_at}`} rule={r} />)}</tbody>
        </table>
      </details>

      <Toast toast={toast} onClose={close} />
    </div>
  );
}
