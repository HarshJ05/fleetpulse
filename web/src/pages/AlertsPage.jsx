import { useDeferredValue, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronDown, Search, SlidersHorizontal, Undo2 } from 'lucide-react';
import { api, useAlerts, useRules } from '../api.js';
import VirtualTable from '../components/VirtualTable.jsx';
import ErrorBox from '../components/ErrorBox.jsx';
import { overrideQuery, resetRuleOverrides, setRuleOverride, useRuleOverrides } from '../rules.js';
import { alertValue, fmt, fmtDateTime, ruleText } from '../format.js';
import RuleBadge from '../components/RuleBadge.jsx';
import { useTitle } from '../title.js';

// Idling is stored in seconds but people think in minutes, so the form shows minutes
const RULE_UI = {
  speeding: { prefix: 'over', unit: 'km/h', toForm: (v) => v, toApi: (v) => v },
  idling: { prefix: 'over', unit: 'min idle in one trip', toForm: (v) => v / 60, toApi: (v) => Math.round(v * 60) },
  harsh_braking: { prefix: 'at least', unit: 'harsh brakes in one trip', toForm: (v) => v, toApi: (v) => Math.round(v) },
};

function RuleRow({ rule }) {
  const ui = RULE_UI[rule.key];
  const [value, setValue] = useState(String(ui.toForm(rule.threshold)));
  const n = Number(value);
  const problem = value.trim() === '' ? 'Enter a number.' : !(n > 0) ? 'Enter a number above 0.' : ui.toApi(n) > 10000 ? 'That is too high.' : null;
  const changed = !problem && ui.toApi(n) !== rule.threshold;
  return (
    <tr>
      <td><RuleBadge rule={rule.key} label={rule.label} /></td>
      <td>
        <form className="rule-form" onSubmit={(e) => { e.preventDefault(); if (!problem) setRuleOverride(rule.key, ui.toApi(n)); }}>
          <label className="small muted" htmlFor={`rule-${rule.key}`}>{ui.prefix}</label>
          <input id={`rule-${rule.key}`} name={`rule-${rule.key}`} className="input num" type="number" min={1} step="any" value={value}
            onChange={(e) => setValue(e.target.value)} style={{ width: 80 }} aria-invalid={Boolean(problem)} aria-describedby={`rule-${rule.key}-help`} />
          <span className="small muted">{ui.unit}</span>
          {changed && <button type="submit" className="btn primary">Apply</button>}
        </form>
        <div id={`rule-${rule.key}-help`} className="small" role={problem ? 'alert' : undefined} style={{ color: problem ? 'var(--stop)' : 'var(--ink-2)' }}>
          {problem || (rule.custom ? `Your setting. Default: ${ruleText(rule.key, rule.default_threshold)}.` : 'Default setting.')}
        </div>
      </td>
      <td className="r">
        <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
          <input type="checkbox" checked={rule.enabled} onChange={(e) => setRuleOverride(rule.key, e.target.checked ? undefined : 'off')} style={{ accentColor: 'var(--action)' }} />
          <span className="small">{rule.enabled ? 'On' : 'Off'}</span>
        </label>
      </td>
    </tr>
  );
}

// Same order everywhere on the site: speeding, idling, harsh braking
const RULE_ORDER = ['speeding', 'idling', 'harsh_braking'];
const FACT_LABEL = { speeding: 'speeding', idling: 'long idling', harsh_braking: 'harsh braking' };

function RulesPanel({ open, onToggle }) {
  const rules = useRules();
  const overrides = useRuleOverrides();
  const custom = Object.keys(overrides).length > 0;
  return (
    <section className="panel rules" id="rules">
      <button type="button" className="panel-head rules-toggle" aria-expanded={open} aria-controls="rules-body" onClick={onToggle}>
        <h2><SlidersHorizontal size={15} aria-hidden="true" /> Alert rules</h2>
        <span className="small muted">{custom ? 'Using your own thresholds' : 'Default thresholds'}</span>
        <ChevronDown size={16} aria-hidden="true" style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 160ms var(--ease-out)' }} />
      </button>
      {open && (
        <div id="rules-body">
          <p className="panel-body small muted" style={{ paddingBottom: 0 }}>
            Changes apply only in your browser, so you can try stricter or looser rules without changing the demo for anyone else.
          </p>
          <table className="table">
            <tbody>{[...(rules.data?.rules || [])].sort((a, b) => RULE_ORDER.indexOf(a.key) - RULE_ORDER.indexOf(b.key)).map((r) => <RuleRow key={`${r.key}-${r.threshold}-${r.enabled}`} rule={r} />)}</tbody>
          </table>
          {custom && <div className="panel-body"><button type="button" className="btn" onClick={resetRuleOverrides}>Reset to defaults</button></div>}
        </div>
      )}
    </section>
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
  const failure = ack.isError && (
    <span className="small ack-error" role="alert">Couldn't save. {/too many/i.test(ack.error.message) ? 'Too many changes, wait a minute.' : 'Try again.'}</span>
  );
  if (alert.acknowledged) {
    return (
      <span className="ack-done">
        <span className="badge run"><Check size={12} aria-hidden="true" /> Acknowledged</span>
        {alert.note && <span className="ack-note" title={alert.note}>“{alert.note}”</span>}
        <button type="button" className="btn ghost" style={{ height: 26 }} onClick={() => ack.mutate('DELETE')} aria-label={`Reopen ${alert.rule_label} alert for ${alert.name}`}><Undo2 size={14} /></button>
        {failure}
      </span>
    );
  }
  if (!open) {
    return <button type="button" className="btn quiet" onClick={() => setOpen(true)}>Acknowledge</button>;
  }
  return (
    <form style={{ display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' }} onSubmit={(e) => { e.preventDefault(); ack.mutate('POST'); }}>
      <label className="sr-only" htmlFor={`note-${alert.id}`}>Note</label>
      <input id={`note-${alert.id}`} name="note" autoComplete="off" autoFocus className="input" style={{ height: 26, width: 150 }} placeholder="Note (optional)…" maxLength={280} value={note} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }} />
      <button type="submit" className="btn primary" style={{ height: 26 }} disabled={ack.isPending}>{ack.isPending ? 'Saving…' : 'Save'}</button>
      {failure}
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

// The bulk endpoint takes up to 200 alerts per request
const BULK_MAX = 200;

export default function AlertsPage() {
  const [params, setParams] = useSearchParams();
  const openCount = useAlerts('open').data?.total;
  useTitle(openCount == null ? 'Alerts' : `Alerts · ${openCount} open`);
  const status = params.get('status') || 'open';
  const rule = params.get('rule') || 'all';
  const update = (key, value, fallback) => {
    const next = new URLSearchParams(params);
    if (value === fallback || value === '') next.delete(key); else next.set(key, value);
    setParams(next, { replace: true });
  };
  const [query, setQuery] = useState(params.get('q') || '');
  const q = useDeferredValue(query.trim().toLowerCase());
  const [rulesOpen, setRulesOpen] = useState(params.get('rules') === '1');

  // After a rule change, say what it did once the new numbers arrive: "788 open alerts (+309)"
  const openQ = useAlerts('open');
  const ruleKey = overrideQuery(useRuleOverrides());
  const [seenRules, setSeenRules] = useState(ruleKey);
  const [ruleChange, setRuleChange] = useState(null);
  const [lastTotal, setLastTotal] = useState(null);
  const settled = openQ.data && !openQ.isPlaceholderData && !openQ.isFetching;
  if (ruleKey !== seenRules) { setSeenRules(ruleKey); setRuleChange({ before: lastTotal }); }
  else if (!ruleChange && settled && openQ.data.total !== lastTotal) setLastTotal(openQ.data.total);
  const { data, isLoading, isError, error, refetch } = useAlerts(status);
  const navigate = useNavigate();
  const { toast, notify, close } = useToast();
  if (ruleChange && settled) {
    const after = openQ.data.total;
    setLastTotal(after);
    const diff = ruleChange.before == null ? '' : ` (${after - ruleChange.before >= 0 ? '+' : '−'}${Math.abs(after - ruleChange.before)})`;
    setRuleChange(null);
    notify(`Rules applied · ${fmt(after)} open alerts${diff}`);
  }
  const rows = useMemo(() => (data?.alerts || []).filter((a) => (rule === 'all' || a.rule_key === rule)
    && (!q || a.name.toLowerCase().includes(q) || String(a.trip).includes(q))), [data, rule, q]);

  // Bulk triage: tick rows (or press "a" on a focused row) and acknowledge them in one request
  const qc = useQueryClient();
  const [picked, setPicked] = useState(() => new Set());
  const [bulkNote, setBulkNote] = useState('');
  const openRows = rows.filter((r) => !r.acknowledged);
  const selected = openRows.filter((r) => picked.has(r.id));
  const keyOf = (r) => ({ veh_id: r.veh_id, trip: r.trip, rule_key: r.rule_key });
  const bulk = useMutation({
    mutationFn: ({ items, note }) => api('/alerts/ack/bulk', { method: 'POST', body: JSON.stringify({ items: items.map(keyOf), note: note || undefined }) }),
    onSuccess: (_d, { items }) => {
      setPicked(new Set());
      setBulkNote('');
      notify(items.length === 1 ? `${items[0].name} · ${items[0].rule_label} acknowledged` : `${items.length} alerts acknowledged`,
        () => api('/alerts/ack/bulk', { method: 'DELETE', body: JSON.stringify({ items: items.map(keyOf) }) }).then(() => qc.invalidateQueries({ queryKey: ['alerts'] })));
      qc.invalidateQueries({ queryKey: ['alerts'] });
    },
  });
  const togglePick = (id) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allPicked = openRows.length > 0 && selected.length === Math.min(openRows.length, BULK_MAX);

  const columns = [
    ...(status !== 'acknowledged' && openRows.length ? [{
      key: 'pick', width: '48px', sortable: false, hideInCard: true,
      label: <input type="checkbox" aria-label="Select all open alerts shown" checked={allPicked}
        ref={(el) => { if (el) el.indeterminate = selected.length > 0 && !allPicked; }}
        onChange={() => setPicked(allPicked ? new Set() : new Set(openRows.slice(0, BULK_MAX).map((r) => r.id)))} />,
      render: (r) => (r.acknowledged ? null : (
        <input type="checkbox" aria-label={`Select ${r.rule_label} alert for ${r.name}`} checked={picked.has(r.id)} onChange={() => togglePick(r.id)} />
      )),
    }] : []),
    { key: 'started_at', label: 'Trip started', width: '130px', render: (r) => fmtDateTime(r.started_at), num: true },
    { key: 'rule_key', label: 'Rule', width: '130px', render: (r) => <RuleBadge rule={r.rule_key} label={r.rule_label} />, hideInCard: true },
    { key: 'name', label: 'Vehicle', width: '110px', sortValue: (r) => r.veh_id, hideInCard: true },
    { key: 'value', label: 'Measured', width: '150px', align: 'right', render: alertValue },
    { key: 'km', label: 'Distance', width: '90px', align: 'right', render: (r) => `${fmt(r.km, 1)} km` },
    { key: 'acknowledged', label: 'Action', width: 'minmax(220px, 1fr)', noCardLabel: true, sortValue: (r) => Number(r.acknowledged), render: (r) => <AckControl alert={r} onDone={notify} />, wideInCard: true },
  ];

  return (
    <div className="page flush">
      <div className="page-head">
        <div>
          <h1>Alerts</h1>
          <p className="facts">{data ? (
            <>
              {fmt(data.total)} {status === 'all' ? '' : status} alerts:{' '}
              {RULE_ORDER.map((k, i) => (
                <span key={k}>
                  <button type="button" className="linklike" aria-pressed={rule === k} onClick={() => update('rule', rule === k ? 'all' : k, 'all')}>
                    {fmt(data.counts[k])} {FACT_LABEL[k]}
                  </button>{i < RULE_ORDER.length - 1 ? ', ' : '.'}
                </span>
              ))}
            </>
          ) : ' '}</p>
        </div>
      </div>

      <RulesPanel open={rulesOpen} onToggle={() => setRulesOpen((o) => !o)} />

      <section className="panel">
        <div className="toolbar">
          <div className="tabs" role="group" aria-label="Alert status">
            {['open', 'acknowledged', 'all'].map((s) => (
              <button key={s} type="button" aria-pressed={status === s} onClick={() => update('status', s, 'open')}>{s[0].toUpperCase() + s.slice(1)}</button>
            ))}
          </div>
          <label className="sr-only" htmlFor="rule-filter">Filter by rule</label>
          <select id="rule-filter" className="select" value={rule} onChange={(e) => update('rule', e.target.value, 'all')}>
            <option value="all">All rules</option>
            <option value="speeding">Speeding</option>
            <option value="idling">Long idling</option>
            <option value="harsh_braking">Harsh braking</option>
          </select>
          <div className="search">
            <Search size={15} aria-hidden="true" />
            <label className="sr-only" htmlFor="alert-search">Find a vehicle or trip</label>
            <input id="alert-search" name="alert-search" className="input" autoComplete="off" placeholder="Vehicle or trip…" value={query}
              onChange={(e) => { setQuery(e.target.value); update('q', e.target.value.trim(), ''); }} />
          </div>
          <span className="grow" />
        </div>
        {selected.length > 0 && (
          <form className="bulk-bar" onSubmit={(e) => { e.preventDefault(); bulk.mutate({ items: selected, note: bulkNote }); }}>
            <span><b className="num">{selected.length}</b>{selected.length < openRows.length ? <> of <span className="num">{openRows.length}</span></> : ''} selected{selected.length === BULK_MAX && openRows.length > BULK_MAX ? ` (${BULK_MAX} at a time)` : ''}</span>
            <label className="sr-only" htmlFor="bulk-note">Note for all selected</label>
            <input id="bulk-note" name="bulk-note" className="input" autoComplete="off" placeholder="One note for all (optional)…" maxLength={280} value={bulkNote} onChange={(e) => setBulkNote(e.target.value)} />
            <button type="submit" className="btn primary" disabled={bulk.isPending}>{bulk.isPending ? 'Saving…' : `Acknowledge ${selected.length}`}</button>
            <button type="button" className="btn ghost" onClick={() => setPicked(new Set())}>Clear</button>
            {bulk.isError && <span className="small ack-error" role="alert">Couldn't save. Try again.</span>}
          </form>
        )}
        {isError && <div className="panel-body"><ErrorBox what="alerts" error={error} onRetry={refetch} /></div>}
        {isLoading ? <div className="panel-body"><div className="skeleton" style={{ height: 420 }} /></div> : !isError && (
          rows.length === 0 ? (
            <div className="empty">
              <b>{status === 'acknowledged' ? 'No acknowledged alerts yet' : 'No alerts match'}</b>
              <span className="small">{status === 'acknowledged' ? 'Acknowledge an open alert and it moves here.' : 'Try another rule or vehicle, or change a threshold in the rules.'}</span>
              {status !== 'open' && <button type="button" className="btn" onClick={() => update('status', 'open', 'open')}>Show open alerts</button>}
            </div>
          ) : (
            <VirtualTable columns={columns} rows={rows} rowLabel="Alerts" initialSort={{ key: 'started_at', dir: 'desc' }} height="calc(100vh - 330px)"
              onRowKey={(e, r) => {
                if (e.key !== 'a' || r.acknowledged || bulk.isPending) return false;
                bulk.mutate({ items: [r], note: '' });
                return true;
              }}
              onRowClick={(r) => navigate(`/trips/${r.veh_id}/${r.trip}?alert=${r.rule_key}`, { state: { from: `/alerts?${params.toString()}`, label: 'Alerts' } })}
              cardTitle={(r) => <><RuleBadge rule={r.rule_key} label={r.rule_label} /> {r.name}</>} />
          )
        )}
        {rows.length > 0 && status !== 'acknowledged' && (
          <p className="table-hint small muted">
            <kbd>Tab</kbd> to a row, then <kbd>Enter</kbd> opens its trip and <kbd>A</kbd> acknowledges it. Tick rows to acknowledge several with one note.
          </p>
        )}
      </section>

      <Toast toast={toast} onClose={close} />
    </div>
  );
}
