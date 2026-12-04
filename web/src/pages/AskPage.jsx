import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { CornerDownLeft, ShieldCheck } from 'lucide-react';
import { api } from '../api.js';
import { BarSeries, LineSeries } from '../components/Charts.jsx';
import { fmt } from '../format.js';

// SQL column names -> readable headers: "idle_hours" -> "Idle (h)", "litres_per_100km" -> "L / 100 km"
const UNITS = [[/_km$/, ' (km)', 'km'], [/_hours$/, ' (h)', 'hours'], [/_minutes$/, ' (min)', 'minutes'], [/_kmh$/, ' (km/h)', 'kmh'], [/_l$/, ' (L)', 'l']];
export function humanize(col) {
  if (col === 'litres_per_100km') return 'L / 100 km';
  if (col === 'km') return 'Distance (km)';
  let unit = '';
  let base = col;
  for (const [re, label] of UNITS) if (re.test(base)) { unit = label; base = base.replace(re, ''); break; }
  base = base.replace(/_/g, ' ');
  return base.charAt(0).toUpperCase() + base.slice(1) + unit;
}

function ResultChart({ r }) {
  const { type, x, y } = r.chart || {};
  if (!r.rows.length || !x || !y || !(x in r.rows[0]) || !(y in r.rows[0])) return null;
  if (type === 'line') return <LineSeries data={r.rows} x={x} series={[{ key: y, name: humanize(y), color: '#24557f' }]} height={220} />;
  if (type === 'bar') {
    const vertical = r.rows.length <= 12 && typeof r.rows[0][x] === 'string';
    return <BarSeries data={r.rows} x={x} y={y} name={humanize(y)} layout={vertical ? 'vertical' : 'horizontal'} height={vertical ? Math.max(160, r.rows.length * 30) : 220} />;
  }
  return null;
}

function Answer({ r, onRun }) {
  const mismatch = r.mode === 'demo' && r.question && r.question.toLowerCase() !== r.asked.toLowerCase();
  return (
    <article className="panel answer">
      <div className="panel-head">
        <div>
          <h2>{r.asked}</h2>
          {!mismatch && r.summary && <p className="small muted">{r.summary}</p>}
        </div>
        <span className="small muted num">{r.mode === 'ai' ? r.model : 'demo'}</span>
      </div>
      {mismatch ? (
        <div className="panel-body" style={{ display: 'grid', gap: 10, justifyItems: 'start' }}>
          <p className="small">Demo mode can only answer the listed questions. The closest one is “{r.question}”.</p>
          <button type="button" className="btn" onClick={() => onRun(r.question)}>Run that question</button>
        </div>
      ) : r.error ? (
        <div className="panel-body" style={{ display: 'grid', gap: 10 }}>
          <div className="error-box">{r.error}</div>
          {r.sql && <pre className="sql">{r.sql}</pre>}
          {r.suggestions && <p className="small muted">Try: {r.suggestions.join(' · ')}</p>}
        </div>
      ) : (
        <div className="panel-body" style={{ display: 'grid', gap: 14 }}>
          <ResultChart r={r} />
          <div style={{ maxHeight: 260, overflow: 'auto', border: '1px solid var(--line)', borderRadius: 6 }}>
            <table className="table">
              <thead><tr>{r.columns.map((c) => <th key={c} className={typeof r.rows[0]?.[c] === 'number' ? 'r' : undefined}>{humanize(c)}</th>)}</tr></thead>
              <tbody>
                {r.rows.slice(0, 100).map((row, i) => (
                  <tr key={i}>{r.columns.map((c) => <td key={c} className={typeof row[c] === 'number' ? 'r num' : undefined}>{typeof row[c] === 'number' ? fmt(row[c], 2) : String(row[c])}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
          <details>
            <summary className="small" style={{ cursor: 'pointer', color: 'var(--ink-2)', display: 'inline-flex', gap: 6, alignItems: 'center' }}>
              <ShieldCheck size={14} color="var(--run)" /> SQL that ran (checked: read-only, approved tables, max 200 rows) · <span className="num">{r.ms} ms</span> · {fmt(r.rows.length)} rows
            </summary>
            <pre className="sql" style={{ marginTop: 8 }}>{r.sql}</pre>
          </details>
        </div>
      )}
    </article>
  );
}

export default function AskPage() {
  const [question, setQuestion] = useState('');
  const [answers, setAnswers] = useState([]);
  const examples = useQuery({ queryKey: ['examples'], queryFn: () => api('/ask/examples'), staleTime: Infinity });
  const ask = useMutation({
    mutationFn: (q) => api('/ask', { method: 'POST', body: JSON.stringify({ question: q }) }),
    onSuccess: (r, q) => setAnswers((a) => [{ ...r, asked: q, id: Date.now() }, ...a]),
    onError: (e, q) => setAnswers((a) => [{ asked: q, error: e.message, mode: examples.data?.mode, id: Date.now() }, ...a]),
  });
  const submit = (q) => { const text = q.trim(); if (text.length >= 3 && !ask.isPending) { ask.mutate(text); } };

  const demo = examples.data?.mode === 'demo';
  return (
    <div className="page" style={{ maxWidth: 1100 }}>
      <div className="page-head">
        <div>
          <h1>Ask your fleet</h1>
          <p>Ask in plain English. The question becomes SQL, a safety check allows only read-only queries on the fleet tables, and the answer comes back as a chart and a table.</p>
        </div>
      </div>
      <div className="ask-layout">
        <div className="ask-main">
          <form className="query-bar" onSubmit={(e) => { e.preventDefault(); submit(question); }}>
            <label className="sr-only" htmlFor="ask">Your question</label>
            <span className="prompt num" aria-hidden="true">?</span>
            <input id="ask" name="question" placeholder={demo ? 'Demo mode: choose a question from the list' : 'Which 10 vehicles drove the most kilometres?'} value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={300} autoComplete="off" spellCheck={false} />
            <button type="submit" className="btn primary" disabled={ask.isPending || question.trim().length < 3}>
              {ask.isPending ? 'Running…' : <>Run <CornerDownLeft size={14} aria-hidden="true" /></>}
            </button>
          </form>
          <div aria-live="polite" className="sr-only">{ask.isPending ? 'Running your question…' : answers[0] ? `Answer ready: ${answers[0].rows?.length ?? 0} rows` : ''}</div>
          {ask.isPending && <div className="panel"><div className="panel-body"><div className="skeleton" style={{ height: 200 }} /></div></div>}
          {answers.map((r) => <Answer key={r.id} r={r} onRun={(q) => { setQuestion(q); submit(q); }} />)}
          {answers.length === 0 && !ask.isPending && <div className="empty">Pick a question from the list, or type your own, to see the whole path: question → SQL → safety check → result.</div>}
        </div>
        <aside className="panel ask-examples" aria-label="Example questions">
          <div className="panel-head"><h2>Questions to try</h2></div>
          <ol>
            {(examples.data?.examples || []).map((q) => (
              <li key={q}><button type="button" onClick={() => submit(q)} disabled={ask.isPending}>{q}</button></li>
            ))}
          </ol>
          {demo && <p className="panel-body small muted">Demo mode: no AI key is set, so only these questions can be answered.</p>}
        </aside>
      </div>
    </div>
  );
}
