// The recording browser's own control channel (Chrome DevTools Protocol over a private pipe: file descriptors 3 and 4 of the browser process, so
// nothing listens on any port). Used for one thing the X server cannot do: a continuous scroll at a chosen speed. Wheel clicks move in steps,
// so a scroll slowed down to last as long as a spoken phrase would go move, stop, move, stop.
// The pipe alone makes pages see navigator.webdriver = true (sites then treat the person's browser as a bot): the second flag keeps it false.
export const PIPE_FLAGS = ['--remote-debugging-pipe', '--disable-blink-features=AutomationControlled', '--test-type']; // --test-type: no "unsupported flag" bar

export function devtools(proc) {
  const out = proc.stdio[3]; const input = proc.stdio[4];
  const waiting = new Map(); const sessions = new Map(); let id = 0; let buffer = ''; let dead = false;
  const die = () => { dead = true; for (const w of waiting.values()) w.reject(new Error('the browser is gone')); waiting.clear(); };
  out.on('error', die); input.on('error', die); proc.on('exit', die);
  input.setEncoding('utf8'); // messages are JSON, each ended by a NUL
  input.on('data', (chunk) => {
    buffer += chunk; const parts = buffer.split('\0'); buffer = parts.pop();
    for (const part of parts) {
      let m; try { m = JSON.parse(part); } catch { continue; }
      const w = waiting.get(m.id); if (!w) continue; waiting.delete(m.id);
      if (m.error) w.reject(new Error(m.error.message)); else w.resolve(m.result);
    }
  });
  const send = (method, params = {}, sessionId, timeout = 10000) => new Promise((resolve, reject) => {
    if (dead) return reject(new Error('the browser is gone'));
    const n = ++id; const t = setTimeout(() => { waiting.delete(n); reject(new Error(`${method} did not answer`)); }, timeout);
    waiting.set(n, { resolve: (r) => { clearTimeout(t); resolve(r); }, reject: (e) => { clearTimeout(t); reject(e); } });
    out.write(`${JSON.stringify({ id: n, method, params, sessionId })}\0`);
  });
  const session = async (targetId) => {
    if (!sessions.has(targetId)) sessions.set(targetId, (await send('Target.attachToTarget', { targetId, flatten: true })).sessionId);
    return sessions.get(targetId);
  };
  const LOOK = '({shown: document.visibilityState === "visible", focus: document.hasFocus(), x: screenX, y: screenY, top: outerHeight - innerHeight, w: innerWidth, h: innerHeight, scale: devicePixelRatio})';

  // scroll what is under the screen point (sx, sy) by `pixels` of the screen in `seconds`, following `curve` (motion.js): one wheel event a frame,
  // each as large as the curve has moved since the last. -> false: not possible here
  async function scroll(sx, sy, direction, pixels, seconds, curve = (k) => k) {
    let best = null;
    for (const t of (await send('Target.getTargets')).targetInfos.filter((t) => t.type === 'page')) {
      try {
        const sessionId = await session(t.targetId);
        const v = (await send('Runtime.evaluate', { expression: LOOK, returnByValue: true }, sessionId, 2000)).result.value;
        const x = sx / v.scale - v.x; const y = sy / v.scale - v.y - v.top;
        if (v.shown && x >= 0 && y >= 0 && x < v.w && y < v.h && (!best || v.focus)) best = { sessionId, x, y, scale: v.scale };
      } catch { /* a page that cannot be asked, such as one still loading */ }
    }
    if (!best) return false;
    const distance = Math.round(pixels / best.scale); const sign = direction === 'up' ? -1 : 1;
    const frames = Math.max(2, Math.round(seconds * 60)); const started = Date.now(); const asked = []; let gone = 0;
    for (let i = 1; i <= frames; i++) {
      const at = Math.round(distance * curve(i / frames));
      if (at !== gone) { asked.push(send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: best.x, y: best.y, deltaX: 0, deltaY: sign * (at - gone) }, best.sessionId).catch(() => {})); gone = at; }
      await new Promise((r) => setTimeout(r, Math.max(0, started + (i * seconds * 1000) / frames - Date.now())));
    }
    await Promise.all(asked);
    return true;
  }
  // what an expression gives in the (only) page of this browser
  async function ask(expression) {
    const page = (await send('Target.getTargets')).targetInfos.find((t) => t.type === 'page'); if (!page) throw new Error('no page');
    return (await send('Runtime.evaluate', { expression, returnByValue: true }, await session(page.targetId), 2000)).result.value;
  }
  return { send, scroll, ask };
}
