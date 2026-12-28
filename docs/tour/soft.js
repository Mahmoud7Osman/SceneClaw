// Smooth shading for extruded shapes. Three.js shades every little face flat; this gives neighbouring faces one common normal, and keeps real corners sharp.
import { Vector2, Vector3, BufferGeometry, Float32BufferAttribute, ShapeUtils } from './three.js';
export function soft(g, crease = .45) {
  if (g.index) g = g.toNonIndexed(); const p = g.attributes.position, n = g.attributes.normal, faces = [], at = new Map(), a = new Vector3(), b = new Vector3(), c = new Vector3(), key = (i) => `${Math.round(p.getX(i) * 500)},${Math.round(p.getY(i) * 500)},${Math.round(p.getZ(i) * 500)}`;
  g.computeBoundingBox(); const top = g.boundingBox.max.z - 1e-4, low = g.boundingBox.min.z + 1e-4;
  for (let i = 0; i < p.count; i += 3) { a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a); const f = new Vector3().crossVectors(b, c); f.dir = f.clone().normalize(); faces.push(f); for (let j = 0; j < 3; j++) { const k = key(i + j); at.has(k) ? at.get(k).push(f) : at.set(k, [f]) } }
  for (let i = 0; i < p.count; i++) { const z = p.getZ(i); if (z > top) { n.setXYZ(i, 0, 0, 1); continue } if (z < low) { n.setXYZ(i, 0, 0, -1); continue } const f = faces[Math.floor(i / 3)]; a.set(0, 0, 0); for (const o of at.get(key(i))) if (o.dir.dot(f.dir) > crease) a.add(o); a.normalize(); n.setXYZ(i, a.x, a.y, a.z) }
  return g;
}

// A cushion from an outline. Its height is one smooth formula of the place (a soft distance to the outline), so there is no ridge and no ripple, and pointed tips get thin by themselves.
export function puff(outline, wide, thick, rings = 16) {
  let area = 0; const m = outline.length; outline.forEach((p, i) => { const q = outline[(i + 1) % m]; area += p.x * q.y - q.x * p.y }); const o = area < 0 ? [...outline].reverse() : outline, P = [];
  const soften = (x, y) => { let f = 0; for (let i = 0; i < m; i++) { const a = o[i], b = o[(i + 1) % m], ex = b.x - a.x, ey = b.y - a.y, l = Math.hypot(ex, ey), tx = ex / l, ty = ey / l, dx = a.x - x, dy = a.y - y, s1 = dx * tx + dy * ty, s2 = s1 + l, h = Math.max(1e-6, (dx * ty - dy * tx) ** 2); f += (s2 / Math.sqrt(h + s2 * s2) - s1 / Math.sqrt(h + s1 * s1)) / h } return Math.sqrt(2 / f) };
  const G = (x, y) => { const e = Math.exp(-soften(x, y) / wide * 1.7); return thick * thick * (1 - e * e) }; // the height, squared
  for (let i = 0; i < m; i++) { const a = o[(i + m - 1) % m], p = o[i], b = o[(i + 1) % m], w0 = Math.atan2(p.x - a.x, a.y - p.y), w1 = Math.atan2(b.x - p.x, p.y - b.y); let d = w1 - w0; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; const k = d < -.15 ? Math.ceil(-d / .12) : 0; for (let j = 0; j <= k; j++) { const w = w0 + d * (k ? j / k : .5); P.push([p.x, p.y, Math.cos(w), Math.sin(w)]) } } // an inner corner gets a fan of points
  const n = P.length, room = P.map(([x, y, u, v]) => { let r = 1e3; for (const q of o) { const dx = q.x - x, dy = q.y - y, d = dx * u + dy * v; if (d > 1e-3) r = Math.min(r, (dx * dx + dy * dy) / (2 * d)) } return r * .97 }), pos = [], nor = [], index = [], N = n * (rings + 1);
  for (let j = 0; j <= rings; j++) for (let i = 0; i < n; i++) { const [px, py, u, v] = P[i]; if (!j) { pos.push(px, py, 0); nor.push(-u, -v, 0); continue } const f = (j / rings) ** 1.8 * room[i], x = px + u * f, y = py + v * f, g = G(x, y), e = Math.min(.05, f * .2), a = new Vector3((G(x - e, y) - G(x + e, y)) / (2 * e), (G(x, y - e) - G(x, y + e)) / (2 * e), 2 * Math.sqrt(g)).normalize(); pos.push(x, y, Math.sqrt(g)); nor.push(a.x, a.y, a.z) }
  const tri = (a, b, c) => index.push(a, b, c, N + a, N + c, N + b); for (let j = 0; j < rings; j++) for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + (i + 1) % n; tri(a, b, b + n); tri(a, b + n, a + n) }
  const cap = rings * n, flat = []; for (let i = 0; i < n; i++) flat.push(new Vector2(pos[(cap + i) * 3], pos[(cap + i) * 3 + 1])); for (const [a, b, c] of ShapeUtils.triangulateShape(flat, [])) tri(cap + a, cap + b, cap + c);
  const mirror = (l) => l.concat(l.map((q, i) => (i % 3 === 2 ? -q : q))), g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(mirror(pos), 3)); g.setAttribute('normal', new Float32BufferAttribute(mirror(nor), 3)); g.setIndex(index); return g;
}
