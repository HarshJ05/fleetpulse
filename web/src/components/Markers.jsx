// One set of vehicle symbols for the map, its legend and the lists, so a shape means the same
// thing everywhere: square = driving, round = idling, outlined square = parked,
// diamond with a ring = breaking a rule now, plain diamond = broke one earlier on this trip.
const SHAPES = {
  driving: '<rect x="3.5" y="3.5" width="11" height="11" rx="1" fill="var(--run)" stroke="var(--marker-edge)" stroke-width="2"/>',
  idling: '<circle cx="9" cy="9" r="6" fill="var(--call)" stroke="var(--call-edge)" stroke-width="1.6"/>',
  parked: '<rect x="4.5" y="4.5" width="9" height="9" rx="1" fill="var(--panel)" stroke="var(--standby-edge)" stroke-width="2"/>',
  now: '<circle cx="9" cy="9" r="8" fill="none" stroke="var(--stop)" stroke-width="1.6"/><rect x="5.2" y="5.2" width="7.6" height="7.6" fill="var(--stop)" stroke="var(--marker-edge)" stroke-width="1.4" transform="rotate(45 9 9)"/>',
  earlier: '<rect x="3.6" y="3.6" width="10.8" height="10.8" fill="var(--mark)" stroke="var(--marker-edge)" stroke-width="1.6" transform="rotate(45 9 9)"/>',
};
export const markerState = (v) => v.rule_state || v.status;

export function markerHtml(state, selected) {
  // the selected vehicle gets a steel halo around its usual symbol
  if (!selected) return `<svg class="veh-svg" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">${SHAPES[state]}</svg>`;
  return `<svg class="veh-svg selected" width="34" height="34" viewBox="-8 -8 34 34" aria-hidden="true"><circle cx="9" cy="9" r="15.5" fill="var(--select-fill)" stroke="var(--select)" stroke-width="2"/>${SHAPES[state]}</svg>`;
}

export function MarkerGlyph({ state, size = 14 }) {
  return <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true" className="glyph" dangerouslySetInnerHTML={{ __html: SHAPES[state] }} />;
}
