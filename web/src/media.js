// Re-render when a CSS media query starts or stops matching (e.g. phone width)
import { useSyncExternalStore } from 'react';

export function useMedia(query) {
  return useSyncExternalStore(
    (cb) => { const m = window.matchMedia(query); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
