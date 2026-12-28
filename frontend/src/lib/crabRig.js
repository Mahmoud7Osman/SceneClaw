// The crab on a rope, or in a helicopter, with a lamp that points at the step that runs; and what comes for it when somebody presses the skull button (SKULL).
//   Click the rope: it is cut, the crab falls out of the picture and comes back in a helicopter. Click the helicopter: it breaks, the crab flies up on its wings and comes down on a new rope.
//   kill(): a dark crab with two angry red eyes comes. On a rope: it burns the rope through with its eyes. In the helicopter: it is a fighter jet and fires two missiles. Standing on a step
//   (then somebody else draws the crab: canvasCrab.js): it is a sniper in the corner. Nothing here touches the workflow: it is only a picture on top of it.
// The rope is a chain of points under gravity (Verlet), the crab is the weight at its end. All in pixels of the visible part. No timers in here: call tick(ms) for every frame.
// The same code (from "function createRig" to the end) is inlined in backend/src/lib/webapp-template.html, because the Web Interface page cannot load files: change both copies.
import { SHAPES, REST, draw, attrs } from './crab.js';

// o: cls (class of the two layers), id (unique names for the shading), mount(light, svg), layout() -> null | { W, H, left, top, key, ids(), rect(id) } in pixels of the visible part,
// top() pixels at the top that something covers, floor() the same at the bottom, scale(W) size of the crab, auto (it is always there, not only while called), nest { l, r } how far
// from the sides the sniper may sit, face() / level() what else its screen can show, onAlive(bool) can it be got rid of right now, onDead(), onGone(x) it left by the top.
function createRig(o) {
  const S = SHAPES.big, top = o.top || (() => 0), floor = o.floor || (() => 0), nest = o.nest || { l: 84, r: 84 }, sin = Math.sin, cos = Math.cos, PI = Math.PI, rnd = (a, b) => a + Math.random() * (b - a), lim = (x, a, b) => Math.max(a, Math.min(b, x)), f1 = (x) => Math.round(x * 10) / 10, n2 = (x) => Math.round(x * 100) / 100, clamp = (x) => Math.max(0, Math.min(1, x)), mix = (p, q, u) => p + (q - p) * u, ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); }, snap = (x) => { x = clamp(x); return x < .5 ? 8 * x ** 4 : 1 - (-2 * x + 2) ** 4 / 2; }, over = (x) => { x = clamp(x) - 1; return 1 + 2.7 * x ** 3 + 1.7 * x ** 2; };
  const still = matchMedia('(prefers-reduced-motion: reduce)'), LEGS = Object.keys(REST).filter((x) => /^[LR]\d$/.test(x));
  // ---- the drawing. The crab's own space: the ring on its shell is at 0 0, its middle at 0 20, its feet at 0 40.
  const WING = 'M0 3C3 -11 15 -21 32 -21C31 -15.6 28.6 -12.8 25 -11.6C26.6 -11.2 27.8 -10.5 28.4 -9.6C26.2 -5.4 22.4 -3.6 18.2 -3.2C19.4 -2.6 20.1 -1.8 20.4 -.9C14.6 4.6 5 7 0 3Z', wing = (n) => `<g data-c="wing${n}" display="none"><path d="${WING}" fill="#fff3ea" stroke="#d9ab95" stroke-width=".8"/><path d="M4 1.6C10 -5.4 17 -8.6 25 -11.6M5.4 3C10 .6 14 -1.6 18.2 -3.2" fill="none" stroke="#e0b9a6" stroke-width="1.3" stroke-linecap="round"/></g>`;
  const FACES = '<g data-c="ok" display="none"><path d="M49 62.6L59.6 73L80 51" fill="none" stroke="#6ee7a8" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></g><g data-c="bad" display="none"><path d="M46.5 56.5l11 11m0 -11l-11 11M70.5 56.5l11 11m0 -11l-11 11" stroke="#ff9d8a" stroke-width="5.4" stroke-linecap="round"/></g>';
  const TORCH = '<g data-c="torch"><rect x="-11" y="-3.4" width="20" height="6.8" rx="2.4" fill="#4b5268"/><rect x="-11" y="-3.4" width="20" height="2.4" rx="1.2" fill="#7b849f"/><path d="M-8 -3.400v6.800M-5 -3.400v6.800M-2 -3.400v6.800" stroke="#2c3142" stroke-width="1"/><path d="M8 -3.400L14 -6.600H18.500V6.600H14L8 3.400Z" fill="#f5b84b"/><path d="M8 -3.400L14 -6.600H18.500V-3.500H10Z" fill="#ffd988"/><ellipse cx="18.600" cy="0" rx="1.900" ry="6" fill="#fff8e2"/></g>';
  // the helicopter looks to the right; its seat is at 0 0. Every piece has a centre: that is what it spins around when it breaks
  const PART = { tail: [-62, -2], skid: [4, 39], mast: [0, -37], shell: [2, 18], glass: [8, -6], lamp: [37, 20] };
  const HB = `<g data-c="tail"><path d="M-30 -4L-92 -11Q-96 -11 -96 -8.500Q-96 -6 -92 -5.500L-30 14Z" fill="url(#pgh-a)"/><path d="M-90 -9L-101 -30Q-102 -32 -99 -32H-93Q-91 -32 -90 -30L-80 -9Z" fill="#d9543a"/><path d="M-90 -7L-98 6H-91L-82 -7Z" fill="#b8432c"/><g transform="translate(-93 -12)"><circle r="13" fill="#c9d3ea" opacity=".16"/><g data-c="trot"><path d="M0 -13V13" stroke="#dfe6f7" stroke-width="2.600" stroke-linecap="round"/><path d="M-13 0H13" stroke="#dfe6f7" stroke-width="2.600" stroke-linecap="round"/></g><circle r="2.600" fill="#39435c"/></g></g>`
    + `<g data-c="skid"><path d="M-14 28L-18 42M22 28L26 42" stroke="#8b96b3" stroke-width="3" stroke-linecap="round"/><path d="M-32 42H36Q43 42 45 36" fill="none" stroke="#a9b4d0" stroke-width="3.600" stroke-linecap="round"/></g>`
    + `<g data-c="mast"><path d="M-4 -44H4L6 -27H-6Z" fill="#39435c"/><ellipse cx="0" cy="-45" rx="76" ry="5" fill="#c9d3ea" opacity=".13"/><g data-c="rotor"><rect x="-76" y="-47" width="152" height="3.600" rx="1.800" fill="#dfe6f7"/></g><circle cx="0" cy="-45" r="4.200" fill="#8b96b3"/></g><path data-c="cabin" d="M-34 6C-34 -18 -18 -31 4 -31C30 -31 46 -14 46 6Z" fill="#141826" opacity=".55"/>`;
  const HF = `<g data-c="shell"><path d="M-36 3H46Q48 30 22 33H-14Q-34 32 -36 3Z" fill="url(#pgh-a)"/><path d="M-35.500 9H46.500Q46 14 44 18H-33.500Q-35 14 -35.500 9Z" fill="#d9543a"/><path d="M-36 3H46" stroke="#e6ecfa" stroke-width="1.600" opacity=".7"/></g><g data-c="glass"><path d="M-34 4C-34 -18 -18 -31 4 -31C30 -31 46 -14 46 4Z" fill="#a9c8ff" fill-opacity=".13" stroke="#d3e0fb" stroke-opacity=".75" stroke-width="1.800"/><path d="M20 -25C31 -21 38 -12 40.500 -3" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="3" stroke-linecap="round"/></g>`
    + '<g data-c="lamp"><g data-c="lampturn"><path d="M-6 -5H4L9 -7V7L4 5H-6Q-9 0 -6 -5Z" fill="#f5b84b"/><ellipse cx="9" cy="0" rx="2" ry="6.400" fill="#fff8e2"/></g></g>';
  const N = 16, BITS = 64, MOTES = 7, [glowSvg, svg] = [o.cls + ' ' + o.cls + '-light', o.cls].map((c) => { const n = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); n.setAttribute('class', c); n.setAttribute('aria-hidden', 'true'); return n; }); // the light is a layer of its own: blended with the picture, the words under it stay sharp
  glowSvg.innerHTML = `<defs><linearGradient id="pgc-beam"><stop offset="0" class="b0"/><stop offset=".55" class="b1"/><stop offset="1" class="b2"/></linearGradient><radialGradient id="pgc-spot"><stop offset="0" class="s0"/><stop offset=".6" class="s1"/><stop offset="1" class="b2"/></radialGradient></defs><ellipse data-c="spot" fill="url(#pgc-spot)"/><g data-c="beam"><path data-c="wide" fill="url(#pgc-beam)" opacity=".5"/><path data-c="core" fill="url(#pgc-beam)"/>${'<circle class="mote" r="1.1"/>'.repeat(MOTES)}<circle data-c="flare" r="11" fill="url(#pgc-spot)"/></g>`;
  svg.innerHTML = `<defs><linearGradient id="pgh-a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fa0c6"/><stop offset="1" stop-color="#4a5879"/></linearGradient></defs><g data-c="ropes"><path class="r1"/><path class="r2"/><path class="r1"/><path class="r2"/></g><g data-c="bitsg">${'<circle display="none"/>'.repeat(BITS)}</g>${TORCH}<g data-c="hb" display="none">${HB}</g>`
    + `<g data-c="crab" display="none">${wing('L')}${wing('R')}<g transform="translate(-32 -11.2)">${draw('big', attrs(S, REST), { tile: false, id: o.id })}<g transform="translate(0 -2.8) scale(.5)">${FACES}</g></g><g data-c="ring"><path d="M-8 7.500Q0 1.500 8 7.500L6.500 10Q0 5.500 -6.500 10Z" fill="#3a2c31"/><circle cy="1.200" r="3.600" fill="none" stroke="#d7deee" stroke-width="1.900"/></g></g><g data-c="hf" display="none">${HF}</g>`
    + '<path data-c="cut" class="hit rope"><title>Cut the rope</title></path><path data-c="boom" class="hit heli" display="none" d="M-100 -34H-78L-40 -14L-20 -50H34L50 -10L52 44H-34L-38 14L-100 -2Z"><title>Break the helicopter</title></path><g data-c="foes"></g>';
  o.mount(glowSvg, svg);
  const el = {}, last = new Map(); for (const v of [glowSvg, svg]) v.querySelectorAll('[data-c]').forEach((n) => { el[n.dataset.c] = n; }); svg.querySelectorAll('[data-p]').forEach((n) => { el['p:' + n.dataset.p] = n; });
  const lines = [...el.ropes.children], motes = [...glowSvg.querySelectorAll('.mote')], bits = [...el.bitsg.children].map((n) => ({ n, life: 0 })); let nextBit = 0;
  const put = (k, a, v) => { const key = k + a; if (last.get(key) !== v) { last.set(key, v); el[k]?.setAttribute(a, v); } }, see = (k, on) => put(k, 'display', on ? 'inline' : 'none');

  // ---- what is going on
  let W = 0, H = 0, k = 1.1, now = 0, prev = 0, acc = 0, laid = '', mode = 'off', t0 = 0; // mode: off, wait (out of the picture until `t0`, then `next`), hang, fall, heli, stun, up
  let next = 'hang', rope = null, bitsOf = [], ax = 0, axv = 0, len = 40, lenv = 0, wantX = 0, wantY = 0, placedFor = '', placeAt = 0;
  let x = 0, y = 0, vx = 0, vy = 0, a = 0, av = 0, side = -1, aim = PI, light = 0, wingsOn = 0, flip = -1, parts = [], mood = '', moodTill = 0, spun = 0, puffAt = 0;
  let dead = false, again = false, pend = null, hunt = null, bare = false, stare = null, leaving = false, hover = 0, told = null, level = 0; // dead: got rid of, it does not come back until revive()
  let running = [], busy = false, target = null, aimAt = null, aimI = 0, aimTill = 0, box = null; const soft = { clawL: 0, clawR: 0, look: 0, down: 0, play: 0, rec: 0, tv: 0, ...Object.fromEntries(LEGS.map((n) => [n, 0])) };
  const set = (m) => { mode = m; t0 = now; };
  const later = (m, sec) => { mode = 'wait'; next = m; t0 = now + sec; };

  // ---- small bits: fibres, sparks, smoke
  const bit = (bx, by, bvx, bvy, r, c, o = {}) => { const b = bits[nextBit++ % BITS]; Object.assign(b, { x: bx, y: by, vx: bvx, vy: bvy, r, g: 0, grow: 0, full: .7, top: .9, ...o }); b.life = b.full; b.n.setAttribute('fill', c); b.n.setAttribute('display', 'inline'); };
  const smoke = (n, bx, by, c = '#9aa0b2') => { for (let i = 0; i < n; i++) bit(bx + rnd(-10, 10), by + rnd(-8, 8), rnd(-26, 26), -rnd(14, 46), rnd(4, 8), c, { grow: 13, full: rnd(.7, 1.3), top: .4 }); };
  const drawBits = (dt) => { for (const b of bits) if (b.life > 0) { b.life -= dt; if (b.life <= 0) { b.n.setAttribute('display', 'none'); continue; } b.vy += b.g * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.r += b.grow * dt; b.n.setAttribute('cx', f1(b.x)); b.n.setAttribute('cy', f1(b.y)); b.n.setAttribute('r', f1(b.r)); b.n.setAttribute('opacity', n2(b.top * Math.min(1, b.life / b.full * 1.6))); } };

  // ---- where the steps are, in the pixels of the visible part
  const rectOf = (id) => (id && box?.rect(id)) || null;
  // a free place beside the step: not on a card, the rope past the other cards, nothing between the light and the step. The helicopter may also hover above or below it (o.around)
  function place(force) {
    const t = target && rectOf(target), air = mode === 'heli' || next === 'heli' || next === 'fly', half = (air ? 104 : 40) * k, up = air ? 56 * k : 6, dn = (air ? 50 : 46) * k; if (!box || hunt || leaving) return;
    const y0 = top(), lo = y0 + (air ? 66 * k : 40), hi = Math.max(y0 + 60, H - floor() - dn - 8), beside = t ? t.y + t.h / 2 - 14 * (air ? 1 : k) : y0 + (air ? 74 * k : 44), heights = o.around && air && t ? [beside, t.y - 80 * k, t.y + t.h + 84 * k] : [beside];
    const rects = box.ids().map(rectOf).filter((r) => r && r.y < H && r.y + r.h > 0 && r.x < W && r.x + r.w > 0);
    const cost = (cx, n) => {
      const cy = lim(heights[n], lo, hi), mid = cy + 14 * k; let c = 0; for (const r of rects) { if (cx + half > r.x && cx - half < r.x + r.w && cy + dn > r.y && cy - up < r.y + r.h) c += 420; if (!air && cx + 5 > r.x && cx - 5 < r.x + r.w && r.y < cy - 10) c += 70; }
      if (!t) return c + Math.abs(cx - W * .86) * .1; if (n) return c + 12 + Math.abs(cx - t.x - t.w / 2) * .2 + Math.abs(cy - heights[n]) * 9;
      const d = cx > t.x + t.w / 2 ? cx - half - t.x - t.w : t.x - cx - half; c += Math.abs(d - 130) * .22 + Math.max(0, 40 - d) * 3; if (cx < t.x) c += 12;
      for (const r of rects) if (mid > r.y && mid < r.y + r.h && r.x !== t.x && Math.min(cx, t.x + t.w) < r.x + r.w && Math.max(cx, t.x) > r.x) c += 45; return c;
    };
    let best = wantX, h = 0, low = Infinity; const m = half + 6; for (let n = 0; n < heights.length; n++) for (let cx = m; cx <= Math.max(m, W - m); cx += 14) { const c = cost(cx, n); if (c < low) { low = c; best = cx; h = n; } }
    if (force || hover >= heights.length || wantX < m || wantX > W - m || low < cost(wantX, hover) - 60) { wantX = best; hover = h; } wantY = lim(heights[hover], lo, hi);
  }

  // ---- ropes
  const mkRope = (x0, l) => Array.from({ length: N + 1 }, (_, i) => ({ x: x0, y: -14 - l + (l * i) / N + l, px: x0, py: -14 - l + (l * i) / N + l }));
  function pull(p, seg, n, w0, w1) { for (let r = 0; r < n; r++) for (let i = 1; i < p.length; i++) { const A = p[i - 1], B = p[i], dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy) || .01; const wa = i === 1 ? w0 : 1, wb = i === p.length - 1 ? w1 : 1; if (!(wa + wb)) continue; const e = (d - seg) / d / (wa + wb); A.x += dx * e * wa; A.y += dy * e * wa; B.x -= dx * e * wb; B.y -= dy * e * wb; } }
  const fall = (p, h, g, drag, from = 0) => { for (let i = from; i < p.length; i++) { const q = p[i], ux = (q.x - q.px) * drag, uy = (q.y - q.py) * drag; q.px = q.x; q.py = q.y; q.x += ux; q.y += uy + g * h * h; } };
  const path = (p) => { let d = `M${f1(p[0].x)} ${f1(p[0].y)}`; for (let i = 1; i < p.length - 1; i++) d += `Q${f1(p[i].x)} ${f1(p[i].y)} ${f1((p[i].x + p[i + 1].x) / 2)} ${f1((p[i].y + p[i + 1].y) / 2)}`; const e = p[p.length - 1]; return d + `L${f1(e.x)} ${f1(e.y)}`; };

  // one small step of time (1/120 s) for everything that moves
  function step(h) {
    if (mode === 'hang') {
      axv += lim((wantX - ax) * 5 - axv * 4.4, -260, 260) * h; axv = lim(axv, -240, 240); ax += axv * h; const L = Math.max(4, wantY + 14); lenv += ((L - len) * 14 - lenv * 7) * h; lenv = lim(lenv, -330, 460); len = Math.max(4, len + lenv * h);
      const e = rope[N]; rope[0].x = rope[0].px = ax; rope[0].y = rope[0].py = -14; e.x += (30 * sin(now * .8) + 18 * sin(now * 1.9 + 1)) * h * h; e.px += (e.x - e.px - axv * h) * 1.5 * h; const wall = 42 * k; if (e.x < wall) e.x += (wall - e.x) * .05; else if (e.x > W - wall) e.x -= (e.x - W + wall) * .05; // it calms down, and stays in the picture
      fall(rope, h, 1500, .9978, 1); pull(rope, len / N, 14, 0, .06);
      vx = (e.x - e.px) / h; vy = (e.y - e.py) / h; x = e.x; y = e.y; const q = rope[N - 3], to = Math.atan2(q.x - e.x, Math.max(6, e.y - q.y)); av += ((to - a) * 90 - av * 7) * h; a += av * h;
    } else if (mode === 'fall') { vy += 1500 * h; x += vx * h; y += vy * h; a += av * h; }
    else if (mode === 'heli') {
      const gx = wantX + 7 * sin(now * .9), gy = wantY + 5 * sin(now * 1.7), sx = lim((gx - x) * 5 - vx * 3.6, -620, 620), sy = lim((gy - y) * 6 - vy * 4, -640, 640); vx += sx * h; vy += sy * h; x += vx * h; y += vy * h; const to = lim(sx * .03 + vx * .035, -15, 15) * PI / 180; av += ((to - a) * 46 - av * 9) * h; a += av * h;
    } else if (mode === 'up') { vy = hunt ? vy + ((Math.max(top() + 90, H * .34) - y) * 14 - vy * 6) * h /* in the sights: it flutters on the spot */ : Math.max(vy - 900 * h, -640); y += vy * h; x += (vx = 46 * sin((now - t0) * 5)) * h; a += (vx * .003 - a) * 8 * h; }
    for (const r of bitsOf) { // the two halves of a cut rope
      if (r.top) { r.p[0].x = r.p[0].px = ax; r.p[0].y = r.p[0].py = -14; fall(r.p, h, 1500, .996, 1); if (now - r.at > .45) r.len -= 520 * h; pull(r.p, Math.max(.5, r.len / (r.p.length - 1)), 8, 0, 1); }
      else { fall(r.p, h, 1320, .994, 0); const c = r.p[r.p.length - 1]; c.x = c.px = x; c.y = c.py = y; pull(r.p, r.len / (r.p.length - 1), 8, 1, 0); }
    }
    for (const p of parts) { p.vy += p.g * h; p.x += p.vx * h; p.y += p.vy * h; p.a += p.av * h; }
  }

  // ---- the two clicks
  function cut(ev) {
    if (mode !== 'hang' || still.matches || hunt || leaving) return; const r = svg.getBoundingClientRect(), cx = ev.clientX - r.left, cy = ev.clientY - r.top; let i = 1, low = Infinity; for (let j = 1; j < N; j++) { const d = Math.hypot(rope[j].x - cx, rope[j].y - cy); if (d < low) { low = d; i = j; } }
    snip(i); vx = lim(vx, -90, 90);
  }
  function snip(i) { // the rope parts at point i, the crab falls
    const at = rope[i], seg = len / N; bitsOf = [{ top: true, at: now, p: rope.slice(0, i + 1).map((q) => ({ ...q })), len: seg * i }, { p: rope.slice(i).map((q) => ({ ...q })), len: seg * (N - i) }]; bitsOf[1].p.forEach((q, j, l) => { const w = 1 - j / l.length; q.px = q.x - sin(j * 1.5 + 1) * 3.4 * w; q.py = q.y + 1.5 * w; }); const e = bitsOf[0].p[i]; e.px = e.x - rnd(-3, 3); e.py = e.y + 5;
    for (let j = 0; j < 12; j++) bit(at.x, at.y, rnd(-120, 120), rnd(-150, 60), rnd(.9, 1.9), j % 2 ? '#e3c08d' : '#b98d58', { g: 620, full: rnd(.4, .8) });
    rope = null; vy = Math.min(vy, 0) - 60; av = (vx < 0 ? -1 : 1) * rnd(3.4, 5.4); set('fall');
  }
  function crash() { if (mode !== 'heli' || still.matches || hunt || leaving) return; wreck(); y -= 14 * k; vx = vy = 0; av = 0; mood = 'bad'; moodTill = now + .75; set('stun'); }
  function wreck() { // the helicopter breaks into its pieces
    const c = cos(a), s = sin(a), f = flip < 0 ? -1 : 1; parts = Object.entries(PART).map(([n, [px, py]]) => { const lx = px * f * k, ly = py * k, X = lx * c - ly * s, Y = lx * s + ly * c; return { n, f, cx: px, cy: py, x: x + X, y: y + Y, a, vx: vx + X * rnd(2.2, 3.6) + rnd(-50, 50), vy: vy + (n === 'mast' ? -520 : Y * 2 - rnd(120, 260)), av: n === 'mast' ? f * 2.4 : rnd(-7, 7), g: n === 'mast' ? 380 : 1050 }; });
    for (let j = 0; j < 14; j++) { const q = rnd(0, PI * 2), v = rnd(120, 380); bit(x, y, cos(q) * v, sin(q) * v - 60, rnd(1.4, 3), ['#ffd166', '#ff8a3d', '#fff3c4', '#a9c8ff'][j % 4], { g: 520, full: rnd(.45, .9), top: 1 }); } smoke(9, x, y);
  }
  el.cut.addEventListener('click', cut); el.boom.addEventListener('click', crash);
  el.cut.addEventListener('pointerenter', () => svg.classList.add('on-rope')); el.cut.addEventListener('pointerleave', () => svg.classList.remove('on-rope'));
  if (o.wheel) svg.addEventListener('wheel', o.wheel, { passive: true }); // the wheel over the rope still scrolls the picture

  // ---- the story: what comes after what
  function think() {
    if (again && mode === 'off' && !hunt) { dead = again = false; } if (mode === 'off') { if (!o.auto || dead) return; later('hang', .35); }
    if (mode === 'wait' && leaving) return gone();
    if (mode === 'wait' && now >= t0) {
      place(true); if (next === 'hang') { ax = wantX; axv = 0; len = 16; lenv = 0; rope = mkRope(ax, len); x = ax; y = 0; a = av = 0; bitsOf = []; bare = false; set('hang'); } else { const high = next === 'fly'; next = 'heli'; if (high) { x = wantX < W / 2 ? -110 * k : W + 110 * k; y = Math.max(top() + 60 * k, wantY - 90 * k); vx = 0; vy = 0; } else { x = lim(x, 90, Math.max(90, W - 90)); y = H + 100; vx = 0; vy = -260; } a = av = 0; flip = (rectOf(target)?.x ?? 0) > x ? 1 : -1; bitsOf = bitsOf.filter((r) => r.top); bare = false; set('heli'); next = ''; }
    }
    if (mode === 'fall' && y > H + 70) { if (dead) { set('off'); o.onDead?.(); } else later('heli', .75); }
    if (mode === 'stun' && now - t0 > .8) { vy = 90; wingsOn = 0; set('up'); smoke(3, x, y); }
    if (mode === 'up' && y < -80) { wingsOn = 0; if (leaving) gone(); else later('hang', .6); }
    if (leaving && ((mode === 'hang' && y < top() - 48 * k) || (mode === 'heli' && y < -60 * k))) gone(); if (mode === 'off') return;
    if (pend) { if (mode === 'fall') { dead = true; pend = null; } else if (mode === 'hang' && now - t0 > .45) attack('laser'); else if (mode === 'heli' && now - t0 > .5 && x > 30 && x < W - 30) attack('jet'); else if (mode === 'up' && y > 60) attack('sniper'); }
    if (bitsOf[0]?.top && bitsOf[0].len < 3) bitsOf.shift(); parts = parts.filter((p) => p.y < H + 130 && p.y > -260);
    const inView = running.filter((id) => { const r = rectOf(id); return r && r.y + r.h > 8 && r.y < H - 8; }); if (now > aimTill) { aimTill = now + 5; aimI++; } aimAt = inView.length ? inView[aimI % inView.length] : target; // several at once: one after the other, those you can see
    if (hunt) return; if (leaving) { wantY = mode === 'heli' ? -90 * k : top() - 60 * k; return; }
    const key = target + '|' + box.key + '|' + W + 'x' + H; if (key !== placedFor) { placedFor = key; place(true); placeAt = now + .4; } else if (now > placeAt) { place(false); placeAt = now + .4; } else { const t = target && rectOf(target); if (t && mode === 'hang') wantY = lim(t.y + t.h / 2 - 14 * k, top() + 40, Math.max(top() + 60, H - floor() - 46 * k - 8)); }
  }
  function gone() { const at = x; leaving = false; rope = null; bitsOf = []; set('off'); o.onGone?.(at); }

  // ---- the attackers: one dark crab with angry eyes, as a jet (its middle is at 0 0, it looks to the right) or behind a rifle (its feet are at 0 0)
  const tint = { '#ff7a55': '#aab4cc', '#e2502f': '#626b82', '#c03a22': '#363c4c', '#b53a21': '#2c313f', '#d9482a': '#505970', '#f0663f': '#7d879f', '#ffd2b8': '#dbe3f7', '#ffb08d': '#9aa6c4', '#a9301c': '#0c0e14' };
  const EYE = 'M43.500 53.500L60.500 62.200C60.800 68 56.500 71.500 51.500 70.500C46 69.400 42.600 62 43.500 53.500Z', EYES = `<g data-c="rage"><circle cx="52" cy="63" r="17" fill="url(#rg-e)"/><circle cx="76" cy="63" r="17" fill="url(#rg-e)"/></g><path d="${EYE}" fill="#ff2d1c"/><path d="${EYE}" fill="#ff2d1c" transform="matrix(-1 0 0 1 128 0)"/><circle cx="53.500" cy="63.800" r="2.600" fill="#ffd9cf"/><circle cx="74.500" cy="63.800" r="2.600" fill="#ffd9cf"/>`;
  const rogue = (id) => `<g transform="translate(-32 -31)">${draw('big', attrs(S, { ...REST, clawL: -8, clawR: -8 }), { tile: false, id }).replace(/#[0-9a-f]{6}/g, (c) => tint[c] || c).replace(/ data-p="(bar|eye|tv|glow|dot)"/g, ' display="none"').replace(/ data-p="\w+"/g, '')}<g transform="translate(0 -2.8) scale(.5)">${EYES}</g></g>`;
  const DEFS = '<defs><radialGradient id="rg-e"><stop offset="0" stop-color="#ff3a26" stop-opacity=".8"/><stop offset="1" stop-color="#ff2a1f" stop-opacity="0"/></radialGradient><linearGradient id="rg-j" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4d556b"/><stop offset=".5" stop-color="#2a2f3d"/><stop offset="1" stop-color="#14171f"/></linearGradient></defs>';
  const JET = '<g data-c="jet" display="none"><g data-c="burn"><path d="M-66 -7C-86 -9 -108 -3 -128 1C-108 6 -86 11 -66 9Z" fill="#ff6a2b"/><path d="M-66 -4C-80 -5 -94 -1 -104 1C-94 4 -80 7 -66 6Z" fill="#ffe9b0"/></g><g data-c="lift"><path d="M-34 14L-30 42L-22 14ZM22 14L30 42L34 14Z" fill="#ff8a3d" opacity=".9"/><path d="M-31 14L-29.500 29L-25 14ZM25 14L29.500 29L31 14Z" fill="#fff0b8"/></g>'
    + '<path d="M-44 -8L-74 -46H-57L-18 -12Z" fill="#2b303e"/><path d="M-68 -38L-74 -46H-57L-51 -38Z" fill="#e23a26"/><path d="M-68 -9L-30 -15H34Q66 -9 100 3Q70 14 30 16H-44L-68 10Z" fill="url(#rg-j)"/><path d="M-66 -1H40Q70 0 99 3Q72 8 40 7H-66Z" fill="#e23a26" opacity=".85"/><path d="M-72 -8H-64V9H-72Q-75 1 -72 -8Z" fill="#14161d"/><path d="M98 3H116" stroke="#8b96b3" stroke-width="1.800" stroke-linecap="round"/>'
    + `<g transform="translate(2 -11) scale(1.42)">${rogue('rogue1')}</g>` + '<path d="M-46 8H50Q34 16 22 16H-44Z" fill="#1b1f29"/><path d="M26 14L-22 42H-46L-20 14Z" fill="#363c4d"/><path d="M-22 42H-46L-41.500 37H-13.500Z" fill="#e23a26"/><path d="M26 14L-22 42" stroke="#98a3bf" stroke-width="1.400" stroke-linecap="round"/><g data-c="arms"><path d="M-30 33H4L12 36L4 39H-30Z" fill="#dfe6f7"/><path d="M4 33L12 36L4 39Z" fill="#e23a26"/></g></g>';
  const GUN = '<g data-c="gun"><path d="M-27 -3L-6 -5V5L-15 6L-26 11Q-29 4 -27 -3Z" fill="#5a3b28"/><path d="M-9 -5H28V4H-9Z" fill="#2b303e"/><path d="M28 -2.800H78V1.200H28Z" fill="#454c60"/><path d="M76 -4.200H88V2.600H76Z" fill="#1d212c"/><path d="M2 4L-1 15H5L10 4Z" fill="#3a2c31"/><path d="M-2 -12.500H26V-6.500H-2Z" fill="#1d212c"/><path d="M-6 -14H-1V-5H-6ZM25 -14.500H32V-4.500H25Z" fill="#454c60"/><circle cx="32" cy="-9.500" r="3.600" fill="#ff3b2a"/><path d="M4 -6.500V-5M20 -6.500V-5" stroke="#454c60" stroke-width="3"/><path data-c="muzzle" d="M88 -1L98 -12L100 -4L118 -1L100 3L98 11Z" fill="#ffe08a" display="none"/></g>';
  const FOES = DEFS + '<g data-c="lock" fill="none" stroke="#ff3b2a" stroke-width="2.600" stroke-linecap="round" display="none"><path d="M-46 -28V-46H-28M28 -46H46V-28M46 28V46H28M-28 46H-46V28"/></g><g data-c="beams" display="none"><path data-c="b1" stroke="#ff2a1a" stroke-opacity=".28" stroke-width="11" stroke-linecap="round"/><path data-c="b2" stroke="#ff3a26" stroke-width="4.200" stroke-linecap="round"/><path data-c="b3" stroke="#ffe3dc" stroke-width="1.500" stroke-linecap="round"/><circle data-c="burnt" r="7" fill="#ffd9a0"/></g>'
    + '<g data-c="m0" display="none"><path d="M-24 0L-13 -4V4Z" fill="#ff8a3d"/><path d="M-14 -3.400H9L17 0L9 3.400H-14Z" fill="#e6ecfa"/><path d="M9 -3.400L17 0L9 3.400Z" fill="#e23a26"/><path d="M-14 -3.400L-19 -8H-12L-7 -3.400ZM-14 3.400L-19 8H-12L-7 3.400Z" fill="#8b96b3"/></g><g data-c="m1" display="none"><path d="M-24 0L-13 -4V4Z" fill="#ff8a3d"/><path d="M-14 -3.400H9L17 0L9 3.400H-14Z" fill="#e6ecfa"/><path d="M9 -3.400L17 0L9 3.400Z" fill="#e23a26"/><path d="M-14 -3.400L-19 -8H-12L-7 -3.400ZM-14 3.400L-19 8H-12L-7 3.400Z" fill="#8b96b3"/></g>'
    + '<path data-c="sight" stroke="#ff3b2a" stroke-width="1.600" stroke-linecap="round" display="none"/><g data-c="scope" fill="none" stroke="#ff3b2a" stroke-width="2" stroke-linecap="round" display="none"><circle r="20"/><path d="M0 -27V-12M0 27V12M-27 0H-12M27 0H12"/><circle r="2" fill="#ff3b2a" stroke="none"/></g><path data-c="trace" stroke="#fff3c4" stroke-width="3" stroke-linecap="round" display="none"/>'
    + `<g data-c="sniper" display="none">${rogue('rogue2').replace('translate(-32 -31)', 'translate(-32 -51)')}<path d="M-25 -39Q0 -55 25 -39Q27 -36 23 -35Q0 -43 -23 -35Q-27 -36 -25 -39Z" fill="#1b1f29"/><path d="M-13 -46Q0 -54 14 -46L12 -41Q0 -45 -12 -41Z" fill="#e23a26"/>${GUN}</g><circle data-c="flash" fill="#fff3d6" display="none"/><circle data-c="wave" fill="none" stroke="#ffd9a0" display="none"/>` + JET;
  let armed = false; const arm = () => { if (armed) return; armed = true; el.foes.innerHTML = FOES; el.foes.querySelectorAll('[data-c]').forEach((n) => { el[n.dataset.c] = n; }); };
  const deg = (r) => n2(r * 180 / PI), fire = (n, px, py, v = 240, cs = ['#ffd166', '#ff8a3d', '#fff3c4', '#ff5a3c']) => { for (let j = 0; j < n; j++) { const q = rnd(0, PI * 2), u = rnd(v * .3, v); bit(px, py, cos(q) * u, sin(q) * u - 40, rnd(1.3, 3), cs[j % cs.length], { g: 480, full: rnd(.35, .8), top: 1 }); } };
  function blast(px, py, r) { hunt.boom = { x: px, y: py, r, t: now }; }

  function attack(kind, prey) {
    arm(); pend = null; const h = hunt = { kind, t0: now, prey, step: 0 };
    if (kind === 'laser') { // it hovers on the side with more room, beside the free part of the rope
      dead = true; h.s = x > W / 2 ? -1 : 1; const y0 = Math.max(top() + 26, 0), wish = mix(y0, y, .5); let low = Infinity; for (let j = 2; j < N - 1; j++) { const d = Math.abs(rope[j].y - wish); if (d < low) { low = d; h.cut = j; } }
      h.px = rope[h.cut].x; h.py = rope[h.cut].y; const room = h.s > 0 ? W - h.px : h.px; h.tx = h.px + h.s * lim(room - 120 * k, 120 * k, 270 * k); h.ty = Math.max(h.py + 10 * k, top() + 60 * k); h.fx = h.s > 0 ? W + 170 * k : -170 * k; h.fy = h.ty - 70 * k; h.x = h.fx; h.y = h.fy;
    } else if (kind === 'jet') { dead = true; h.s = x > W / 2 ? 1 : -1; h.d = h.s; h.x = h.s > 0 ? -180 * k : W + 180 * k; h.y = y + 26 * k; h.x0 = h.x; h.y0 = h.y; h.gx = x; h.gy = y; h.m = []; } // d: the way it flies
    else { const T = aimPoint(h), left = T.x > W / 2; dead = !prey || dead; h.d = left ? 1 : -1; h.x = left ? Math.min(nest.l, W * .4) : W - Math.min(nest.r, W * .4); h.off = 1; h.T = T; }
  }
  const aimPoint = (h) => (h.prey ? h.prey.at() : { x, y: y + 20 * k });
  function endHunt() { hunt = null; stare = null; for (const n of ['jet', 'sniper', 'beams', 'lock', 'm0', 'm1', 'sight', 'scope', 'trace', 'flash', 'wave']) see(n, false); }

  function drawHunt(dt) {
    const h = hunt, e = now - h.t0, K = k * .92; let burn = 1, lift = 0, rage = 1, jet = false, jx = h.x, jy = h.y, ja = 0, jd = h.d || 1;
    if (h.kind === 'laser') {
      const IN = .95, CHARGE = 1.5, CUT = 1.98, OFF = 2.14, GO = 2.75; jet = e < 4; jd = -h.s; stare = { x: jx, y: jy };
      if (e < GO) { const p = over(e / IN) * .5 + ease(e / IN) * .5; h.x = mix(h.fx, h.tx, p); h.y = mix(h.fy, h.ty, ease(e / IN)) + 4 * sin(now * 3.1); ja = (1 - ease(e / IN)) * -.16; burn = 1 - .82 * ease(e / IN); lift = ease((e - .3) / .5); }
      else { const u = e - GO; h.x += jd * (120 + 1500 * u) * dt; h.y -= (40 + 420 * u) * dt; ja = -.34 * ease(u / .4); burn = 1 + .3 * ease(u / .3); lift = 1 - ease(u / .3); if (now > puffAt) { puffAt = now + .05; smoke(1, h.x - jd * 90 * k, h.y); } }
      jx = h.x; jy = h.y; rage = e < IN ? 1 : e < OFF ? 1 + .8 * ease((e - IN) / (CHARGE - IN)) + .12 * sin(now * 50) : 1;
      if (e > IN && e < CHARGE && Math.random() < dt * 30) { const q = rnd(0, PI * 2); bit(jx + cos(q) * 34 * k, jy + sin(q) * 26 * k, -cos(q) * 90 * k, -sin(q) * 70 * k, 1.500, '#ff5a45', { full: .3 }); }
      const on = e > CHARGE && e < OFF; h.hot = on && rope; see('beams', on);
      if (on) { // from both eyes to the rope; through it once it is cut
        const w = 1 + .22 * sin(now * 90), cutNow = !rope, ex = h.px, ey = h.py, far = cutNow ? 1600 : 0; let d = ''; for (const q of [-6, 6]) { const ox = jx + (q * 1.42 + 2 * jd) * K, oy = jy - 10 * K, dx = ex - ox, dy = ey - oy, m = Math.hypot(dx, dy) || 1; d += `M${f1(ox)} ${f1(oy)}L${f1(ex + dx / m * far)} ${f1(ey + dy / m * far)}`; }
        for (const n of ['b1', 'b2', 'b3']) put(n, 'd', d); put('b1', 'stroke-width', n2(11 * k * w)); put('b2', 'stroke-width', n2(4.2 * k * w)); see('burnt', !cutNow); put('burnt', 'cx', f1(ex)); put('burnt', 'cy', f1(ey)); put('burnt', 'r', n2((5 + 3 * Math.random()) * k)); if (Math.random() < dt * 70) { const o1 = bits.length; bit(ex, ey, jd * rnd(20, 190), rnd(-170, 60), rnd(1, 2.2), o1 % 2 ? '#ffd166' : '#ff8a3d', { g: 560, full: rnd(.3, .6), top: 1 }); }
      }
      if (e > CUT && !h.step) { h.step = 1; if (rope) { snip(h.cut); vx = jd * 40; } fire(8, h.px, h.py, 200); smoke(2, h.px, h.py); mood = 'bad'; moodTill = now + 9; }
      if (e > GO && (jx < -200 * k || jx > W + 200 * k || jy < -140 * k)) { jet = false; if (mode === 'off') return endHunt(); }
    } else if (h.kind === 'jet') {
      const FIRE = .62, u = e / 1.55, dist = Math.abs(h.gx - h.x0); if (mode === 'heli') { h.gx = x; h.gy = y; } stare = { x: jx, y: jy };
      // low and fast toward it, then up over it and away
      const px = h.x, py = h.y; h.x = h.x0 + h.d * (dist + 60) * (u < 1 ? .42 * u + .58 * u * u : 1 + 1.58 * (u - 1)); const c = clamp((u - .45) / .6); h.y = mix(h.y0, h.gy - 150 * k, ease(c)) - Math.max(0, u - .95) * 520; if (h.y < top() + 34 * k && u < 1.05) h.y = Math.max(h.y, top() + 34 * k);
      const vx1 = Math.abs(h.x - px) || 1, vy1 = h.y - py; h.a = mix(h.a || 0, lim(Math.atan2(vy1, vx1), -.8, .4), .25); ja = h.a; jx = h.x; jy = h.y; burn = 1.05 + .2 * sin(now * 60); jet = jx > -240 * k && jx < W + 240 * k && jy > -160 * k; if (jet && now > puffAt) { puffAt = now + .035; bit(jx - h.d * 96 * k, jy + 4 * k, -h.d * 30, rnd(-8, 8), 4 * k, '#b9c1d3', { grow: 11, full: .7, top: .3 }); }
      const hit = h.step > 2; see('lock', e > .1 && !hit); if (!hit) { const z = 1.7 - .7 * ease((e - .1) / .4); put('lock', 'transform', `translate(${f1(h.gx)} ${f1(h.gy)}) rotate(${n2(90 * (1 - ease((e - .1) / .5)))}) scale(${n2(z * 1.25 * k)})`); put('lock', 'opacity', e % .16 < .1 ? 1 : .35); }
      see('arms', h.step < 1); for (let i = 0; i < 2; i++) if (h.step === i && e > FIRE + i * .13) { h.step++; h.m.push({ x: jx + h.d * 10 * k, y: jy + 36 * k, a: h.d > 0 ? .35 : PI - .35, v: 330, t: now }); }
      h.m.forEach((m, i) => { see('m' + i, !m.out); if (m.out) return; m.v = Math.min(1500, m.v + 2300 * dt); const to = Math.atan2(h.gy + 10 * k - m.y, h.gx - m.x); let q = (to - m.a) % (PI * 2); if (q > PI) q -= PI * 2; if (q < -PI) q += PI * 2; m.a += q * (1 - Math.exp(-dt * (6 + 26 * (now - m.t)))); m.x += cos(m.a) * m.v * dt; m.y += sin(m.a) * m.v * dt; put('m' + i, 'transform', `translate(${f1(m.x)} ${f1(m.y)}) rotate(${deg(m.a)}) scale(${n2(k)})`); bit(m.x - cos(m.a) * 18 * k, m.y - sin(m.a) * 18 * k, rnd(-12, 12), rnd(-12, 12), 2.4 * k, '#d8dce8', { grow: 9, full: .5, top: .45 });
        if (Math.hypot(h.gx - m.x, h.gy - m.y) < 40 * k || now - m.t > 1.2) { m.out = true; see('m' + i, false); fire(12, m.x, m.y, 380); blast(h.gx, h.gy, i ? 90 : 130); if (mode === 'heli') { wreck(); h.step = 3; bare = true; y -= 14 * k; vx = h.d * rnd(120, 200); vy = -430; av = h.d * rnd(5, 8); mood = 'bad'; moodTill = now + 9; set('fall'); } } });
      if (!jet && mode === 'off' && e > 1.6) return endHunt();
    } else { // the sniper: up from below, it aims (the red line settles), one shot, down again
      const FIRE = 1.8, HIT = 1.92, GO = 2.55; if (e < HIT) h.T = aimPoint(h); const T = h.T, base = H - floor(), up = over(e / .5) * (1 - ease((e - GO) / .4)), rec = e > FIRE ? Math.exp(-(e - FIRE) * 9) : 0, sy = base - 6 * k + (1 - up) * 92 * k; stare = null;
      const Z = 1.35 * k, gx = h.x + h.d * 27 * Z, gy = sy - 13 * Z, wob = e < FIRE ? .3 * Math.exp(-Math.max(0, e - .55) * 3.4) * cos((e - .55) * 8) : 0, q = Math.atan2(T.y - gy, T.x - gx) + (e < HIT ? wob : 0) * h.d, c = cos(q), s = sin(q), local = Math.atan2(s, c * h.d);
      see('sniper', e < GO + .45); put('sniper', 'transform', `translate(${f1(h.x)} ${f1(sy)}) scale(${n2(h.d * Z)} ${n2(Z)})`); put('gun', 'transform', `translate(27 -13) rotate(${deg(local - rec * .16)}) translate(${n2(-9 * rec)} 0)`); rage = 1 + .25 * ease((e - .6) / 1);
      const bx = gx + c * 88 * Z, by = gy + s * 88 * Z, D = Math.hypot(T.x - bx, T.y - by), aims = e > .5 && e < FIRE; see('sight', aims); if (aims) { put('sight', 'd', `M${f1(gx + c * 32 * Z + s * 9.5 * h.d * Z)} ${f1(gy + s * 32 * Z - c * 9.5 * h.d * Z)}L${f1(bx + c * D)} ${f1(by + s * D)}`); put('sight', 'opacity', n2(.55 + .3 * Math.random())); }
      see('scope', e > .75 && e < HIT); if (e > .75 && e < HIT) { const z = mix(2.6, .95, ease((e - .75) / .75)); put('scope', 'transform', `translate(${f1(bx + c * D)} ${f1(by + s * D)}) rotate(${n2(60 * (1 - ease((e - .75) / .8)))}) scale(${n2(z * k)})`); put('scope', 'opacity', n2(ease((e - .75) / .2))); }
      see('muzzle', e > FIRE && e < FIRE + .08); const fl = e > FIRE && e < HIT + .04; see('trace', fl); if (fl) { const p = clamp((e - FIRE) / (HIT - FIRE)), z = Math.max(0, p - .35); put('trace', 'd', `M${f1(mix(bx, T.x, z))} ${f1(mix(by, T.y, z))}L${f1(mix(bx, T.x, p))} ${f1(mix(by, T.y, p))}`); }
      if (e > HIT && !h.step) { h.step = 1; fire(14, T.x, T.y, 300); blast(T.x, T.y, 46); const d = T.x < gx ? -1 : 1; if (h.prey) h.prey.hit(d); else if (mode !== 'off') { rope = null; bitsOf = []; bare = true; vx = d * 190; vy = -260; av = d * 7; mood = 'bad'; moodTill = now + 9; set('fall'); } }
      if (e > FIRE + .05 && e < GO && now > puffAt) { puffAt = now + .09; bit(bx, by, rnd(-6, 6), -rnd(18, 34), 2, '#c9ced9', { grow: 5, full: .8, top: .35 }); }
      if (e > GO + .45 && (h.prey ? !h.prey.busy() : mode === 'off')) return endHunt();
    }
    see('jet', jet); if (jet) { put('jet', 'transform', `translate(${f1(jx)} ${f1(jy)}) scale(${n2(jd * K)} ${n2(K)}) rotate(${deg(ja)})`); put('burn', 'transform', `translate(-66 1) scale(${n2(burn * (1 + .1 * sin(now * 70)))} ${n2(.7 + .3 * burn)}) translate(66 -1)`); see('lift', lift > .03); if (lift > .03) put('lift', 'transform', `translate(0 14) scale(1 ${n2(lift * (.85 + .2 * sin(now * 57)))}) translate(0 -14)`); }
    for (const n of el.foes.querySelectorAll('[data-c="rage"]')) n.setAttribute('opacity', n2(Math.min(1.6, rage) * .62));
    const b = h.boom, u = b ? (now - b.t) / .5 : 2; see('flash', u < .45); see('wave', u < 1); if (u < 1) { put('flash', 'cx', f1(b.x)); put('flash', 'cy', f1(b.y)); put('flash', 'r', f1(b.r * k * (.35 + .5 * u))); put('flash', 'opacity', n2(.95 * (1 - u / .45))); put('wave', 'cx', f1(b.x)); put('wave', 'cy', f1(b.y)); put('wave', 'r', f1(b.r * k * (1 - (1 - u) ** 3))); put('wave', 'stroke-width', f1(9 * k * (1 - u))); put('wave', 'opacity', n2(.8 * (1 - u))); }
  }

  // ---- one frame -> false when there is nothing to show or to wait for
  function tick(ms) {
    const quiet = mode === 'hang' && !busy && !hunt && Math.abs(lenv) < 8 && !bitsOf.length; if (ms - prev < (still.matches ? 400 : quiet ? 30 : 0)) return true;
    const dt = Math.min(.05, (ms - prev) / 1000 || .016); prev = ms; now += dt; box = o.layout(); if (!box) { for (const v of [glowSvg, svg]) v.style.display = 'none'; laid = ''; if (o.auto) { mode = 'off'; hunt = pend = null; } say(); return true; } W = box.W; H = box.H;
    const at = [W, H, box.left, box.top].join(); if (laid !== at) { laid = at; for (const v of [glowSvg, svg]) Object.assign(v.style, { display: 'block', left: box.left + 'px', top: box.top + 'px', width: W + 'px', height: H + 'px' }); } k = o.scale(W);
    think(); if (still.matches) { if (mode === 'hang') { ax = wantX; len = wantY + 14; axv = lenv = 0; rope = mkRope(ax, len); x = ax; y = wantY; a = 0; } acc = 0; } else { acc += dt; while (acc > 1 / 120) { step(1 / 120); acc -= 1 / 120; } }
    draw1(dt); if (hunt) drawHunt(dt); say(); return mode !== 'off' || !!hunt || bitsOf.length > 0 || parts.length > 0 || bits.some((b) => b.life > 0);
  }
  const say = () => { const v = !dead && !pend && !hunt && !leaving && mode !== 'off'; if (v !== told) { told = v; o.onAlive?.(v); } };
  function draw1(dt) {
    const shown = mode !== 'wait' && mode !== 'off', heli = mode === 'heli', seen = o.face?.() || null, K = heli ? k * .8 : k, speed = Math.hypot(vx, vy); if (now > moodTill) mood = '';
    // the light: from the torch in its claw, or the lamp of the helicopter
    const t = aimAt && rectOf(aimAt), cx = t ? t.x + t.w / 2 : 0, cy = t ? t.y + t.h / 2 : 0; if (t && mode === 'hang') { const s = cx < x ? -1 : 1; side += (s - side) * (1 - Math.exp(-dt * 7)); } if (heli) { const s = t ? (cx < x ? -1 : 1) : flip < 0 ? -1 : 1; flip += (s - flip) * (1 - Math.exp(-dt * 6)); }
    const c = cos(a), s = sin(a), hx = heli ? 37 * flip * k : side * 28 * k, hy = heli ? 20 * k : 13 * k, px = x + hx * c - hy * s, py = y + hx * s + hy * c, holds = !bare && (mode === 'hang' || mode === 'fall');
    const rest = heli ? (flip < 0 ? PI - .5 : .5) : side < 0 ? PI - .75 : .75; let to = mode === 'fall' ? a + (side < 0 ? PI : 0) : t ? Math.atan2(cy - py, cx - px) : rest; if (still.matches) aim = to; let d = (to - aim) % (PI * 2); if (d > PI) d -= PI * 2; if (d < -PI) d += PI * 2; aim += d * (1 - Math.exp(-dt * (mode === 'fall' ? 30 : 9)));
    const lit = (holds || heli) && t && !leaving && !stare ? 1 : 0; light += (lit - light) * (1 - Math.exp(-dt * (lit ? 4 : 9))); if (still.matches) light = lit; if (!shown || mode === 'stun' || mode === 'up') light = 0; const on = light > .02;
    see('beam', on); see('spot', on && mode !== 'fall' && t);
    if (on) {
      const nose = (heli ? 9 : 18.6) * k, far = mode === 'fall' || !t ? 260 : Math.max(60, Math.hypot(cx - px, cy - py) - nose), w0 = 6 * k, w1 = mode === 'fall' || !t ? 70 : lim(t.h * .5 + Math.abs(sin(aim)) * t.w * .16, 26, 90), glow = light * (.95 + .05 * sin(now * 17) * sin(now * 5.3));
      put('beam', 'transform', `translate(${f1(px)} ${f1(py)}) rotate(${n2(aim * 180 / PI)}) translate(${f1(nose)} 0)`); put('beam', 'opacity', n2(glow));
      const cone = (m) => `M0 ${f1(-w0 * m)}L${f1(far)} ${f1(-w1 * m)}Q${f1(far + w1 * .55 * m)} 0 ${f1(far)} ${f1(w1 * m)}L0 ${f1(w0 * m)}Z`; put('wide', 'd', cone(1.28)); put('core', 'd', cone(.86));
      motes.forEach((n, i) => { const u = (now * (.035 + i * .006) + i * .37) % 1, w = (w0 + (w1 - w0) * u) * .8; n.setAttribute('cx', f1(u * far)); n.setAttribute('cy', f1(w * sin(now * .5 + i * 2.3))); n.setAttribute('opacity', n2(.75 * sin(u * PI))); });
      if (t) { put('spot', 'cx', f1(cx)); put('spot', 'cy', f1(cy)); put('spot', 'rx', f1(t.w * .66)); put('spot', 'ry', f1(t.h * 1.05)); put('spot', 'opacity', n2(glow)); }
    }
    see('torch', holds); if (holds) put('torch', 'transform', `translate(${f1(px)} ${f1(py)}) rotate(${n2(aim * 180 / PI)}) scale(${n2(k)} ${n2(cos(aim) < 0 ? -k : k)})`);
    // ropes
    if (hunt?.hot && rope) { const q = rope[hunt.cut]; hunt.px = q.x; hunt.py = q.y; }
    const rs = [rope, ...bitsOf.map((r) => r.p)].filter(Boolean).slice(0, 2); for (let i = 0; i < 2; i++) { const d2 = rs[i] ? path(rs[i] === rope ? rope.map((q, j) => { const w = still.matches ? 0 : lim(len / 70, 0, 6.5) * sin(j / N * PI) * sin(j * .62 - now * 1.9); return { x: q.x + w, y: q.y }; }) : rs[i]) : ''; lines[i * 2].setAttribute('d', d2); lines[i * 2 + 1].setAttribute('d', d2); }
    const free = mode === 'hang' && !hunt && !leaving; see('cut', free); if (free) put('cut', 'd', lines[0].getAttribute('d'));
    // the crab: what its claws, legs and eyes do
    const e = now - t0, want = { clawL: 0, clawR: 0, look: 0, down: 0, play: busy ? 1 : 0, rec: seen === 'recording' ? 1 : 0, tv: seen && seen !== 'recording' ? 1 : 0 }, legs = (f) => { for (const n of LEGS) want[n] = f(+n[1], n[0] === 'L' ? -1 : 1); }; let shut = now % 3.9 < .15 ? sin(now % 3.9 / .15 * PI) : 0, sq = 1, turn = 0, big = 1, shake = 0;
    if (want.tv) level = o.level?.() || 0;
    if (stare) { const q = Math.atan2(stare.y - y - 20 * k, stare.x - x); want.look = 5 * cos(q); want.down = 4.4 * sin(q); shut = 0; } else if (t) { const q = Math.atan2(cy - y, cx - x); want.look = 4 * cos(q); want.down = 3.6 * sin(q); } else want.look = 3.4 * sin(now * .6);
    if (mode === 'hang') {
      const climb = Math.min(1, Math.abs(lenv) / 90); legs((i, d) => -5 + 4 * sin(now * 1.6 + i * .9 + d) + lim(vx * d * .05, -12, 12) + climb * 13 * sin(now * 17 + i * PI)); want[side < 0 ? 'clawL' : 'clawR'] = -16; want[side < 0 ? 'clawR' : 'clawL'] = climb > .3 ? 12 * sin(now * 15) : 5 * sin(now * 1.3);
      if (busy && !stare) { const q = snap((now % 1.3) / 1.3 / .6); turn = q * 120; big = 1 - .12 * sin(q * PI); } if (mood === 'ok') { want.clawL = -18 * Math.abs(sin(now * 11)); want.clawR = -18 * Math.abs(cos(now * 11)); legs((i) => 12 * sin(now * 14 + i)); }
      if (stare) { shake = .9 * sin(now * 61); want.play = 0; legs((i, d) => 9 * sin(now * 40 + i * 1.9 + d)); want[side < 0 ? 'clawR' : 'clawL'] = -20 + 5 * sin(now * 38); } // it sees what is coming
    } else if (mode === 'fall') { want.look = 0; want.down = -3; shut = 0; want.play = 0; want.clawL = -20 + 14 * sin(now * 32); want.clawR = -20 - 14 * sin(now * 32); legs((i, d) => 16 * sin(now * 36 + i * 1.7 + d)); sq = 1 + Math.min(.16, speed / 5200); }
    else if (heli) { if (stare) want.play = 0; want.clawL = 5 * sin(now * 2.2); want.clawR = -5 * sin(now * 2.2); legs(() => 0); }
    else if (mode === 'stun') { shake = e < .35 ? 2.4 * sin(now * 70) * (1 - e / .4) : 0; want.clawL = -22; want.clawR = -22; legs((i, d) => 14 * sin(now * 30 + i * 2 + d)); }
    else if (mode === 'up') { want.play = 0; want.down = -4; want.clawL = -10; want.clawR = -10; legs((i, d) => -9 + 6 * sin(now * 9 + i * 1.1 + d)); if (now > puffAt && e < 1) { puffAt = now + .12; smoke(1, x, y + 34 * k); } }
    for (const n in soft) soft[n] += ((want[n] ?? 0) - soft[n]) * (1 - Math.exp(-dt * (LEGS.includes(n) ? 26 : 14)));
    see('crab', shown); const kick = heli ? .5 * sin(now * 60) : 0; // the helicopter shakes a little
    if (shown) put('crab', 'transform', heli ? `translate(${f1(x)} ${f1(y + kick)}) rotate(${n2(a * 180 / PI)}) scale(${n2(K)}) translate(${n2(6 * flip)} -26)` : mode === 'fall' ? `translate(${f1(x)} ${f1(y)}) rotate(${n2(a * 180 / PI)}) scale(${n2(K / sq)} ${n2(K * sq)})` : `translate(${f1(x + shake)} ${f1(y)}) rotate(${n2(a * 180 / PI)}) scale(${n2(K)})${mode === 'stun' || mode === 'up' ? ' translate(0 -8)' : ''}`);
    see('ring', holds); const eyes = !mood || (seen && mode === 'hang' && !hunt); for (const n of ['bar', 'eye', 'tv', 'glow', 'dot']) see('p:' + n, eyes); see('ok', !eyes && mood === 'ok'); see('bad', !eyes && mood === 'bad');
    const A = attrs(S, { ...REST, ...soft, shut, turn, big, level, glow: .5 + .5 * cos(now * 3.9) }); for (const n in A) for (const m in A[n]) put('p:' + n, m, A[n][m]);
    wingsOn = mode === 'up' ? Math.min(1.2, wingsOn + dt * 5) : 0; see('wingL', wingsOn > 0); see('wingR', wingsOn > 0); if (wingsOn) { const f = -8 + 34 * sin(now * 27), w = over(wingsOn); put('wingR', 'transform', `translate(13 20) rotate(${n2(f)}) scale(${n2(w)})`); put('wingL', 'transform', `translate(-13 20) scale(-1 1) rotate(${n2(f)}) scale(${n2(w)})`); }
    // the helicopter, whole or in pieces
    const broken = parts.length > 0; see('hb', heli || broken); see('hf', heli || broken); see('boom', heli && !hunt && !leaving); see('cabin', heli);
    if (heli) { const T = `translate(${f1(x)} ${f1(y + kick)}) rotate(${n2(a * 180 / PI)}) scale(${n2(flip * k)} ${n2(k)})`; for (const n of ['hb', 'hf', 'boom']) put(n, 'transform', T); for (const n in PART) { put(n, 'transform', ''); see(n, true); } const la = flip < 0 ? PI - aim + a : aim - a; put('lamp', 'transform', 'translate(37 20)'); put('lampturn', 'transform', `rotate(${n2(la * 180 / PI)})`); }
    else if (broken) { put('hb', 'transform', ''); put('hf', 'transform', ''); for (const n in PART) see(n, parts.some((p) => p.n === n)); for (const p of parts) { put(p.n, 'transform', `translate(${f1(p.x)} ${f1(p.y)}) rotate(${n2(p.a * 180 / PI)}) scale(${n2(p.f * k)} ${n2(k)})${p.n === 'lamp' ? '' : ` translate(${-p.cx} ${-p.cy})`}`); if (p.n !== 'mast' && Math.random() < dt * 7) smoke(1, p.x, p.y); } }
    if (heli || broken) { put('rotor', 'transform', `scale(${n2(cos(now * 31))} 1)`); put('trot', 'transform', `rotate(${Math.round(now * 1500 % 360)})`); }
    drawBits(dt);
  }
  return {
    tick, layers: [glowSvg, svg],
    aim(id, list = id ? [id] : [], works = !!id) { target = id; running = list; busy = works; }, // the step it stays with, all steps that run, and whether something runs at all
    feel(m, sec) { if (mode !== 'stun' && !dead) { mood = m; moodTill = now + sec; } },
    enter(kind) { leaving = false; bitsOf = []; parts = []; x = W / 2; later(kind === 'heli' ? 'fly' : 'hang', .05); placedFor = ''; }, // 'hang' comes down on a rope, 'heli' flies in from the side
    leave() { leaving = true; }, busy: () => mode !== 'off', // it goes up and out of the picture, then onGone(x)
    // get rid of it. prey: a crab that somebody else draws (it stands on a step): { at() -> { x, y }, hit(direction) }
    kill(prey) { if (dead || hunt) return; if (still.matches) { dead = true; rope = null; set('off'); o.onDead?.(); return; } leaving = false; if (prey) attack('sniper', prey); else pend = true; prev = prev || performance.now(); },
    revive() { if (mode !== 'off' || hunt) again = true; else dead = again = false; }, isDead: () => dead || !!pend || !!hunt,
    wake() { prev = performance.now(); }, state: () => ({ mode, x, y, target, aimAt, W, H, wantX, wantY, len, light, a, dead, hunt: hunt?.kind || null }),
  };
}
// The button that does it: a skull in the dark. Its eyes light up when you come near, and it opens its mouth when pressed (crab-rig.css).
const SKULL = '<svg viewBox="0 0 48 48" aria-hidden="true"><defs><radialGradient id="sk-b" cx=".42" cy=".28" r=".85"><stop offset="0" stop-color="#f6efe4"/><stop offset=".55" stop-color="#cfc3b4"/><stop offset="1" stop-color="#7d7168"/></radialGradient><radialGradient id="sk-e"><stop offset="0" stop-color="#ffd0c4"/><stop offset=".3" stop-color="#ff3b2a"/><stop offset="1" stop-color="#ff2a1f" stop-opacity="0"/></radialGradient></defs>'
  + '<g class="sk-jaw"><path d="M15.500 33.500C15.500 41 18.500 44.500 24 44.500C29.500 44.500 32.500 41 32.500 33.500L29 35.500H19Z" fill="#a89b8e"/><path d="M18.500 35.800v3.400M21.300 36.400v3.800M24 36.500v4M26.700 36.400v3.800M29.500 35.800v3.400" stroke="#1a1214" stroke-width="1.100" stroke-linecap="round"/></g>'
  + '<path d="M24 4C13 4 6.500 11.500 6.500 21C6.500 25.600 8 28.600 10.500 30.600C12 31.800 12.400 33 12.600 34.600C12.900 36.400 14 37.200 16 37.200H32C34 37.200 35.100 36.400 35.400 34.600C35.600 33 36 31.800 37.500 30.600C40 28.600 41.500 25.600 41.500 21C41.500 11.500 35 4 24 4Z" fill="url(#sk-b)"/>'
  + '<path d="M11.500 21.500C12 18 18.500 18.300 20.600 21.300C22 23.600 20.800 28.800 16.800 29.200C12.800 29.500 11.200 25.600 11.500 21.500ZM36.500 21.500C36 18 29.500 18.300 27.400 21.300C26 23.600 27.200 28.800 31.200 29.200C35.200 29.500 36.800 25.600 36.500 21.500Z" fill="#120b0d"/><path d="M24 27.200C22.800 28.800 21.600 31 22.100 31.900C22.600 32.700 23.500 32 24 31.200C24.500 32 25.400 32.700 25.900 31.900C26.400 31 25.200 28.800 24 27.200Z" fill="#1a1214"/>'
  + '<path d="M18.500 33.800v3.400M21.300 34v3.200M24 34v3.200M26.700 34v3.200M29.500 33.800v3.400" stroke="#1a1214" stroke-width="1" stroke-linecap="round"/><path d="M29 6.500L26.800 10.200L29.300 12.200L27.600 15.400" fill="none" stroke="#6d6058" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"/>'
  + '<g class="sk-eyes"><circle cx="16.400" cy="24.200" r="4.800" fill="url(#sk-e)"/><circle cx="31.600" cy="24.200" r="4.800" fill="url(#sk-e)"/></g></svg>';
export { createRig, SKULL };
