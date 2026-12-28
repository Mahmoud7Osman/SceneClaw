// What the crab's little screen has to show besides pause / play: a Recorder take that is running (red dot) and a Preview Screen that is playing (its progress bar).
// The Recorder and the Preview Screen say so here; the logo in the top bar (Crab.jsx) and the crab on the canvas (canvasCrab.js) look here.
import { useSyncExternalStore } from 'react';

const subs = new Set(), playing = new Map(); let recording = false, face = null;
const update = () => { const f = recording ? 'recording' : playing.size ? 'watching' : null; if (f !== face) { face = f; subs.forEach((s) => s()); } };
export const setRecording = (on) => { recording = !!on; update(); };
// key: which screen; level(): how far it is, 0 to 1. With several playing, the one started last is shown.
export const startWatching = (key, level) => { playing.delete(key); playing.set(key, level); update(); };
export const stopWatching = (key) => { if (playing.delete(key)) update(); };
let last = 0; export const watchLevel = () => { const f = [...playing.values()].at(-1); const v = f ? f() : last; return (last = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0); };
export const crabFace = () => face; // 'recording' | 'watching' | null
export const useCrabFace = () => useSyncExternalStore((s) => { subs.add(s); return () => subs.delete(s); }, crabFace);
