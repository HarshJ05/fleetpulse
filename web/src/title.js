// Each page names itself in the browser tab ("Alerts · 479 open — FleetPulse")
// and in the top bar ("FleetPulse / Alerts").
import { useEffect, useSyncExternalStore } from 'react';
import { createStore } from './store.js';

const store = createStore({ name: '', detail: '' });
export const usePageName = () => useSyncExternalStore(store.subscribe, store.get, store.get);

export function useTitle(title, { name, detail } = {}) {
  const [first, ...rest] = (title || '').split(' · ');
  const crumb = name ?? first;
  const extra = detail ?? rest.join(' · ');
  useEffect(() => {
    document.title = title ? `${title} — FleetPulse` : 'FleetPulse';
  }, [title]);
  useEffect(() => {
    store.set({ name: crumb, detail: extra });
  }, [crumb, extra]);
}
