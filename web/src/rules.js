// Each visitor's own alert thresholds, kept in their browser. They are sent to the API as
// query parameters, so trying a stricter rule never changes the demo for anyone else.
import { useSyncExternalStore } from 'react';

const KEY = 'fleetpulse.rules';
const listeners = new Set();

function read() {
  try { return JSON.parse(window.localStorage.getItem(KEY) || '{}'); } catch { return {}; }
}
let current = typeof window === 'undefined' ? {} : read();

export function setRuleOverride(key, value) {
  current = { ...current };
  if (value === undefined) delete current[key]; else current[key] = value;
  try { window.localStorage.setItem(KEY, JSON.stringify(current)); } catch { /* storage unavailable: keep in memory */ }
  listeners.forEach((l) => l());
}
export function resetRuleOverrides() {
  current = {};
  try { window.localStorage.removeItem(KEY); } catch { /* ignore */ }
  listeners.forEach((l) => l());
}

export const readRuleOverrides = () => current;

export function useRuleOverrides() {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => current, () => current);
}

// "speeding=110&idling=off" for the API, or "" when the visitor uses the defaults
export function overrideQuery(overrides) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(overrides)) p.set(k, String(v));
  return p.toString();
}
