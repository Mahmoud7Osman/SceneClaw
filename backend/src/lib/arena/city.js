// The plan of the city: where every tower stands. The canvas is laid down on the ground, turned so that "to the right" on the canvas is "forward" in the game.
// The order of the nodes stays (left of, above), only the distances change: empty areas shrink, and between two towers there is always a street.
import { NODES, COLUMNS, WIRES } from './nodes.js';
const seeded = (n) => () => { n = (n * 16807) % 2147483647; return n / 2147483647; };
export const MOST = 190; // towers; a bigger project loses sub-nodes first
const FEWEST = 15, STREET = 27, LANE = 13, WIDEST = 118, REACH = 185;

export function plan(data) {
  const real = data?.nodes?.length >= 3 ? fromCanvas(data) : null, p = real || standard(); const { towers } = p; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const b of towers) { x0 = Math.min(x0, b.x - b.w / 2); x1 = Math.max(x1, b.x + b.w / 2); z0 = Math.min(z0, b.z - b.d / 2); z1 = Math.max(z1, b.z + b.d / 2); }
  const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2; for (const b of towers) { b.x -= mx; b.z -= mz; Object.assign(b, { x0: b.x - b.w / 2, x1: b.x + b.w / 2, z0: b.z - b.d / 2, z1: b.z + b.d / 2 }); }
  heights(towers, p.finish);
  p.limit = { x: Math.max(200, (x1 - x0) / 2 + 105), z: Math.max(220, (z1 - z0) / 2 + 92), y: Math.max(860, Math.max(...towers.map((b) => b.h)) + 260) }; p.door = doorstep(p); p.lanes = lanes(p); p.real = !!real; return p;
}
function heights(towers, finish) { // a skyline: the 30 percent closest to the middle are much higher, the more the closer
  const l = towers.filter((b) => b !== finish).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z)), n = Math.round(towers.length * .3); l.slice(0, n).forEach((b, i) => { b.high = true; b.h *= 1.62 - .3 * i / n + (b.seed - .5) * .12; });
}
// The crab starts on the ground beside "Start", where nothing is in the way, with "Finish" somewhere ahead
function doorstep({ towers, start, finish, limit }) {
  let best = null; for (let far = 36; far <= 90 && !best; far += 9) for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2, x = start.x + Math.sin(a) * (start.w / 2 + far), z = start.z + Math.cos(a) * (start.d / 2 + far); if (Math.abs(x) > limit.x - 20 || Math.abs(z) > limit.z - 20 || towers.some((b) => x > b.x0 - 14 && x < b.x1 + 14 && z > b.z0 - 14 && z < b.z1 + 14)) continue; const away = (Math.hypot(x - finish.x, z - finish.z) - Math.hypot(start.x - finish.x, start.z - finish.z)) / far, s = Math.cos(a) * .6 + away; if (!best || s > best.s) best = { s, x, z }; }
  best ||= { x: limit.x - 30, z: limit.z - 30 }; return { x: best.x, y: 2, z: best.z, yaw: Math.atan2(-(start.x - best.x), -(start.z - best.z)) };
}
function lanes({ towers, limit }) { // straight lines without a tower, for the traffic
  const out = []; for (let x = -limit.x + 20; x <= limit.x - 20; x += 6) if (towers.every((b) => x < b.x0 - 7 || x > b.x1 + 7)) out.push(x); const list = []; for (const x of out) if (!list.length || x - list.at(-1) > 34) list.push(x); return list;
}

function standard() { // SceneClaw's own nodes in columns, from Start to Finish
  const rnd = seeded(77), towers = [], by = {}; let z = 470;
  for (const col of COLUMNS) { let i = 0; for (const type of col) { const w = 54 + rnd() * 12, b = { type, name: NODES[type][0], color: NODES[type][2], w, d: 36 + rnd() * 8, h: 455 + rnd() * 105, x: (i++ - (col.length - 1) / 2) * 112 + (rnd() - .5) * 22, z: z + (rnd() - .5) * 26, seed: rnd() }; if (type === 'finish') Object.assign(b, { w: 92, d: 64, h: 585 }); towers.push(b); by[type] = b; } z -= 88; }
  return { towers, wires: WIRES.map(([a, b]) => [by[a], by[b]]), start: by.start, finish: by.finish };
}

function fromCanvas({ nodes, wires }) {
  const rnd = seeded(77), by = new Map(), towers = []; let list = nodes; if (list.length > MOST) { const main = list.filter((n) => !n.sub); list = [...main, ...list.filter((n) => n.sub)].slice(0, MOST); for (const t of ['start', 'finish']) { const n = nodes.find((x) => x.type === t); if (n && !list.includes(n)) list[list.length - 1 - (t === 'start')] = n; } }
  for (const n of list) {
    const known = NODES[n.type] || ['', 'Toolbox', '#8b6cff', '']; const b = { id: n.id, type: n.type, name: n.title, color: known[2], ports: n.ports, ins: n.ins, sub: n.sub, w: n.sub ? 32 + rnd() * 5 : 54 + rnd() * 12, d: n.sub ? 24 + rnd() * 4 : 36 + rnd() * 8, h: n.sub ? 235 + rnd() * 85 : 455 + rnd() * 105, x: n.y * .36, z: -n.x * .3, seed: rnd() };
    if (n.type === 'finish') Object.assign(b, { w: 92, d: 64, h: 585 }); towers.push(b); by.set(n.id, b);
  }
  squeeze(towers, 'x'); squeeze(towers, 'z'); spread(towers); squeeze(towers, 'x', WIDEST + 30); squeeze(towers, 'z', WIDEST + 30); spread(towers); for (const [k, most] of [['z', 1500], ['x', 1300]]) { const v = towers.map((b) => b[k]), size = Math.max(...v) - Math.min(...v); if (size > most) { for (const b of towers) b[k] *= Math.max(.62, most / size); spread(towers); } } bridges(towers, rnd); fill(towers, rnd);
  const first = (t, k) => towers.find((b) => b.type === t && !b.plain) || [...towers].filter((b) => !b.sub && !b.plain).sort((a, b) => k * (a.z - b.z))[0]; let start = first('start', -1), finish = first('finish', 1); if (finish === start) finish = towers.find((b) => b !== start && !b.sub) || towers.at(-1); finish.h = Math.max(finish.h, 585);
  const way = (b) => Math.hypot(b.x - finish.x, b.z - finish.z); if (way(start) > 1300) start = towers.filter((b) => !b.sub && !b.plain && b !== finish).sort((a, b) => Math.abs(way(a) - 1000) - Math.abs(way(b) - 1000))[0]; // a very long workflow: it begins on the last kilometre
  return { towers, wires: wires.map(([a, b]) => [by.get(a), by.get(b)]).filter(([a, b]) => a && b), start, finish };
}
function squeeze(list, k, most = WIDEST) { // no empty strip across the whole city wider than this
  const s = [...list].sort((a, b) => a[k] - b[k]); let off = 0, last = s[0][k]; for (const b of s) { const gap = b[k] - last; last = b[k]; if (gap > most) off += gap - most - Math.min(24, (gap - most) * .04); b[k] -= off; }
}
function spread(list) { // pushes apart what stands too close, each time the shorter way
  for (let round = 0; round < 260; round++) { let moved = false;
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) { const a = list[i], b = list[j], gap = a.sub || b.sub ? LANE : STREET, dx = b.x - a.x, dz = b.z - a.z, ox = (a.w + b.w) / 2 + gap - Math.abs(dx), oz = (a.d + b.d) / 2 + gap - Math.abs(dz); if (ox <= .01 || oz <= .01) continue; moved = true; if (ox < oz) { const s = (dx || (i % 2 ? 1 : -1)) > 0 ? ox / 2 : -ox / 2; a.x -= s; b.x += s; } else { const s = (dz || (i % 2 ? 1 : -1)) > 0 ? oz / 2 : -oz / 2; a.z -= s; b.z += s; } }
    if (!moved) break;
  }
}
const free = (list, x, z, w, d) => list.every((b) => Math.abs(b.x - x) > (b.w + w) / 2 + STREET || Math.abs(b.z - z) > (b.d + d) / 2 + STREET);
const plain = (x, z, rnd) => ({ type: 'plain', plain: true, name: 'an empty tower', color: '#7d86b8', w: 48 + rnd() * 10, d: 34 + rnd() * 8, h: 400 + rnd() * 110, x, z, seed: rnd() });
function bridges(list, rnd) { // two parts of the canvas too far from each other for a rope: towers without a node stand between them
  const inside = [list[0]], rest = new Set(list.slice(1)), far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z); const near = new Map([...rest].map((b) => [b, [far(b, list[0]), list[0]]]));
  while (rest.size) { let b = null; for (const x of rest) if (!b || near.get(x)[0] < near.get(b)[0]) b = x; const [d, a] = near.get(b); rest.delete(b); inside.push(b); for (const x of rest) { const e = far(x, b); if (e < near.get(x)[0]) near.set(x, [e, b]); } const n = Math.min(4, Math.floor(d / REACH)); for (let i = 1; i <= n; i++) { const x = a.x + (b.x - a.x) * i / (n + 1), z = a.z + (b.z - a.z) * i / (n + 1); if (free(list, x, z, 56, 40)) list.push(plain(x, z, rnd)); } }
}
function fill(list, rnd) { // a small project gets some towers without a node around it
  if (list.length >= FEWEST) return; const c = { x: list.reduce((s, b) => s + b.x, 0) / list.length, z: list.reduce((s, b) => s + b.z, 0) / list.length };
  for (let i = 0; i < 600 && list.length < FEWEST; i++) { const a = i * 2.4, r = 85 + i * 3.1, x = c.x + Math.cos(a) * r * .8, z = c.z + Math.sin(a) * r; if (free(list, x, z, 60, 46)) list.push(plain(x, z, rnd)); }
}
