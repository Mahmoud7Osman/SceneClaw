// The two crabs, made from the outlines of the logo (crab.js, the same file the editor uses): SceneClaw, and the dark one with the angry eyes that comes as a laser, a jet and a sniper.
import { Vector3, Group, Mesh, Shape, ExtrudeGeometry, SphereGeometry, CylinderGeometry, BoxGeometry, ConeGeometry, MeshPhysicalMaterial, MeshStandardMaterial, MeshBasicMaterial, AdditiveBlending, BufferAttribute, Color, Sprite, SpriteMaterial } from './three.module.js';
import { SHAPES, pose } from './crab.js';
const S = SHAPES.big, C = [64, 62], rad = Math.PI / 180, NS = 'http://www.w3.org/2000/svg';
const outline = (d, n, cx = C[0], cy = C[1], turn = 1) => { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); const l = p.getTotalLength(), s = new Shape(); for (let i = 0; i < n; i++) { const q = p.getPointAtLength(l * i / n); s[i ? 'lineTo' : 'moveTo']((q.x - cx) * turn, cy - q.y); } s.closePath(); return s; };
function smooth(g, crease = .5) { // three.js shades every little face flat: neighbours get one common direction, real corners stay sharp
  const p = g.attributes.position, n = new Float32Array(p.count * 3), a = new Vector3(), b = new Vector3(), c = new Vector3(), at = new Map(), F = [], key = (i) => `${Math.round(p.getX(i) * 60)},${Math.round(p.getY(i) * 60)},${Math.round(p.getZ(i) * 60)}`;
  for (let i = 0; i < p.count; i += 3) { a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a); const f = new Vector3().crossVectors(b, c); f.dir = f.clone().normalize(); F.push(f); for (let j = 0; j < 3; j++) { const k = key(i + j); if (at.has(k)) at.get(k).push(f); else at.set(k, [f]); } }
  for (let i = 0; i < p.count; i++) { const f = F[(i / 3) | 0]; a.set(0, 0, 0); for (const o of at.get(key(i))) if (o.dir.dot(f.dir) > crease) a.add(o); a.normalize(); n.set([a.x, a.y, a.z], i * 3); } g.setAttribute('normal', new BufferAttribute(n, 3)); return g;
}
const solid = (s, depth, bevel, z = 0, size = bevel) => { const g = new ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: size, bevelOffset: -size, bevelSegments: 5, curveSegments: 1 }); g.translate(0, 0, z - depth / 2); return smooth(g.index ? g.toNonIndexed() : g); };
const shell = (rx, ry, rz, p) => { const g = new SphereGeometry(1, 48, 32), a = g.attributes.position; for (let i = 0; i < a.count; i++) { const x = a.getX(i), y = a.getY(i), z = a.getZ(i), k = 1 / (Math.abs(x) ** p + Math.abs(y) ** p + Math.abs(z) ** p) ** (1 / p); a.setXYZ(i, x * k * rx, y * k * ry, z * k * rz); } g.computeVertexNormals(); return g; };
let G = null; const shapes = () => (G ||= { body: solid(outline(S.body, 110), 12, 5, -2), dome: shell(37, 26, 20, 2.7), rim: solid(outline(S.rim, 90), 9, 3, 13.5), screen: solid(outline(S.screen, 90), 9, 2.4, 15.8), claw: solid(outline(S.claw, 70, 13, 65), 7, 4, 0, 3), legs: S.legs.map(([d, x, y]) => solid(outline(d, 46, x, y), 4, 2.6, 0, 1.6)), foot: Math.max(...S.legs.map(([d]) => Math.max(...outline(d, 40).getPoints(1).map((p) => -p.y)))) });
export const BRIGHT = (c, k) => { const m = new MeshBasicMaterial({ color: c }); m.color.multiplyScalar(k); return m; };

export function makeCrab(dark = false, tint = '') { // tint: an agent, in the colour of its node
  const g = shapes(), shade = (k) => new Color(tint).multiplyScalar(k), red = tint ? new MeshStandardMaterial({ color: tint, roughness: .35, metalness: .1, emissive: shade(.35) }) : new MeshPhysicalMaterial(dark ? { color: '#2c3446', metalness: .55, roughness: .34, clearcoat: .7, clearcoatRoughness: .2 } : { color: '#ff4a22', roughness: .3, metalness: .08, clearcoat: 1, clearcoatRoughness: .16, emissive: '#5c1204', emissiveIntensity: .45 });
  const low = new MeshStandardMaterial(tint ? { color: shade(.7), roughness: .45, emissive: shade(.25) } : dark ? { color: '#1a202e', metalness: .6, roughness: .4 } : { color: '#d23a18', roughness: .42, emissive: '#451004', emissiveIntensity: .7 }), glass = new MeshPhysicalMaterial({ color: '#08070a', roughness: .1, clearcoat: 1 }), rim = new MeshStandardMaterial(tint ? { color: shade(.35), roughness: .4 } : dark ? { color: '#0c0f17', metalness: .7, roughness: .4 } : { color: '#8c1f0c', roughness: .4 }), light = dark ? BRIGHT('#ff2413', 5) : BRIGHT('#fff0e2', 2.2);
  const root = new Group(), body = new Group(); root.add(body); for (const [n, m] of [['body', red], ['dome', red], ['rim', rim], ['screen', glass]]) body.add(new Mesh(g[n], m));
  const eyes = new Group(); eyes.position.z = 23.2; body.add(eyes); let bar, play;
  if (dark) for (const s of [1, -1]) { const e = new Mesh(solid(outline('M43.500 53.500L60.500 62.200C60.800 68 56.500 71.500 51.500 70.500C46 69.400 42.600 62 43.500 53.500Z', 40, C[0], C[1], s), 1, .5), light); if (s < 0) e.material = light.clone(); e.material.side = 2; eyes.add(e); }
  else {
    const [bx, , bw, bh] = S.bar, q = new Shape(), w = bw / 2, h = bh / 2; q.moveTo(-w + w, -h); q.absarc(0, -h + w, w, Math.PI, 0); q.absarc(0, h - w, w, 0, Math.PI); bar = new Mesh(new ExtrudeGeometry(q, { depth: .8, bevelEnabled: false }), light); bar.position.x = bx - C[0];
    const r = S.play[2] + .6, t = new Shape(); [[r, 0], [-r / 2, r * .866], [-r / 2, -r * .866]].forEach((p, i) => t[i ? 'lineTo' : 'moveTo'](...p)); t.closePath(); play = new Mesh(new ExtrudeGeometry(t, { depth: .4, bevelEnabled: true, bevelThickness: .4, bevelSize: 1.5, bevelOffset: -.6, bevelSegments: 4 }), light); play.position.x = S.play[0] - C[0]; eyes.add(bar, play);
  }
  const back = dark ? BRIGHT('#ff3a1c', 3) : BRIGHT('#5fe9ff', 1.5); for (const x of [-7, 7]) { const v = new Mesh(new CylinderGeometry(2.2, 2.2, 17, 12), back); v.position.set(x, 3, -19.6); v.scale.z = .5; body.add(v); } // two bars of light on its back, like its face: it is seen from behind most of the time
  const legs = [], claws = []; for (const side of [1, -1]) {
    const m = new Group(); m.scale.x = side; root.add(m); const cg = new Group(); cg.position.set(13 - C[0], C[1] - 65, 3); cg.add(new Mesh(g.claw, red)); m.add(cg); claws.push(cg);
    S.legs.forEach(([, x, y], i) => { const l = new Group(); l.position.set(x - C[0], C[1] - y, 5 - i * 9); l.add(new Mesh(g.legs[i], low)); l.rotation.x = (i - .5) * -.3; m.add(l); legs.push(l); });
  }
  const out = { group: root, body, claws, legs, light, back, foot: g.foot, kick: 0,
    move(mood, t, dt, fast = 1) { // mood 'working': it runs
      const p = pose(S, mood, t * fast), k = Math.min(1, dt * 16); body.position.y += (p.bob * 1.8 - body.position.y) * k; this.kick = Math.max(0, this.kick - dt * 7);
      claws.forEach((c, i) => { const a = -(i ? p.clawR : p.clawL) * rad * 1.6; c.rotation.z += (a - c.rotation.z) * k; c.rotation.x = -this.kick * .9; }); legs.forEach((l, i) => { l.rotation.z += (-p[(i < S.legs.length ? 'L' : 'R') + i % S.legs.length] * rad * 2.4 - l.rotation.z) * k; });
      if (!dark) { const open = Math.max(.08, 1 - .92 * p.shut); bar.scale.y = open; play.scale.set(p.big, open, 1); play.rotation.z = -p.turn * rad; }
    } };
  if (dark) arms(out, body); return out;
}
const add = (to, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); to.add(m); return m; };
const flat = (pts, thick) => { const s = new Shape(); pts.forEach((p, i) => s[i ? 'lineTo' : 'moveTo'](...p)); s.closePath(); return new ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelThickness: .8, bevelSize: .8, bevelSegments: 2 }).rotateX(-Math.PI / 2); };
const burning = (c) => { const m = new MeshBasicMaterial({ color: c, transparent: true, opacity: .85, blending: AdditiveBlending, depthWrite: false }); m.color.multiplyScalar(3); return m; };
export function makeJet(mine) { // wings, engines and flames to wear: the enemy's, or SceneClaw's own (it finds that one on a roof)
  const steel = new MeshStandardMaterial(mine ? { color: '#f2ece6', metalness: .35, roughness: .3 } : { color: '#39425a', metalness: .7, roughness: .35 }), dark = new MeshStandardMaterial(mine ? { color: '#ff5a2c', metalness: .3, roughness: .35 } : { color: '#151923', metalness: .6, roughness: .45 }), red = mine ? BRIGHT('#5fe9ff', 1.8) : BRIGHT('#ff2a16', 1.6), fire = burning(mine ? '#49c8ff' : '#ff7a2a'), jet = new Group(), flames = [];
  for (const s of [1, -1]) {
    const wing = flat([[0, 0], [78 * s, -34], [78 * s, -48], [0, -40]], 3); add(jet, wing, steel, s * 20, -8, -14); add(jet, flat([[60 * s, -27], [78 * s, -34], [78 * s, -48], [60 * s, -46]], 3.6), red, s * 20, -8.3, -14); add(jet, flat([[0, 0], [20 * s, -16], [20 * s, -26], [0, -20]], 2.4), dark, s * 12, 20, -30, 0, 0, s * .9);
    add(jet, new CylinderGeometry(8, 9, 34, 20), steel, s * 15, -10, -36, Math.PI / 2); const j = add(jet, new ConeGeometry(7, 62, 18, 1, true), fire, s * 15, -10, -84, -Math.PI / 2); flames.push(j); add(jet, new CylinderGeometry(2.4, 2.4, 22, 10), dark, s * 58, -16, -26, Math.PI / 2);
  }
  add(jet, new ConeGeometry(12, 40, 20), dark, 0, -14, 34, Math.PI / 2);
  return { group: jet, flames };
}
function arms(o, body) { // what it carries: engines for the laser round, wings and flames for the jet, a rifle for the sniper
  const steel = new MeshStandardMaterial({ color: '#39425a', metalness: .7, roughness: .35 }), dark = new MeshStandardMaterial({ color: '#151923', metalness: .6, roughness: .45 }), red = BRIGHT('#ff2a16', 1.6), fire = burning('#ff7a2a');
  const fly = new Group(), own = makeJet(false), jet = own.group, gun = new Group(); body.add(fly, jet, gun); o.flames = [...own.flames];
  for (const s of [1, -1]) {
    add(fly, new CylinderGeometry(6, 7.5, 16, 18), steel, s * 34, -14, -10); add(fly, new CylinderGeometry(6.4, 6.4, 1.6, 18), red, s * 34, -22, -10); const f = add(fly, new ConeGeometry(5.4, 30, 16, 1, true), fire, s * 34, -38, -10, Math.PI); o.flames.push(f);
  }
  add(gun, new BoxGeometry(7, 9, 46), dark, 30, -4, 34); add(gun, new CylinderGeometry(2, 2, 74, 12), steel, 30, -2, 86, Math.PI / 2); add(gun, new CylinderGeometry(3.4, 3.4, 9, 12), dark, 30, -2, 122, Math.PI / 2); add(gun, new CylinderGeometry(3.6, 3.6, 26, 14), steel, 30, 6, 38, Math.PI / 2); o.scope = add(gun, new SphereGeometry(3.4, 12, 10), BRIGHT('#ff3020', 4), 30, 6, 51); add(gun, new BoxGeometry(6, 13, 18), steel, 30, -8, 6);
  const hat = add(gun, new SphereGeometry(1, 28, 14, 0, 7, 0, Math.PI / 2), dark, 0, 17, -2); hat.scale.set(37, 17, 23);
  o.wear = (round) => { fly.visible = round === 0; jet.visible = round === 1; gun.visible = round === 2; }; o.wear(0);
}
// An agent from the workflow: a crab in the colour of its node, with a sign above it
export function makeAgent(name, color, sign) { const c = makeCrab(false, color), top = new Sprite(new SpriteMaterial({ map: sign, transparent: true, depthWrite: false })); top.scale.set(150, 37.5, 1); top.position.y = 62; c.group.add(top); c.group.scale.setScalar(.055); return Object.assign(c, { name, color, sign: top }); }
// One of the planes above the city; it flies along +z
export function makePlane(color) {
  const g = new Group(), white = new MeshStandardMaterial({ color: '#dfe4f2', metalness: .5, roughness: .3 }), paintIt = new MeshStandardMaterial({ color, metalness: .3, roughness: .35, emissive: new Color(color).multiplyScalar(.25) }), glass = new MeshStandardMaterial({ color: '#0a0d18', metalness: .4, roughness: .08 }), light = BRIGHT(color, 2.4), fire = burning(color), flames = [];
  const hull = add(g, new SphereGeometry(1, 28, 18), white, 0, 0, 0); hull.scale.set(1.5, 1.35, 9.5); const roof = add(g, new SphereGeometry(1, 20, 14), glass, 0, .75, 3.6); roof.scale.set(.95, .9, 2.6); add(g, new BoxGeometry(.5, .16, 9), light, 0, 1.36, -2.6);
  for (const s of [1, -1]) { add(g, flat([[0, 2.4], [11 * s, -2.2], [11 * s, -4.4], [0, -3.4]], .02).scale(1, .14, 1), paintIt, s * .8, -.2, 0); add(g, new BoxGeometry(.5, .5, 2.6), light, s * 11.8, -.1, 3.2); add(g, flat([[0, 1.4], [3.8 * s, -.8], [3.8 * s, -2.2], [0, -1.6]], .02).scale(1, .12, 1), paintIt, s * .6, .3, -7); add(g, new CylinderGeometry(.85, .95, 4.6, 18), white, s * 2.1, -.35, -5, Math.PI / 2); flames.push(add(g, new ConeGeometry(.7, 7, 14, 1, true), fire, s * 2.1, -.35, -10.8, -Math.PI / 2)); }
  add(g, flat([[0, 1.6], [3.4, -.9], [3.4, -2.2], [0, -1.6]], .02).scale(1, .12, 1).rotateZ(Math.PI / 2), paintIt, 0, .8, -6.6); return { group: g, flames };
}
