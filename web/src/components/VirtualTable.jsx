// A sortable table that only renders the rows on screen, so 6,600+ trips scroll smoothly.
import { useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ArrowDown, ArrowUp } from 'lucide-react';

const ROW_H = 36;

export default function VirtualTable({ columns, rows, onRowClick, height = 560, initialSort, rowLabel }) {
  const [sort, setSort] = useState(initialSort || { key: columns[0].key, dir: 'desc' });
  const sorted = useMemo(() => {
    const col = columns.find((c) => c.key === sort.key);
    const get = col?.sortValue || ((r) => r[sort.key]);
    const out = [...rows].sort((a, b) => {
      const x = get(a); const y = get(b);
      return (x > y ? 1 : x < y ? -1 : 0) * (sort.dir === 'asc' ? 1 : -1);
    });
    return out;
  }, [rows, sort, columns]);

  const parentRef = useRef(null);
  const virtualizer = useVirtualizer({ count: sorted.length, getScrollElement: () => parentRef.current, estimateSize: () => ROW_H, overscan: 12 });
  const template = columns.map((c) => c.width || '1fr').join(' ');

  const toggle = (key) => setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'desc' }));

  return (
    <div className="vt" role="table" aria-rowcount={sorted.length} aria-label={rowLabel}>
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
      <div ref={parentRef} className="vt-body" style={{ height }}>
        {sorted.length === 0 && <div className="empty">No rows match these filters.</div>}
        <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
          {virtualizer.getVirtualItems().map((item) => {
            const row = sorted[item.index];
            return (
              <div
                key={item.key}
                role="row"
                tabIndex={onRowClick ? 0 : undefined}
                className={`vt-row${onRowClick ? ' clickable' : ''}`}
                style={{ gridTemplateColumns: template, transform: `translateY(${item.start}px)`, height: ROW_H }}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                onKeyDown={onRowClick ? (e) => { if (e.key === 'Enter') onRowClick(row); } : undefined}
              >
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
      <div className="vt-foot small muted">{sorted.length.toLocaleString('en-US')} rows · only the visible ones are rendered</div>
    </div>
  );
}
