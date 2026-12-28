// The crab on the canvas (components/CanvasCrab.jsx): the switch in Settings, and whether it has left the logo in the top bar right now. Kept in this browser only.
import { useSyncExternalStore } from 'react';

const KEY = 'sf.canvasCrab', subs = new Set(); const say = () => subs.forEach((f) => f()); const sub = (f) => { subs.add(f); return () => subs.delete(f); };
let on = true; try { on = localStorage.getItem(KEY) !== '0'; } catch { /* storage blocked */ }
export const setCanvasCrab = (v) => { on = !!v; try { on ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, '0'); } catch { /* storage blocked */ } say(); };
export const useCanvasCrab = () => useSyncExternalStore(sub, () => on);
let out = false;
export const setCrabOut = (v) => { if (v !== out) { out = v; say(); } };
export const useCrabOut = () => useSyncExternalStore(sub, () => out);
