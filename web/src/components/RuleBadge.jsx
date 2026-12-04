// A rule is a category, not a vehicle state, so it gets a plain badge with its own glyph.
// Signal red stays reserved for the vehicles themselves (strip, map, live list).
import { ChevronsDown, Gauge, Hourglass } from 'lucide-react';
import { RULE_LABEL } from '../format.js';

const GLYPH = { speeding: Gauge, idling: Hourglass, harsh_braking: ChevronsDown };

export default function RuleBadge({ rule, label }) {
  const Icon = GLYPH[rule];
  return (
    <span className="badge rule">
      {Icon && <Icon size={12} aria-hidden="true" />}
      {label || RULE_LABEL[rule]}
    </span>
  );
}
