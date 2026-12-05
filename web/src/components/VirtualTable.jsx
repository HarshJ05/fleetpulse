// A sortable table that only renders the rows on screen, so 6,600+ trips scroll smoothly.
// On narrow screens each row becomes a stacked card, so nothing overflows sideways.
import { useMemo, useRef, useSyncExternalStore } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ArrowDown, ArrowUp } from 'lucide-react';

const ROW_H = 36;
const CARD_H = 112;
const NARROW = '(max-width: 900px)';

function useNarrow() {
  return useSyncExternalStore(
    (cb) => { const m = window.matchMedia(NARROW); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); },
    () => window.matchMedia(NARROW).matches,
    () => false,
  );
}

// Clicks and keys that start on a button, link or field inside the row belong to that control,
// not to the row: pressing Enter on "Acknowledge" must never open the trip.
const fromControl = (e) => e.target !== e.currentTarget && e.target.closest('button, a, input, select, textarea, label, form');

export default function VirtualTable({ columns, rows, onRowClick, onRowKey, height = 560, initialSort, rowLabel, cardTitle }) {
  // Sort lives in the URL (?sort=km:desc), so it survives opening a row and pressing Back
  const [params, setParams] = useSearchParams();
  const fallback = initialSort || { key: columns[0].key, dir: 'desc' };
  const [urlKey, urlDir] = (params.get('sort') || '').split(':');
  const sort = columns.some((c) => c.key === urlKey) ? { key: urlKey, dir: urlDir === 'asc' ? 'asc' : 'desc' } : fallback;
  const setSort = (next) => {
    const value = typeof next === 'function' ? next(sort) : next;
    const p = new URLSearchParams(params);
    if (value.key === fallback.key && value.dir === fallback.dir) p.delete('sort'); else p.set('sort', `${value.key}:${value.dir}`);
    setParams(p, { replace: true });
  };
  const narrow = useNarrow();
  const sortKey = sort.key;
  const sortDir = sort.dir;
  const sorted = useMemo(() => {
    const col = columns.find((c) => c.key === sortKey);
    const get = col?.sortValue || ((r) => r[sortKey]);
    return [...rows].sort((a, b) => {
      const x = get(a); const y = get(b);
      return (x > y ? 1 : x < y ? -1 : 0) * (sortDir === 'asc' ? 1 : -1);
    });
  }, [rows, sortKey, sortDir, columns]);

  const parentRef = useRef(null);
  const virtualizer = useVirtualizer({
    count: sorted.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => (narrow ? CARD_H : ROW_H),
    overscan: 12,
  });
  const template = columns.map((c) => c.width || '1fr').join(' ');
  const toggle = (key) => setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'desc' }));

  const rowProps = (row) => (onRowClick ? {
    tabIndex: 0,
    onClick: (e) => { if (!fromControl(e)) onRowClick(row); },
    onKeyDown: (e) => {
      if (e.target !== e.currentTarget) return;
      if (onRowKey?.(e, row)) { e.preventDefault(); return; }
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onRowClick(row); }
    },
  } : {});

  return (
    <div className="vt" role="table" aria-rowcount={sorted.length} aria-label={rowLabel}>
      {narrow ? (
        <div className="vt-sort">
          <label htmlFor={`sort-${rowLabel}`} className="small muted">Sort by</label>
          <select id={`sort-${rowLabel}`} className="select" value={`${sort.key}:${sort.dir}`}
            onChange={(e) => { const [key, dir] = e.target.value.split(':'); setSort({ key, dir }); }}>
            {columns.filter((c) => c.sortable !== false).flatMap((c) => [
              <option key={`${c.key}d`} value={`${c.key}:desc`}>{c.label} ↓</option>,
              <option key={`${c.key}a`} value={`${c.key}:asc`}>{c.label} ↑</option>,
            ])}
          </select>
        </div>
      ) : (
        <div className="vt-head" role="row" style={{ gridTemplateColumns: template }}>
          {columns.map((c) => (
            <div key={c.key} role="columnheader" className={c.align === 'right' ? 'r' : undefined} aria-sort={sort.key === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
              {c.sortable === false ? c.label : (
                <button type="button" onClick={() => toggle(c.key)}>
                  {c.label}
                  {sort.key === c.key && (sort.dir === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      <div ref={parentRef} className="vt-body" style={{ height }}>
        {sorted.length === 0 && <div className="empty">No rows match these filters.</div>}
        <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
          {virtualizer.getVirtualItems().map((item) => {
            const row = sorted[item.index];
            if (narrow) {
              return (
                <div key={item.key} data-index={item.index} ref={virtualizer.measureElement} role="row"
                  className={`vt-card${onRowClick ? ' clickable' : ''}`} style={{ transform: `translateY(${item.start}px)` }} {...rowProps(row)}>
                  {cardTitle && <div className="vt-card-title">{cardTitle(row)}</div>}
                  <dl>
                    {columns.filter((c) => !c.hideInCard).map((c) => (
                      <div key={c.key} className={c.wideInCard ? 'wide' : undefined}>
                        {!c.noCardLabel && <dt>{c.label}</dt>}
                        <dd className={c.align === 'right' || c.num ? 'num' : undefined}>{c.render ? c.render(row) : row[c.key]}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              );
            }
            return (
              <div key={item.key} role="row" className={`vt-row${onRowClick ? ' clickable' : ''}`}
                style={{ gridTemplateColumns: template, transform: `translateY(${item.start}px)`, height: ROW_H }} {...rowProps(row)}>
                {columns.map((c) => (
                  <div key={c.key} role="cell" className={c.align === 'right' ? 'r num' : c.num ? 'num' : undefined}>
                    {c.render ? c.render(row) : row[c.key]}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </div>
      <div className="vt-foot small muted">{sorted.length.toLocaleString('en-US')} rows</div>
    </div>
  );
}
