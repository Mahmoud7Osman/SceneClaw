// The logo crab, out on the canvas: it leaves the top bar when something runs, travels to the node at work, shows how it went, and goes home when all is quiet.
// It stands on the node, hangs beside it on a rope, or flies a helicopter next to it: the last two are drawn by the rig (crabRig.js), which also has the attackers of the skull button.
// kill(): it is got rid of, and stays away until somebody starts something new. feed(runs) turns the polled run list into a short queue of things to do; tick() draws one frame. No React and no timers in here: one clock, one <svg> whose
// parts are moved by attributes. Everything is in canvas (flow) coordinates, so it pans and zooms with the nodes.
import { SHAPES, REST, steps, draw, attrs } from './crab.js';

const S = SHAPES.big, FEET = SHAPES.feet - .1, MID = 17.7, SIZE = .95; // in crab units: the feet line in the logo's box, half its height, its size on the canvas
const WHITE = '#fff3ea', RED = '#e2502f', GREEN = '#6ee7a8';
const CONTAINERS = new Set(['pipeline', 'iterate', 'repeat', 'delay']); // runs that mostly wait for other runs: the crab prefers the node that does the work
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), mix = (a, b, k) => a + (b - a) * k, n2 = (x) => Math.round(x * 100) / 100;
const smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); }, back = (x) => { x = clamp(x) - 1; return 1 + 2.7 * x ** 3 + 1.7 * x ** 2; }, sin = Math.sin, PI2 = Math.PI * 2;
const snap = (x) => { x = clamp(x); return x < .5 ? 8 * x ** 4 : 1 - (-2 * x + 2) ** 4 / 2; };
const rnd = (a, b) => a + Math.random() * (b - a), any = (list, not) => { let l = list.filter((x) => x !== not); if (!l.length) l = list; return l[Math.floor(Math.random() * l.length)]; };
export const WAYS = ['jump', 'flip', 'wings', 'jet', 'chute'], STAYS = ['stand', 'hang', 'heli'];
const FOLLOWS = 4000; // a step that starts within this time after a step before it belongs to the same run of the workflow
let bag = [], killedAt = 0; // kept while the page is open: the three ways to stay come in turns, and a crab that was got rid of does not come back with another tab
const drawStay = () => { if (!bag.length) bag = [...STAYS].sort(() => Math.random() - .5); return bag.pop(); };

const WING = 'M0 3C3 -11 15 -21 32 -21C31 -15.6 28.6 -12.8 25 -11.6C26.6 -11.2 27.8 -10.5 28.4 -9.6C26.2 -5.4 22.4 -3.6 18.2 -3.2C19.4 -2.6 20.1 -1.8 20.4 -.9C14.6 4.6 5 7 0 3Z';
const wing = (k) => `<g data-c="wing${k}"><path d="${WING}" fill="${WHITE}"/><path d="M4 1.6C10 -5.4 17 -8.6 25 -11.6M5.4 3C10 .6 14 -1.6 18.2 -3.2" fill="none" stroke="#e0b9a6" stroke-width="1.3" stroke-linecap="round"/></g>`;
const gore = (a, b, c) => `<path d="M0 -106C${a * .72} -106 ${a} -96 ${a} -80Q${(a + b) / 2} -85.5 ${b} -80C${b} -96 ${b * .72} -106 0 -106Z" fill="${c}"/>`;
const CHUTE = `<g data-c="chute"><path d="M-33 -80L-24.6 -31M-19.8 -81L-24.6 -31M-6.6 -81.6L-24.6 -31M33 -80L24.6 -31M19.8 -81L24.6 -31M6.6 -81.6L24.6 -31" stroke="#ffffff8c" stroke-width=".7" fill="none"/>`
  + gore(-33, -19.8, RED) + gore(-19.8, -6.6, WHITE) + gore(-6.6, 6.6, RED) + gore(6.6, 19.8, WHITE) + gore(19.8, 33, RED) + '<path d="M-24 -95C-18 -102.4 -9 -104.6 0 -104.6" stroke="#ffffff70" stroke-width="1.6" stroke-linecap="round" fill="none"/></g>';
const FLAME = `<g data-c="flame"><path d="M-6.4 -13.6h12.8l-1.8 6.4h-9.2Z" fill="#3a2c31"/><g data-c="fire"><path d="M-4.8 0C-5.6 7 -2.6 11 0 17.6C2.6 11 5.6 7 4.8 0Z" fill="#ff8a3d"/><path d="M-2.6 0C-3 4 -1.4 6.6 0 10C1.4 6.6 3 4 2.6 0Z" fill="#fff0b8"/></g></g>`;
// what its screen can show instead of the two eyes (in the 128-unit space of crab.js)
const FACES = `<g data-c="ok"><path d="M49 62.6L59.6 73L80 51" fill="none" stroke="${GREEN}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" pathLength="1" stroke-dasharray="1.02" data-c="tick"/></g>`
  + `<g data-c="bad"><path d="M46.5 56.5l11 11m0 -11l-11 11M70.5 56.5l11 11m0 -11l-11 11" stroke="#ff9d8a" stroke-width="5.4" stroke-linecap="round"/></g><rect data-c="noise" x="38.6" width="50.8" height="3" fill="#ffd9cf"/>`
  + `<g data-c="bar"><rect x="46" y="71.6" width="36" height="2.8" rx="1.4" fill="#ffffff2e"/><rect data-c="fill" x="46" y="71.6" width="0" height="2.8" rx="1.4" fill="${WHITE}"/></g>`;
const BITS = 18, FACE = new Set(['bar', 'eye', 'play', 'tri', 'tv', 'level', 'glow', 'dot']);
export const markup = (id = 'canvascrab') => `<g data-c="bits">${'<path display="none"/>'.repeat(BITS)}</g><g data-c="root" display="none"><g data-c="body">${CHUTE}${wing('L')}${wing('R')}${FLAME}`
  + `<g transform="translate(-32 ${-FEET})">${draw('big', attrs(S, REST), { tile: false, id })}<g transform="translate(0 -2.8) scale(.5)">${FACES}</g></g></g></g>`;

// svg: holds markup(). rf: React Flow (positions). logoAt(): where the logo is, in canvas coordinates. onOut(bool): it left / is back in the logo. nudge(id): the node it landed on.
export function createCrab({ svg, rf, logoAt, onOut = () => {}, nudge = () => {}, face: faceOf = () => null, level: levelOf = () => 0, way: wayOf, stay: stayOf, rig: makeRig, toPx = (p) => p, toFlow = (p) => p, skyAt = () => ({ y: 0 }), floorAt = () => 1e4, onAlive = () => {} }) {
  const el = {}, last = new Map(); svg.querySelectorAll('[data-c]').forEach((n) => { el[n.dataset.c] = n; }); svg.querySelectorAll('[data-p]').forEach((n) => { el['p:' + n.dataset.p] = n; });
  const put = (k, a, v) => { const key = k + a; if (last.get(key) !== v) { last.set(key, v); el[k]?.setAttribute(a, v); } }, show = (k, on) => put(k, 'display', on ? 'inline' : 'none');
  const seen = new Map(), live = new Map(), queue = []; let first = true, felt = '', where = {}, drawn = 0; const born = Date.now();
  // mode: 'home' (in the logo), 'air' (on its way to `goal`: a node, 'home', or 'sky' = out at the top), 'ground' (on the node `on`), 'rig' (rope or helicopter beside `on`), 'rigout' (leaving that
  // by the top, then on to `after`), 'shot' (hit, falling), 'dead' (gone until the next run)
  let mode = 'home', on = null, goal = null, now = 0, t0 = 0, act = 'idle', actAt = 0, actEnd = 0, holdTill = 0, landAt = -9, cameAt = -9, seat = .5, seatTo = .5, way = 'jump', lastWay = '', turn = 0, big = 1, level = 0, dur = 1, lead = 0, from = { x: 0, y: 0 }, at = { x: 0, y: 0 }, k = SIZE, puffAt = 0, workTill = 0, lastWork = '', okKind = 'flip', walk = 0, leaving = 0, stay = 'stand', stayFor = 0, after = null, doomed = false, comeBack = false, sv = { x: 0, y: 0, a: 0, v: 0 }, told = null;
  const LEGS = Object.keys(REST).filter((x) => /^[LR]\d$/.test(x)), limp = Object.fromEntries(LEGS.map((x) => [x, 0])), all = (a) => Object.fromEntries(LEGS.map((x) => [x, a])), each = (f) => Object.fromEntries(LEGS.map((x) => [x, f(+x[1], x[0] === 'L' ? -1 : 1)])); // legs: degrees outward
  const soft = { clawL: 0, clawR: 0, look: 0, down: 0, lean: 0, walk: 0, play: 0, rec: 0, tv: 0, ...limp }; // eased toward what each act asks for, so acts blend into each other

  // ---- small bits: dust, sparkles, smoke ----
  const bits = Array.from(el.bits.children, (n) => ({ n, life: 0 })); let nextBit = 0;
  const SHAPE = { dot: 'M-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0Z', play: 'M-.8 -1L1.1 0L-.8 1Z' };
  const bit = (x, y, vx, vy, r, c, o = {}) => { const b = bits[nextBit++ % BITS]; Object.assign(b, { x, y, vx, vy, r, g: 0, grow: 0, spin: 0, a: rnd(0, 360), full: .6, top: .8, ...o }); b.life = b.full; b.n.setAttribute('d', SHAPE[o.shape || 'dot']); b.n.setAttribute('fill', c); b.n.setAttribute('display', 'inline'); };
  const dust = (n) => { for (let i = 0; i < n; i++) { const d = i % 2 ? 1 : -1; bit(at.x + d * rnd(8, 20) * k, at.y - 1, d * rnd(20, 60), -rnd(5, 24), rnd(1.6, 3), '#d8cfd0', { grow: 5, full: .45, top: .4 }); } };
  const sparkle = () => { for (let i = 0; i < 11; i++) { const a = -Math.PI / 2 + rnd(-1.25, 1.25), v = rnd(70, 150); bit(at.x, at.y - 30 * k, Math.cos(a) * v, Math.sin(a) * v, rnd(1.8, 3.4), any([GREEN, WHITE, '#ff9a75']), { g: 230, spin: rnd(-400, 400), full: rnd(.6, .95), top: 1, shape: i % 3 ? 'play' : 'dot' }); } };
  const smoke = (n, x = 0) => { for (let i = 0; i < n; i++) bit(at.x + x + rnd(-7, 7) * k, at.y - rnd(20, 30) * k, rnd(-7, 7), -rnd(16, 30), rnd(2, 3.4), '#8d8488', { grow: 5, full: rnd(.8, 1.3), top: .42 }); };
  const drawBits = (dt) => { for (const b of bits) if (b.life > 0) { b.life -= dt; if (b.life <= 0) { b.n.setAttribute('display', 'none'); continue; } b.vy += b.g * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.r += b.grow * dt; b.a += b.spin * dt;
    b.n.setAttribute('transform', `translate(${n2(b.x)} ${n2(b.y)}) rotate(${Math.round(b.a)}) scale(${n2(b.r)})`); b.n.setAttribute('opacity', n2(b.top * Math.min(1, b.life / b.full * 1.8))); } };
  const bitsLeft = () => bits.some((b) => b.life > 0);

  const rig = makeRig?.({ onGone: (px) => { at = { x: toFlow({ x: px, y: 0 }).x, y: skyAt().y - 30 * k }; const to = after; after = null; if (to === 'home' || !to) { mode = 'home'; on = null; act = 'idle'; onOut(false); } else { mode = 'ground'; on = null; fly(to, ['wings', 'chute']); } }, onDead: () => die() });
  // ---- where things are ----
  const box = (id) => { const n = id && rf.getInternalNode(id); return n?.measured?.width ? { x: n.internals.positionAbsolute.x, y: n.internals.positionAbsolute.y, w: n.measured.width } : null; };
  const spot = (id, s = seat) => { if (id === 'home') return logoAt(); if (id === 'sky') return { x: from.x + 30, y: skyAt().y - 50 * k }; const b = box(id); if (!b) return null; const edge = Math.min(b.w / 2, 27 * k); return { x: b.x + clamp(b.w * s, edge, b.w - edge), y: b.y }; };
  const placeOf = (r) => r.node || (r.kind === 'pipeline' ? where.startId : r.kind === 'render' || r.kind === 'export' ? where.finishId : null);
  const busyAt = (id) => { for (const r of live.values()) if (r.node === id) return r; return null; };
  const best = () => { const l = [...live.values()].filter((r) => box(r.node)).sort((a, b) => b.at - a.at); return l.find((r) => !CONTAINERS.has(r.kind)) || l[0] || null; };

  // ---- what happened since the last poll ----
  function feed(runs, ids) {
    where = ids; const ev = []; const born2 = first && killedAt > 0; let fresh = null;
    for (const r of runs) {
      const node = placeOf(r); if (!node) continue; const before = seen.get(r.id); if (before === r.status && r.status !== 'running') continue; seen.set(r.id, r.status);
      if (killedAt && r.startedAt > killedAt && before === undefined && !r.parent && !follows(r, runs)) fresh = node; if (r.status === 'running') live.set(r.id, { node, kind: r.kind, at: r.startedAt || 0, progress: r.progress }); else live.delete(r.id);
      if (first || (before === undefined && r.status !== 'running' && (r.endedAt || r.startedAt || 0) < born - 3000)) continue; // over before the canvas was opened
      if (before === undefined) ev.push({ k: 'go', node, at: r.startedAt || 0 });
      if (r.status !== 'running') ev.push({ k: 'end', node, at: r.endedAt || (r.startedAt || 0) + 1, ok: r.status === 'done' ? true : r.status === 'failed' ? false : null });
    }
    const ids2 = new Set(runs.map((r) => r.id)); for (const id of live.keys()) if (!ids2.has(id)) live.delete(id); if (seen.size > 3000) for (const id of seen.keys()) if (!ids2.has(id)) seen.delete(id);
    if (born2 && !fresh) { first = false; doomed = true; mode = 'dead'; queue.length = 0; return; } // got rid of before this project was opened: still away
    if (fresh) { killedAt = 0; comeBack = doomed; } if (doomed) { queue.length = 0; if (comeBack && mode === 'dead') rise(); else if (mode === 'dead' && !live.size) onOut(false); return; }
    if (first) { first = false; const b = best(); if (b) queue.push({ k: 'go', node: b.node }); return; }
    queue.push(...ev.sort((a, b) => a.at - b.at));
    // a fast chain or loop: it does not visit every node of it, only the last ones (a failure is never skipped)
    let gos = queue.filter((q) => q.k === 'go').length;
    while (gos > 2) { const i = queue.findIndex((q) => q.k === 'go'); const { node } = queue[i]; queue.splice(i, 1); gos--; const j = queue.findIndex((q, x) => x >= i && q.k === 'end' && q.node === node); if (j >= 0 && queue[j].ok !== false && !queue.slice(i, j).some((q) => q.k === 'go' && q.node === node)) queue.splice(j, 1); }
  }

  // ---- what to do next ----
  const start = (name, time = 1e9) => { act = name; actAt = now; actEnd = now + time; };
  // the next place. Now and then (and always when it leaves the logo) it chooses anew between standing on the node, the rope and the helicopter
  function travel(to) {
    if (to !== 'home' && !box(to)) return false;
    if (!rig) return fly(to);
    if (to === 'home') { if (mode !== 'rig') return fly(to); mode = 'rigout'; after = 'home'; rig.leave(); return true; }
    const was = mode === 'home' ? null : mode === 'rig' ? stay : 'stand'; if (was === null || stayFor-- <= 0) { stay = stayOf?.() || drawStay(); stayFor = Math.floor(rnd(2, 5)); } else stay = was;
    if (mode === 'rig') { if (stay === was) { on = to; start(busyAt(on) ? 'work' : 'idle'); holdTill = now + .7; return true; } mode = 'rigout'; after = to; rig.leave(); return true; } // to another kind of stay: up and out first
    if (stay === 'stand') return fly(to); if (mode === 'home') { onOut(true); return hangOn(to); } after = to; return fly('sky', ['wings']);
  }
  function hangOn(to) { mode = 'rig'; on = to; goal = null; rig.enter(stay); start(busyAt(on) ? 'work' : 'idle'); holdTill = now + 1.2; return true; }
  function fly(to, ways) {
    seatTo = rnd(.34, .66); const b = spot(to, seatTo); if (!b) return false; if (mode === 'home') { at = { ...logoAt() }; onOut(true); }
    const d = Math.hypot(b.x - at.x, b.y - at.y), rush = queue.length > 1;
    const list = ways || (mode === 'home' ? ['wings', 'jet', 'chute'] : to === 'home' ? ['wings', 'jet'] : rush || d < 130 ? ['jump', 'flip'] : WAYS);
    way = wayOf?.(list) || any(list, lastWay); lastWay = way; from = { ...at }; goal = to; t0 = now; lead = mode === 'home' ? 0 : act === 'bad' ? .5 : .2; leaving = act === 'bad' ? 1 : 0;
    dur = { jump: clamp(.42 + d / 1500, .5, .95), flip: clamp(.5 + d / 1400, .62, 1.05), wings: clamp(.9 + d / 700, 1.1, 2.2), jet: clamp(.8 + d / 800, 1, 2), chute: clamp(1.7 + d / 900, 1.9, 3) }[way]; if (rush) dur *= .8;
    mode = 'air'; walk = 0; return true;
  }
  function land() {
    if (goal === 'home') { mode = 'home'; on = null; goal = null; act = 'idle'; onOut(false); return; }
    if (goal === 'sky') { const to = after; after = null; if (box(to)) hangOn(to); else { mode = 'ground'; on = null; } return; }
    mode = 'ground'; on = goal; goal = null; seat = seatTo; landAt = cameAt = now; dust(way === 'chute' || way === 'wings' ? 4 : 7); nudge(on, way === 'jump' || way === 'flip' ? 5 : 3);
    start(busyAt(on) ? 'work' : 'idle'); workTill = 0; holdTill = now + (queue.length > 1 ? .3 : .5);
  }
  function think() {
    if (doomed || (mode !== 'home' && mode !== 'ground' && mode !== 'rig')) return;
    if (mode !== 'home' && !box(on)) { on = null; if (!queue.some((q) => q.k === 'go' && box(q.node))) { const b = best(); if (!travel(b ? b.node : 'home')) { mode = 'home'; onOut(false); } return; } } // its node was deleted
    if (now < holdTill) return;
    while (queue.length) {
      const q = queue[0];
      if (q.k === 'go') { queue.shift(); if (q.node === on) { if (busyAt(on) && act !== 'work') { if (act === 'bad' && travel(on)) return; start('work'); } continue; } if (box(q.node) && travel(q.node)) return; continue; }
      if (q.node !== on) { if (q.ok === false && box(q.node) && travel(q.node)) return; queue.shift(); continue; } // it was somewhere else: only a failure is worth the trip
      queue.shift(); if (busyAt(on)) continue; // another run of the same node is still going
      if (q.ok === null) { start('idle'); holdTill = now + .6; return; } // stopped by you: nothing to show
      const rush = queue.length > 0; start(q.ok ? 'ok' : 'bad', q.ok ? (rush ? .8 : 1.7) : rush ? 1.7 : 4.6); okKind = any(['flip', 'hops']); holdTill = q.ok ? actEnd : now + 1.7; if (q.ok) puffAt = 0; else puffAt = now + .5; return;
    }
    if (mode === 'home') { const b = best(); if (b && !first) travel(b.node); return; }
    const mine = busyAt(on), b = best();
    if (mine) { // it stays with its node while that one works, unless the node only waits for others and one of those is known
      if (b && b.node !== on && CONTAINERS.has(mine.kind) && !CONTAINERS.has(b.kind) && travel(b.node)) return;
      if (act !== 'work') { if (act === 'bad' && travel(on)) return; start('work'); workTill = 0; } return;
    }
    if (act === 'work') { start('idle'); holdTill = now + .8; return; }
    if (act !== 'idle' && now < actEnd) return; // still showing how it went
    if (act === 'ok') { start('idle'); holdTill = now + (b ? (CONTAINERS.has(b.kind) ? 1.6 : .1) : .9); return; }
    travel(b ? b.node : 'home');
  }

  // ---- the skull button ----
  // did this run start because of a step before it? The canvas only knows runs and wires: some step upstream of it runs, or ended a moment before
  function follows(r, runs) {
    const id = placeOf(r), up = new Set(), todo = [id]; while (todo.length) { const x = todo.pop(); for (const e of where.edges || []) if (e.target === x && !up.has(e.source)) { up.add(e.source); todo.push(e.source); } }
    return runs.some((q) => q !== r && up.has(placeOf(q)) && q.startedAt <= r.startedAt && (q.status === 'running' || (q.endedAt || q.startedAt) > r.startedAt - FOLLOWS));
  }
  const alive = () => !!rig && !doomed && mode !== 'home' && mode !== 'dead' && goal !== 'home' && after !== 'home';
  const tell = () => { const v = alive(); if (v !== told) { told = v; onAlive(v); } };
  function kill() {
    if (!alive()) return; doomed = true; comeBack = false; killedAt = Date.now(); queue.length = 0; tell();
    if (mode === 'rig' || (mode === 'rigout' && rig.busy())) { mode = 'rig'; after = null; rig.kill(); return; }
    if (goal === 'sky') { const to = after; after = null; from = { ...at }; if (box(to)) fly(to, ['wings']); }
    rig.kill({ at: () => { const p = toPx({ x: at.x, y: at.y - 20 * k }); return p; }, hit: shoot, busy: () => mode === 'shot' });
  }
  function shoot(d) { if (mode === 'home' || mode === 'dead') return die(); mode = 'shot'; act = 'bad'; const z = 1 / (rf.getZoom() || 1); sv = { x: d * 210 * z, y: -330 * z, a: soft.lean, v: d * 420, g: 1500 * z, t: now }; }
  function die() { mode = 'dead'; on = goal = after = null; act = 'idle'; if (comeBack) rise(); else if (!live.size) onOut(false); }
  function rise() { doomed = comeBack = false; mode = 'home'; onOut(false); holdTill = now + .6; rig?.revive(); const b = best(); if (b) queue.push({ k: 'go', node: b.node }); }

  // ---- one frame ----
  function tick(ms) {
    if (mode === 'ground' && act === 'work' && ms - drawn < 30) return true; drawn = ms; // long work: half the frames are enough
    const t = ms / 1000, dt = clamp(t - now, 0, .05); if (!now) now = t; now = t; think();
    drawBits(dt); tell(); if (mode === 'home' || mode === 'dead') { show('root', false); return bitsLeft() || (mode === 'home' && queue.length > 0); }
    if (mode === 'rig' || mode === 'rigout') { show('root', false); const l = [...live.values()].map((r) => r.node); rig.aim(on, busyAt(on) ? [on] : l.length ? l : [on], act === 'work'); if (act !== felt) { felt = act; if (act === 'ok' || act === 'bad') rig.feel(act, actEnd - now); } return true; } felt = '';
    k = SIZE * clamp(.75 / (rf.getZoom() || 1), 1, 1.9);
    const want = { clawL: 0, clawR: 0, look: 0, down: 0, lean: 0, walk: 0, play: 0, rec: 0, tv: 0, ...limp }, legs = (o) => Object.assign(want, o); let spin = 0, sx = 1, sy = 1, up = 0, shut = 0, dx = 0, face = 'eyes', tick1 = 0, noise = -1, wings = 0, flap = 0, chute = 0, fire = 0, pivot = -MID, floor = 0, swing = 0;
    const blink = (every, u = t % every) => (u < .16 ? sin(u / .16 * Math.PI) : 0);
    if (mode === 'air') {
      const e = now - t0, p = clamp((e - lead) / dur), b = spot(goal, seatTo); if (!b) { goal = box(best()?.node) ? best().node : 'home'; return true; }
      const dir = clamp((b.x - from.x) / 160, -1, 1); want.look = 4 * dir; want.play = goal === 'home' ? 0 : 1;
      if (e < lead) { // getting ready: up from its back after a failure, then a crouch
        const s = on && spot(on); if (s) { at.x = s.x + soft.walk; at.y = s.y; from = { ...at }; }
        if (leaving) { const q = smooth(e / .32); spin = 180 * (1 - q); up = 7 * sin(q * Math.PI); } const c = smooth((e - (lead - .2)) / .14); sy = 1 - .26 * c; sx = 1 + .16 * c; pivot = 0; if (leaving && c === 0) pivot = -MID; want.clawL = 14 * c; want.clawR = -14 * c; want.down = 3; legs(all(11 * c));
      } else {
        const d = Math.hypot(b.x - from.x, b.y - from.y);
        if (way === 'jump' || way === 'flip') { const h = clamp(46 + d * .16, 50, 170) + Math.max(0, from.y - b.y) * .1; at.x = mix(from.x, b.x, p); at.y = mix(from.y, b.y, p) - h * 4 * p * (1 - p); const v = Math.abs(1 - 2 * p); sy = 1 + .16 * v; sx = 1 - .1 * v; want.lean = 12 * dir * (1 - 2 * p); want.clawL = -20; want.clawR = 20; legs(p < .5 ? all(-11) : all(9)); if (way === 'flip') legs(all(-20)); if (way === 'flip') spin = 360 * snap(clamp((p - .08) / .84)) * (dir < 0 ? -1 : 1); }
        else if (way === 'wings') { const q = smooth(p), h = 46 + d * .1; at.x = mix(from.x, b.x, q); at.y = mix(from.y, b.y, q) - h * sin(p * Math.PI) - 5 * sin(e * 13) * sin(p * Math.PI); wings = back(p / .14) * (1 - smooth((p - .93) / .07)); flap = sin(e * 26); want.lean = 11 * dir * sin(p * Math.PI); want.clawL = 6; want.clawR = -6; legs(each((i, s) => -9 - 7 * dir * s + 6 * sin(e * 9 + i * 1.1 + s))); }
        else if (way === 'jet') { const H = 70 + d * .22, q = smooth(p), c = (a, u, v, z) => a * (1 - q) ** 3 + 3 * u * q * (1 - q) ** 2 + 3 * v * q * q * (1 - q) + z * q ** 3; at.x = c(from.x, mix(from.x, b.x, .1), mix(from.x, b.x, .9), b.x); at.y = c(from.y, from.y - H, b.y - H, b.y); fire = (p < .97 ? 1 : 0) * (.8 + .25 * sin(e * 47) + .15 * sin(e * 83)) * smooth(p / .06); want.lean = 20 * dir * sin(p * Math.PI); want.clawL = -12; want.clawR = 12; legs(each((i, s) => -12 - 12 * dir * s * sin(p * Math.PI) + 3 * sin(e * 40 + i))); dx = .5 * sin(e * 60); if (now > puffAt && p < .95) { puffAt = now + .09; bit(at.x, at.y + 5, rnd(-10, 10), rnd(20, 40), 2, '#b9afb0', { grow: 6, full: .5, top: .35 }); } }
        else { // a high leap, then down under a parachute
          const cut = goal === 'home' ? 1 : .3, top = Math.min(from.y, b.y) - 150 * (k / SIZE); if (p < cut) { const q = p / cut; at.x = mix(from.x, mix(from.x, b.x, .62), q); at.y = mix(from.y, top, 1 - (1 - q) ** 2); sy = 1.12; sx = .93; want.clawL = -20; want.clawR = 20; legs(all(-14)); }
          else { const q = (p - cut) / (1 - cut); chute = back(q / .16); at.x = mix(mix(from.x, b.x, .62), b.x, smooth(q)) + 9 * sin(q * 9) * (1 - q); at.y = mix(top, b.y, q < .12 ? q * .6 : mix(.072, 1, (q - .12) / .88)); swing = 10 * sin(q * 9 + .8) * (1 - q * .7); want.clawL = 9; want.clawR = -9; want.down = 3; legs(each((i, s) => -8 + 9 * s * sin(q * 9 + i * .4) + 5 * sin(e * 7 + i * 2 + s))); }
        }
        if (goal === 'home') { const z = smooth((p - .75) / .25); sx *= 1 - .4 * z; sy *= 1 - .4 * z; }
        if (p >= 1) { at = { ...b }; soft.lean = 0; land(); if (mode === 'home') { show('root', false); return bitsLeft(); } }
      }
    } else if (mode === 'shot') { // hit: it is thrown off the node and falls out of the picture
      sv.y += sv.g * dt; at.x += sv.x * dt; at.y += sv.y * dt; sv.a += sv.v * dt; spin = sv.a; face = 'bad'; const e = now - sv.t; if (e < .3) noise = (e * 6) % 1; want.clawL = -20 + 12 * sin(e * 32); want.clawR = 20 + 12 * sin(e * 32); legs(each((i, s) => 16 * sin(e * 36 + i * 1.7 + s))); if (now > puffAt) { puffAt = now + .07; smoke(1); }
      if (at.y - 60 * k > floorAt() || e > 3.5) { die(); show('root', false); return true; }
    } else {
      const s = spot(on), a = now - actAt; if (!s) { if (doomed) { show('root', false); at.y -= 0; } return true; }
      if (act === 'work') {
        const r = busyAt(on); want.play = 1;
        if (now > workTill) { lastWork = r && r.kind === 'delay' ? 'wait' : any(['type', 'pace', 'think'], lastWork); workTill = now + rnd(3.4, 5.4); }
        if (lastWork === 'type') { const w = a * 34; want.clawL = 15 * Math.max(0, sin(w)) - 5; want.clawR = -15 * Math.max(0, -sin(w)) + 5; want.down = 4.5; want.look = 3 * sin(a * 2.1); up = .7 * Math.abs(sin(w)); legs({ L0: 5 * Math.max(0, sin(a * 5)), R0: 5 * Math.max(0, -sin(a * 5)) }); }
        else if (lastWork === 'pace') { const room = clamp((box(on).w / 2 - 30 * k), 0, 46); want.walk = room * sin(a * 1.5); const v = Math.cos(a * 1.5); want.look = 5 * v; want.lean = 6 * v; up = 2.4 * Math.abs(sin(a * 13)) * Math.min(1, Math.abs(v) * 2); want.clawL = -6 * sin(a * 13); want.clawR = -6 * sin(a * 13); legs(steps(20 * Math.min(1, Math.abs(v) * 2), a * 13 / PI2)); }
        else if (lastWork === 'think') { want.lean = 5 * sin(a * 1.3); want.look = 3.4 * sin(a * .9); want.clawL = -6 * sin(a * 3); want.clawR = 6 * sin(a * 3); want.R0 = a % 2.6 < .8 ? 10 * Math.max(0, sin(a * 24)) : 0; }
        else { want.play = 0; want.look = 5 * sin(a * .8); want.R0 = a % 2 < .7 ? 12 * Math.max(0, sin(a * 24)) : 0; } // a Delay: it waits (pause on its screen), tapping one foot
        if (lastWork !== 'wait') { const q = snap((a % .9) / .9 / .72); turn = q * 120; big = 1 - .12 * sin(q * Math.PI); } shut = blink(3.7); if (r?.progress > 0 && r.progress < 1) want.down = -3.4; // room for the progress line
      } else if (act === 'ok') {
        const quick = actEnd - actAt < 1; face = 'ok'; tick1 = smooth((a - .12) / .3); if (!puffAt && a > .3) { puffAt = 1; sparkle(); }
        if (okKind === 'flip') { const c = smooth(a / .14) * (1 - smooth((a - .14) / .05)); sy = 1 - .25 * c; sx = 1 + .15 * c; const q = clamp((a - .16) / .56); up = 40 * 4 * q * (1 - q); spin = -360 * smooth(q); if (q > 0 && q < 1) { want.clawL = -22; want.clawR = 22; legs(all(-20)); } else legs(all(10 * c)); if (q >= 1 && landAt < actAt) { landAt = now; dust(4); nudge(on, 3); } }
        else { const q = (a / .34) % 1, n = Math.floor(a / .34); if (n < (quick ? 2 : 3)) { up = 17 * 4 * q * (1 - q); sy = 1 + .1 * sin(q * Math.PI) - .16 * Math.max(0, 1 - q * 6); sx = 2 - sy; spin = (n % 2 ? -1 : 1) * 9 * sin(q * Math.PI); want.clawL = -24; want.clawR = 24; legs(all(16 * sin(q * Math.PI))); } else { want.clawL = -10 * Math.abs(sin(a * 9)); want.clawR = 10 * Math.abs(sin(a * 9)); } }
      } else if (act === 'bad') {
        face = 'bad'; if (a < .55) { dx = 2.6 * sin(a * 75) * (1 - a / .7); noise = (a * 5) % 1; if ((a * 14) % 2 < .8) face = 'eyes'; want.clawL = -18; want.clawR = 18; legs(all(8)); }
        else { const q = clamp((a - .55) / .42); spin = 180 * q * q; up = 15 * 4 * q * (1 - q); if (q >= 1 && landAt < actAt) { landAt = now; dust(6); nudge(on, 4); } const r = a - .97; if (r > 0) spin = 180 + 13 * Math.exp(-r * 2.2) * sin(r * 11); want.clawL = 26; want.clawR = -26; legs(each((i, s) => (r < 1.3 ? 15 * sin(r * 22 + i * 2.1 + s) * (1 - r / 1.6) : 0) - 10 + (r > 1.3 && i === 0 && s > 0 && r % 1.3 < .3 ? 14 * sin(r * 40) : 0))); // on its back: the legs kick, then only one still twitches
          if (r > 0 && r % 1.3 < .1) noise = r % 1; }
        if (now > puffAt && a > .45) { puffAt = now + rnd(.24, .5); smoke(a < 1.6 ? 2 : 1); }
      } else { shut = Math.max(blink(3.1), blink(4.7)); want.look = 4 * sin(a * 1.7); }
      const q = now - landAt; if (q < .7 && Math.abs(spin % 360) < 1) { const w = Math.exp(-q * 7) * Math.cos(q * 22); sy *= 1 - .3 * w; sx *= 1 + .2 * w; } else if (q < .7) { const w = Math.exp(-q * 8) * Math.cos(q * 22); up += 1.5 * w; }
      if (act !== 'work' && act !== 'idle') pivot = Math.abs(spin % 360) < 1 ? 0 : -MID; else pivot = 0; at.x = s.x; at.y = s.y;
    }
    if (mode === 'air' || act !== 'work' || lastWork === 'wait') { turn %= 120; if (turn > 60) turn -= 120; turn *= .75; big = 1; } // the play button turns back the short way before it becomes a bar
    const seen2 = face === 'eyes' ? faceOf() : null; if (seen2) { want.rec = seen2 === 'recording' ? 1 : 0; want.tv = 1 - want.rec; if (want.tv) level = levelOf(); } // a take is running, or a Preview Screen plays: that is what its screen shows
    const ease = 1 - Math.exp(-dt * 16); for (const x in soft) soft[x] += (want[x] - soft[x]) * (x === 'walk' ? 1 - Math.exp(-dt * 5) : x === 'play' || x === 'rec' || x === 'tv' ? 1 - Math.exp(-dt * 11) : LEGS.includes(x) ? 1 - Math.exp(-dt * 28) : ease); if (mode === 'ground') at.x += soft.walk;
    const flat = pivot === 0; // on its feet it squashes toward the ground; in the air, around its middle
    show('root', true); put('root', 'transform', `translate(${n2(at.x + dx)} ${n2(at.y - up * k + 1)}) scale(${n2(k)})`);
    put('body', 'transform', `${swing ? `rotate(${n2(swing)} 0 -70) ` : ''}rotate(${n2(spin + soft.lean)} 0 ${flat ? 0 : -MID}) translate(0 ${flat ? 0 : -MID}) scale(${n2(sx)} ${n2(sy)})${flat ? '' : ` translate(0 ${MID})`}`);
    if (mode === 'ground' && way === 'chute' && now - cameAt < .4) chute = 1 - (now - cameAt) / .4; const folding = mode === 'ground' && chute > 0; // it folds after landing
    show('chute', chute > .02); if (chute > .02) { put('chute', 'transform', folding ? `translate(${n2(16 * (1 - chute))} 0) scale(1 ${n2(.35 + .65 * chute)})` : `translate(0 -31) scale(${n2(chute)}) translate(0 31)`); put('chute', 'opacity', n2(folding ? chute : 1)); }
    show('wingL', wings > .02); show('wingR', wings > .02); if (wings > .02) { const a = -8 + 34 * flap; put('wingR', 'transform', `translate(13 -21) rotate(${n2(a)}) scale(${n2(wings)} ${n2(wings * (1 - .18 * Math.max(0, flap)))})`); put('wingL', 'transform', `translate(-13 -21) scale(-1 1) rotate(${n2(a)}) scale(${n2(wings)} ${n2(wings * (1 - .18 * Math.max(0, flap)))})`); }
    show('flame', fire > .02); if (fire > .02) put('fire', 'transform', `translate(0 -7.4) scale(1 ${n2(fire)})`);
    const eyes = face === 'eyes'; for (const x of ['bar', 'eye', 'tv', 'glow', 'dot']) show('p:' + x, eyes); show('ok', face === 'ok'); show('bad', face === 'bad'); show('noise', noise >= 0);
    if (face === 'ok') put('tick', 'stroke-dashoffset', n2(1.02 * (1 - tick1))); if (noise >= 0) put('noise', 'y', n2(49 + 23 * noise));
    const a = attrs(S, { ...REST, ...soft, clawR: -soft.clawR, shut, turn, big, level, glow: .5 + .5 * Math.cos(now * PI2 / 1.6) }); for (const x in a) if (eyes || !FACE.has(x)) for (const m in a[x]) put('p:' + x, m, a[x][m]);
    const pr = eyes && !seen2 && mode === 'ground' && act === 'work' ? busyAt(on)?.progress : 0, has = pr > 0 && pr < 1; show('bar', has); if (has) put('fill', 'width', n2(36 * pr));
    return true;
  }
  return { feed, tick, kill, state: () => ({ mode, on, goal, act, way, stay, doomed, queue: queue.length, rig: rig?.state() }) };
}
