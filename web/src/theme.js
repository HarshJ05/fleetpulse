// Light or dark theme, remembered in this browser. CSS reads [data-theme] on <html>;
// charts and map paths (SVG attributes can't read CSS variables) take colours from useColors().
import { useSyncExternalStore } from 'react';
import { createStore } from './store.js';

const KEY = 'fleetpulse.theme';
const saved = (() => { try { return localStorage.getItem(KEY); } catch { return null; } })();
const store = createStore(saved === 'dark' ? 'dark' : 'light');
const apply = (t) => { document.documentElement.dataset.theme = t; };
apply(store.get());

export function toggleTheme() {
  store.set((t) => (t === 'dark' ? 'light' : 'dark'));
  apply(store.get());
  try { localStorage.setItem(KEY, store.get()); } catch { /* storage blocked: keep it for this visit */ }
}

export const useTheme = () => useSyncExternalStore(store.subscribe, store.get, store.get);

const PALETTES = {
  light: {
    ink: '#14202b', ink2: '#4a5b6b', grid: '#e6ebef', axis: '#bfc9d2', panel: '#ffffff', line: '#d9e0e6',
    series: '#24557f', series2: '#4a5b6b', stop: '#c62828', stopInk: '#9a1c1c', call: '#f2a900', ring: '#ffffff',
  },
  dark: {
    ink: '#e3e9ee', ink2: '#9caebe', grid: '#1e2c38', axis: '#2c3d4d', panel: '#111c26', line: '#223140',
    series: '#7fb2de', series2: '#9caebe', stop: '#e04848', stopInk: '#ffb4b4', call: '#f2b01e', ring: '#0f1720',
  },
};
export const useColors = () => PALETTES[useTheme()];
