// Between the recorder and its screenshots: a picture goes to the agent only when the screen shows something else than the last one it got, and
// waiting is done here, by comparing the screen with itself, so it costs the agent nothing. Pictures are compared in grey, without the pointer.
import { SHOT } from './desktop.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const EPS = 6;             // grey levels (of 256): the screen is copied exactly, so anything above rounding is a change
const CARET = { w: 14, h: 32 }; // a change no larger than this is a blinking text cursor (or one character)
const EVERY = 400;         // ms between two looks while waiting
const QUIET = 2;           // seconds without movement: what was loading is there
const RECENT = 8;          // looks remembered, to tell a blinking cursor (two pictures in turn) from a one-character spinner (more)

// null = the same, else how much of the picture changed and whether that is no more than a text cursor
export function difference(a, b, w = SHOT.w) {
  let n = 0; let x0 = w; let x1 = -1; let y0 = -1; let y1 = -1;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i]; if (d <= EPS && d >= -EPS) continue;
    const x = i % w; n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y0 < 0) y0 = (i - x) / w; y1 = (i - x) / w;
  }
  return n ? { n, caret: x1 - x0 < CARET.w && y1 - y0 < CARET.h } : null;
}
const real = (d) => !!d && !d.caret;
function kinds(frames) { const seen = []; for (const f of frames) if (!seen.some((s) => !difference(s, f))) seen.push(f); return seen.length; }

export function screenWatch(desktop) {
  let sent = null; // what the agent saw last
  const count = { sent: 0, same: 0 };
  return {
    count,
    // -> the picture, or null when it shows nothing new. fresh = send it anyway
    async look(fresh = false) {
      const now = await desktop.frame();
      if (sent && !fresh && !real(difference(sent, now))) { count.same++; return null; }
      sent = now; count.sent++; return desktop.screenshot(); // taken after `now`: at worst the next look sends a picture too many, never one too few
    },
    // Until the screen shows something new and stands still, for `max` seconds at most, or until stop() says so.
    // -> { seconds, changed: something new is there, moving: it was still moving at the end, stopped }
    async change(max, stop = () => false) {
      const t0 = Date.now(); const passed = () => (Date.now() - t0) / 1000;
      let prev = await desktop.frame(); const base = sent || prev; let changed = real(difference(base, prev)); let moved = t0; const recent = [prev];
      for (;;) {
        if (stop()) return { seconds: passed(), changed, moving: false, stopped: true };
        await sleep(EVERY);
        const now = await desktop.frame(); recent.push(now); if (recent.length > RECENT) recent.shift();
        const moving = real(difference(prev, now)) || kinds(recent) > 2; if (moving) moved = Date.now();
        prev = now; changed = real(difference(base, now));
        if (changed && Date.now() - moved >= QUIET * 1000) return { seconds: passed(), changed, moving: false, stopped: false };
        if (passed() >= max) return { seconds: passed(), changed, moving, stopped: false };
      }
    },
  };
}
