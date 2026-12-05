// Each page names itself in the browser tab ("Alerts · 479 open — FleetPulse")
// and in the top bar ("FleetPulse / Alerts").
import { useEffect, useSyncExternalStore } from 'react';
import { createStore } from './store.js';

const store = createStore({ name: '', detail: '' });
export const usePageName = () => useSyncExternalStore(store.subscribe, store.get, store.get);

export function useTitle(title, { name, detail, enabled = true } = {}) {
  const [first, ...rest] = (title || '').split(' · ');
  const crumb = name ?? first;
  const extra = detail ?? rest.join(' · ');
  useEffect(() => {
    if (enabled) document.title = title ? `${title} — FleetPulse` : 'FleetPulse';
  }, [title, enabled]);
  useEffect(() => {
    if (enabled) store.set({ name: crumb, detail: extra });
  }, [crumb, extra, enabled]);
}
