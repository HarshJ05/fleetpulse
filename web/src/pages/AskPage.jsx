import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { SendHorizontal, ShieldCheck } from 'lucide-react';
import { api } from '../api.js';
import { BarSeries, LineSeries } from '../components/Charts.jsx';
import { fmt } from '../format.js';

function ResultChart({ r }) {
  const { type, x, y } = r.chart || {};
  if (!r.rows.length || !x || !y || !(x in r.rows[0]) || !(y in r.rows[0])) return null;
  if (type === 'line') return <LineSeries data={r.rows} x={x} series={[{ key: y, name: y, color: '#24557f' }]} height={220} />;
  if (type === 'bar') {
    const vertical = r.rows.length <= 12 && typeof r.rows[0][x] === 'string';
    return <BarSeries data={r.rows} x={x} y={y} name={y} layout={vertical ? 'vertical' : 'horizontal'} height={vertical ? Math.max(160, r.rows.length * 30) : 220} />;
  }
  return null;
}

function Answer({ r }) {
  return (
    <article className="panel answer">
      <div className="panel-head">
        <div>
          <h2>{r.question}</h2>
          {r.summary && <p className="small muted">{r.summary}</p>}
        </div>
        <span className="badge plain">{r.mode === 'ai' ? `AI · ${r.model}` : 'Demo mode'}</span>
      </div>
      {r.error ? (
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
              <thead><tr>{r.columns.map((c) => <th key={c} className={typeof r.rows[0]?.[c] === 'number' ? 'r' : undefined}>{c}</th>)}</tr></thead>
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
    onSuccess: (r, q) => setAnswers((a) => [{ ...r, question: r.question || q, id: Date.now() }, ...a]),
    onError: (e, q) => setAnswers((a) => [{ question: q, error: e.message, mode: examples.data?.mode, id: Date.now() }, ...a]),
  });
  const submit = (q) => { const text = q.trim(); if (text.length >= 3 && !ask.isPending) { ask.mutate(text); setQuestion(''); } };

  return (
    <div className="page" style={{ maxWidth: 1100 }}>
      <div className="page-head">
        <div>
          <h1>Ask your fleet</h1>
          <p>Ask a question in plain English. The AI writes the SQL, a safety check blocks anything that isn't a read-only query on approved tables, and ClickHouse runs it.</p>
        </div>
        {examples.data && <span className="badge plain">{examples.data.mode === 'ai' ? 'AI connected' : 'Demo mode: example questions only'}</span>}
      </div>
      <form className="panel ask-box" onSubmit={(e) => { e.preventDefault(); submit(question); }}>
        <label className="sr-only" htmlFor="ask">Your question</label>
        <input id="ask" className="input" name="question" placeholder="e.g. Which 10 vehicles drove the most kilometres?" value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={300} autoComplete="off" />
        <button type="submit" className="btn primary" disabled={ask.isPending || question.trim().length < 3}>
          {ask.isPending ? 'Thinking…' : <>Ask <SendHorizontal size={15} /></>}
        </button>
      </form>
      <div className="chips" aria-label="Example questions">
        {(examples.data?.examples || []).map((q) => (
          <button key={q} type="button" className="chip" onClick={() => submit(q)} disabled={ask.isPending}>{q}</button>
        ))}
      </div>
      <div aria-live="polite" className="sr-only">{ask.isPending ? 'Running your question…' : answers[0] ? `Answer ready: ${answers[0].rows?.length ?? 0} rows` : ''}</div>
      {ask.isPending && <div className="panel"><div className="panel-body"><div className="skeleton" style={{ height: 200 }} /></div></div>}
      {answers.map((r) => <Answer key={r.id} r={r} />)}
      {answers.length === 0 && !ask.isPending && <div className="empty">Pick an example above to see the whole path: question → SQL → safety check → result.</div>}
    </div>
  );
}
