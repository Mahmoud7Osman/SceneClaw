// The SceneClaw crab as a real 3D model, made from the outlines of the logo (crab.js) and moved by the same poses the studio uses.
import { SVGLoader, ExtrudeGeometry, ShapeGeometry, Shape, Vector2, Vector3, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, MeshBasicMaterial, SphereGeometry, CapsuleGeometry, Color } from './three.js';
import { SHAPES, pose } from '../../frontend/src/lib/crab.js';
import { soft, puff } from './soft.js';
const S = SHAPES.big, C = [64, 62], loader = new SVGLoader();
const shapeOf = (d) => { const pts = []; for (const p of loader.parse(`<svg xmlns="http://www.w3.org/2000/svg"><path d="${d}"/></svg>`).paths[0].toShapes()[0].getPoints(18)) { const v = new Vector2(p.x - C[0], C[1] - p.y); if (!pts.length || v.distanceTo(pts.at(-1)) > .12) pts.push(v) } if (pts[0].distanceTo(pts.at(-1)) < .12) pts.pop(); return new Shape(pts) };
const solid = (d, depth, bevel, z = 0, size = bevel * .75) => { const g = soft(new ExtrudeGeometry(shapeOf(d), { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: size, bevelOffset: -size, bevelSegments: 12, curveSegments: 1 })); g.translate(0, 0, z - depth / 2); return g };
const round = (d, wide, thick, at) => { const s = shapeOf(d); s.closePath(); const g = puff(s.getSpacedPoints(Math.round(s.getLength() / .7)).slice(0, -1), wide, thick); g.translate(C[0] - at[0], at[1] - C[1], 0); return g };
const shell = (rx, ry, rz, p) => { const g = new SphereGeometry(1, 128, 88), a = g.attributes.position, v = new Vector3(); for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i); const k = 1 / (Math.abs(v.x) ** p + Math.abs(v.y) ** p + Math.abs(v.z) ** p) ** (1 / p); a.setXYZ(i, v.x * k * rx, v.y * k * ry, v.z * k * rz) } g.computeVertexNormals(); return g };
const rad = Math.PI / 180;

export function makeCrab() {
  const red = new MeshPhysicalMaterial({ color: '#e23d1c', roughness: .42, clearcoat: .55, clearcoatRoughness: .3, envMapIntensity: .5 }), low = new MeshStandardMaterial({ color: '#c9371a', roughness: .5, envMapIntensity: .5 }), glass = new MeshStandardMaterial({ color: '#0d0809', roughness: .85, envMapIntensity: .12 }), shine = new MeshBasicMaterial({ color: '#ffe9dc', transparent: true, opacity: .1, toneMapped: false }), rim = new MeshStandardMaterial({ color: '#8f2a16', roughness: .55 }), white = new MeshBasicMaterial({ color: '#fff8f2', toneMapped: false }), dot = new MeshBasicMaterial({ color: '#ff3a2c', toneMapped: false });
  const root = new Group(), body = new Group(); root.add(body);
  body.add(new Mesh(solid(S.body, 11, 5, -2), red)); const dome = new Mesh(shell(37.4, 26, 19, 2.7), red); body.add(dome);
  body.add(new Mesh(solid(S.rim, 9, 3, 13), rim), new Mesh(solid(S.screen, 9, 2.4, 15.2), glass));
  const gloss = new Mesh(new ShapeGeometry(shapeOf(S.gloss)), shine); gloss.position.z = 22.35; body.add(gloss); const face = new Group(); face.position.z = 22.4; body.add(face);
  const capsule = new CapsuleGeometry(S.bar[2] / 2, S.bar[3] - S.bar[2], 8, 20), bar = new Mesh(capsule, white), eye = new Group(), bar2 = new Mesh(capsule, white); bar.scale.z = bar2.scale.z = .35;
  const r = S.play[2], t = new Shape(); [[r, 0], [-r / 2, r * .866], [-r / 2, -r * .866]].forEach((p, i) => (i ? t.lineTo(...p) : t.moveTo(...p))); t.closePath();
  const tg = new ExtrudeGeometry(t, { depth: 1, bevelEnabled: true, bevelThickness: .7, bevelSize: 1.7, bevelOffset: -1, bevelSegments: 6 }), tri = new Mesh(tg, white); tri.position.z = -.6; eye.add(bar2, tri); const led = new Mesh(new SphereGeometry(S.rec[0], 32, 20), dot); led.scale.z = .3; face.add(bar, eye, led);
  const legs = [], claws = [];
  for (const side of [1, -1]) { // the logo draws the left half; the right one is its mirror
    const m = new Group(); m.scale.x = side; const top = new Group(); top.scale.x = side; root.add(m); body.add(top);
    const cg = new Group(); cg.position.set(13 - C[0], C[1] - 65, 3); cg.add(new Mesh(round(S.claw, 9, 9.5, [13, 65]), red)); top.add(cg); claws.push(cg);
    S.legs.forEach(([d, x, y], i) => { const g = new Group(); g.position.set(x - C[0], C[1] - y, 4 - i * 7); g.add(new Mesh(round(d, 5.6, 5.8, [x, y]), low)); g.rotation.x = (i - .5) * -.2; m.add(g); legs.push(g) });
  }
  const now = {}, set = (p, k = 1) => { for (const n in p) now[n] = now[n] === undefined ? p[n] : now[n] + (p[n] - now[n]) * k };
  return { group: root, foot: Math.max(...S.legs.flatMap(([d]) => shapeOf(d).getPoints(1).map((p) => -p.y))), mats: { red, low },
    update(mood, time, dt = .016) {
      set(pose(S, mood, time), mood === 'working' ? Math.min(1, dt * 26) : Math.min(1, dt * 12)); const n = now, open = Math.max(.06, 1 - .92 * n.shut) * (1 - n.rec);
      body.position.y = n.bob * 1.6; claws[0].rotation.z = -n.clawL * rad * 1.5; claws[1].rotation.z = -n.clawR * rad * 1.5; // a mirrored parent turns the angle around by itself
      legs.forEach((l, i) => { l.rotation.z = -n[(i < S.legs.length ? 'L' : 'R') + i % S.legs.length] * rad * 1.7 });
      bar.position.set(S.bar[0] - C[0] + n.look, 0, 0); bar.scale.set(1 - n.rec + .001, open + .001, .35); eye.position.set(S.play[0] - C[0] + n.look, 0, 0); eye.scale.set(1 - n.rec + .001, open + .001, 1);
      bar2.scale.set(1 - n.play + .001, 1 - n.play + .001, .35); tri.scale.setScalar(n.play * n.big + .001); tri.rotation.z = -n.turn * rad; led.scale.set(n.rec + .001, n.rec + .001, .3);
    } };
}
