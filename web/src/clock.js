// The visitor's replay clock. By default it follows the shared clock (everyone sees the same
// moment of the 60-minute loop). Pausing or changing speed makes it the visitor's own,
// and the position is sent to the server with each poll.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { createStore } from './store.js';

export const LOOP_MS = 60 * 60 * 1000;
const store = createStore({ own: false, paused: false, speed: 1, anchorWall: 0, anchorPos: 0 });

export function replayPosition(now = Date.now()) {
  const s = store.get();
  if (!s.own) return now % LOOP_MS;
  if (s.paused) return s.anchorPos;
  return Math.floor(s.anchorPos + (now - s.anchorWall) * s.speed) % LOOP_MS;
}

// Re-anchor at the current position, then apply the change
function change(patch) {
  const now = Date.now();
  const pos = replayPosition(now);
  store.set((s) => ({ ...s, own: true, anchorWall: now, anchorPos: pos, ...patch }));
}
export const togglePause = () => change({ paused: !store.get().paused });
export const setSpeed = (speed) => change({ speed, paused: false });
export const followShared = () => store.set((s) => ({ ...s, own: false, paused: false, speed: 1 }));

export const useReplay = () => useSyncExternalStore(store.subscribe, store.get, store.get);

// The current position, ticking once a second (or not at all while paused)
export function useReplayPosition() {
  const s = useReplay();
  const [, tick] = useState(0);
  useEffect(() => {
    if (s.paused) return undefined;
    const id = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [s.paused]);
  return replayPosition();
}
