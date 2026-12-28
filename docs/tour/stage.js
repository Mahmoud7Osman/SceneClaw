// The 3D part of the film: the crab, the walk along the chain, and the last scene. Copied from the website (SceneClawWeb/js), like art, cards, soft, crab3d, webui and web.css.
import { WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, Points, BufferGeometry, Float32BufferAttribute, PlaneGeometry, Vector3, MeshBasicMaterial, PointsMaterial, CanvasTexture, DirectionalLight, PointLight, HemisphereLight, PMREMGenerator, SRGBColorSpace, NeutralToneMapping, AdditiveBlending, RoomEnvironment } from './three.js';
import { makeCrab } from './crab3d.js';
import { makeCard, makeLink } from './cards.js';
import { clamp, lerp, smooth, rnd } from './art.js';

const V = { w: 2.9, h: 2.25 }, T = { w: 1.45, h: .92 }, E = { w: 1.55, h: .86 };
const CHAIN = [
  { ...E, kind: 'start', name: 'Start', c: '#34d399' }, { ...V, scene: 0, kind: 'Remotion', name: 'A star runs out of fuel', say: '“A red giant collapses into a point. Slow, quiet, dark.”', c: '#7c5cff' }, { ...T, kind: 'Transition', name: 'Fade', c: '#f59e0b' },
  { ...V, scene: 1, kind: 'Manim', name: 'Gravity bends light', say: '“Light rays bending around the mass, then the formula.”', c: '#3b82f6' }, { ...T, kind: 'Transition', name: 'Wipe', c: '#f59e0b' }, { ...V, scene: 2, kind: 'ThreeD', name: 'Fly past the disk', say: '“Orbit the disk once, camera low.”', c: '#14b8a6' },
  { ...V, scene: 3, kind: 'HyperFrames', name: 'What we can see', say: '“Big type, three beats, our colours.”', c: '#f43f5e' }, { ...E, kind: 'finish', name: 'Finish', c: '#f472b6' },
];
// where the nodes float before they line up: [x, y, z, turn], x is stretched to the window. In the order of the chain, so the wires run up, behind the crab, and down again
const LOOSE = [[-1.75, .2, -5.5, .5], [-1.0, 1.75, -1.6, .45], [-1.44, 3.75, -5.5, .4], [-.68, 3.2, -5.2, .25], [.72, 3.3, -5.4, -.25], [1.0, 1.55, -1.6, -.42], [1.62, 2.75, -4.6, -.5], [1.75, .1, -5, -.5]];

function glowTex() { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, '#fff'); r.addColorStop(.35, '#ffffff66'); r.addColorStop(1, '#fff0'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); return new CanvasTexture(c) }

export async function makeStage(canvas, { calm = false, ratio = 0 } = {}) {
  await Promise.all(['650 40px "Funnel Display"', '800 40px "Funnel Display"', '500 30px "Funnel Sans"', 'italic 500 30px "Funnel Sans"', '500 20px "Martian Mono"'].map((f) => document.fonts.load(f)));
  const gl = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' }); gl.outputColorSpace = SRGBColorSpace; gl.toneMapping = NeutralToneMapping; gl.toneMappingExposure = 1;
  const done = () => { const c = gl.getContext(); c.readPixels(0, 0, 1, 1, c.RGBA, c.UNSIGNED_BYTE, new Uint8Array(4)) }; // waits until the picture is really drawn: on a busy computer the film got half-drawn frames
  const scene = new Scene(), cam = new PerspectiveCamera(35, 1, 1, 80); scene.environment = new PMREMGenerator(gl).fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = .55;
  const key = new DirectionalLight('#fff0e2', 2.5); const back = new PointLight('#ff6a3c', 60, 30, 1.6); scene.add(key, key.target, back, new HemisphereLight('#ffe9dc', '#3a1512', .55));
  // nodes in their final row
  let x = 0; const nodes = CHAIN.map((n, i) => { const at = new Vector3(x + n.w / 2, Math.sin(i * 1.15) * .34, Math.cos(i * .9) * .35); x += n.w + .82; return { ...n, at } }); const mid = (nodes[0].at.x + nodes.at(-1).at.x) / 2; nodes.forEach((n) => { n.at.x -= mid });
  const tex = glowTex(), all = new Group(); scene.add(all);
  nodes.forEach((n, i) => { n.card = makeCard(n, i); n.g = n.card.g; n.glow = new Mesh(new PlaneGeometry(n.w * 2.3, n.h * 2.5), new MeshBasicMaterial({ map: tex, color: n.c, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false })); n.glow.position.z = -.3; n.g.add(n.glow); all.add(n.g) });
  const links = nodes.slice(1).map((n, i) => { const l = makeLink(nodes[i], n); all.add(l.group); return l }), films = nodes.filter((n) => n.card.big); let turn = 0;
  // the dots of the canvas, far behind
  const dots = [], N = 74, M = 34; for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) dots.push((i - N / 2) * .85, (j - M / 2) * .85, -7); const dg = new BufferGeometry(); dg.setAttribute('position', new Float32BufferAttribute(dots, 3)); const dust = new Points(dg, new PointsMaterial({ color: '#ffd9c4', size: .045, transparent: true, opacity: .32 })); scene.add(dust);
  const halo = new Mesh(new PlaneGeometry(15, 11), new MeshBasicMaterial({ map: tex, color: '#a82c14', transparent: true, opacity: .5, blending: AdditiveBlending, depthWrite: false })); halo.position.set(0, 1.4, -5.5); scene.add(halo);
  const crab = makeCrab(), rig = new Group(); rig.add(crab.group); scene.add(rig);

  const st = { hero: 0, chain: 0, end: 0, drop: 0, spin: 0, pop: 1, perch: 0, gap: 200, brow: 300 }, ptr = { x: 0, y: 0, tx: 0, ty: 0 }; let W = 0, H = 0, asp = 1, hop = -9, eye = new Vector3(), look = new Vector3(), a = new Vector3(), b = new Vector3();
  let dpr = ratio, slow = 0, seen = 0; const size = () => { W = canvas.clientWidth; H = canvas.clientHeight; asp = W / H; dpr ||= Math.min(2, Math.max(1.5, devicePixelRatio)); gl.setPixelRatio(dpr); gl.setSize(W, H, false); cam.aspect = asp; cam.updateProjectionMatrix() }; size();
  const pace = (dt) => { if (ratio || dt > .12) return; slow += dt; if (++seen < 50) return; if (slow / seen > .024 && dpr > 1) { dpr = Math.max(1, dpr - .5); size() } slow = seen = 0 }; // fewer pixels on a slow computer
  const surface = (px) => { // height of the path the crab walks on: the top edge of the nodes, with a hop over every gap
    for (let i = 0; i < nodes.length; i++) { const n = nodes[i], r = n.at.x + n.w / 2, m = nodes[i + 1]; if (px <= r || !m) return { y: n.at.y + n.h / 2, z: n.at.z, air: 0 }; const l = m.at.x - m.w / 2; if (px < l) { const k = (px - r) / (l - r), s = smooth(k); return { y: lerp(n.at.y + n.h / 2, m.at.y + m.h / 2, s) + Math.sin(k * Math.PI) * .55, z: lerp(n.at.z, m.at.z, s), air: Math.sin(k * Math.PI) } } } };
  const first = nodes[0].at.x, last = nodes.at(-1).at.x; let prevX = first, prevT = 0, moving = 0;
  function frame(ms) {
    const t = calm ? 0 : ms / 1000, dt = Math.min(.05, Math.max(.001, ms / 1000 - prevT)); pace(ms / 1000 - prevT); prevT = ms / 1000; ptr.x += (ptr.tx - ptr.x) * .07; ptr.y += (ptr.ty - ptr.y) * .07;
    if (st.end > 0) { // the last scene: only the crab, on the edge of the download panel
      all.visible = dust.visible = halo.visible = false; cam.position.set(0, 0, 11); cam.lookAt(0, 0, 0); const vh = 2 * 11 * Math.tan(17.5 * Math.PI / 180), s = Math.min(.03, st.gap * .92 / H * vh / 76), y = (.5 - st.perch / H) * vh, u = ms / 1000 - hop, j = u < .8 ? Math.sin(u / .8 * Math.PI) : 0;
      rig.scale.setScalar(s); rig.position.set(0, y + crab.foot * s + j * .8 + st.drop, 0); rig.rotation.set(-ptr.y * .14, ptr.x * .5 + st.spin, 0); key.position.set(-4, 6, 8); back.position.set(3, 2, -3); back.intensity = 20; crab.update(st.mood || 'normal', t, dt); gl.render(scene, cam); done(); return }
    all.visible = dust.visible = halo.visible = true; all.position.z = (st.pop - 1) * 26;
    const go = smooth(st.hero, .12, 1), c = st.chain, walk = clamp((c - .06) / .74), far = smooth(c, .83, .97), px = lerp(first, last, walk), f = surface(px), wide = clamp(asp / 1.75, .42, 1.25), show = wide < .7 ? .72 : 1;
    // on top of the page the light runs through the chain on its own, again and again; further down it follows the crab
    const T0 = 10.9, tau = t % T0, run = calm ? 9 : (tau - .7) * 1.35, dim = (i) => calm ? 1 : 1 - smooth(tau, 8.8 + i * .13, 9.6 + i * .13), idle = 1 - smooth(go, .02, .4);
    nodes.forEach((n, i) => { const [lx, ly, lz, turn] = LOOSE[i], k = smooth(go, i * .05, .62 + i * .05), e = Math.sin(k * Math.PI); a.set(lx * 4.7 * wide + ptr.x * lz * .1, ly * show + (wide < .7 ? .75 : 0) + Math.sin(t * .6 + i * 1.7) * .1, lz); n.g.position.lerpVectors(a, n.at, k); n.g.position.z += e * 1.2; n.g.rotation.set(e * .3 + (1 - k) * Math.sin(t * .5 + i) * .05, turn * (1 - k), (1 - k) * (rnd(i) - .5) * .3 + e * .2);
      const mine = clamp((run - i + .12) * (n.card.big ? 1.1 : 2.4)) * dim(i) * idle, lit = Math.max(mine, smooth((px - n.at.x + .5) / .95) * (c > .03 ? 1 : 0)), flash = Math.max(c > .03 ? Math.exp(-Math.abs(px - n.at.x) * 1.3) : 0, Math.exp(-Math.abs(run - i) * 3) * idle * .8); n.glow.material.opacity = lit * .13 + flash * .24; n.card.set(lit, t, calm); n.g.scale.setScalar((1 + flash * .05) * lerp(wide < .7 ? .6 : .92, 1, k)); n.g.updateWorldMatrix(true, false); n.k = k });
    links.forEach((l, i) => { const n = nodes[i], m = nodes[i + 1], r = n.at.x + n.w / 2, e = m.at.x - m.w / 2, own = c > .03 ? clamp((px - r) / (e - r)) : 0, free = clamp(run - i) * idle; l.set(n.g, m.g, t, Math.max(own, free), own >= free ? 1 : dim(i), 1 - Math.min(n.k, m.k), 1) });
    if (!calm) { if (ratio) films.forEach((n) => n.card.play(t, gl)); else films[turn++ % films.length].card.play(t, gl) } // the pictures play, one card per frame. They go to the graphics card before anything is drawn
    // camera: in front of the crab, then beside the chain, then far enough back to see the whole film
    const narrow = wide < .7, fx = px + (narrow ? 0 : .95), dist = narrow ? 11.5 : 10.4; eye.set(0, .15, 11); look.set(0, .15, 0);
    a.set(fx + Math.sin(c * 7) * 1.5, 1.05, dist); b.set(fx, narrow ? -1.0 : -.4, 0); const all2 = Math.max(12, (last - first + 5) / (2 * Math.tan(17.5 * Math.PI / 180) * asp)); if (narrow) { a.lerp(new Vector3(last + 2.6, 2.4, 11.5), far); b.lerp(new Vector3(last - 1.1, -1.5, 0), far) } else { a.lerp(new Vector3(0, 1.4, all2), far); b.lerp(new Vector3(0, -all2 * .085, 0), far) } eye.lerp(a, go); look.lerp(b, go); eye.x += ptr.x * .35; eye.y -= ptr.y * .2; cam.position.copy(eye); cam.lookAt(look); dust.position.x = Math.round(eye.x / .85) * .85; halo.position.x = eye.x; halo.material.opacity = lerp(.55, .2, go); halo.scale.setScalar(1 + go * 1.4 + far * 2);
    const vh = 2 * 11 * Math.tan(17.5 * Math.PI / 180), hs = clamp((st.brow - 74) / H * vh / 75, .008, Math.min(.034, vh * asp * .8 / 112)), // as big as the room above the headline allows
      ws = .0118, s = Math.exp(lerp(Math.log(hs), Math.log(ws), smooth(go, .15, .9))), u = ms / 1000 - hop, j = u < .8 ? Math.sin(u / .8 * Math.PI) : 0, vx = Math.abs(px - prevX) / dt; prevX = px; moving += ((vx > .12 ? 1 : 0) - moving) * .12;
    a.set(0, (.5 - st.brow / H) * vh + .15 + crab.foot * hs, 0); b.set(px, f.y + crab.foot * ws, f.z); const land = smooth(go, .15, .95); rig.position.lerpVectors(a, b, land); rig.position.y += Math.sin(land * Math.PI) * 1.1 + j * .7 * (1 - land * .5) + (1 - go) * Math.sin(t * 1.3) * .05; rig.position.y += st.drop; rig.scale.setScalar(s); rig.rotation.set((1 - land) * -ptr.y * .3, st.spin + lerp(ptr.x * .6, .5 * moving * (1 - far), land) + land * (1 - land) * 4 * Math.PI * 2 * .25, f.air * -.12 * land);
    key.position.copy(rig.position).add(a.set(-4, 6, 8)); key.target.position.copy(rig.position); back.position.copy(rig.position).add(a.set(2.6, 1.6, -2.4)); back.intensity = lerp(60, 14, go); crab.update(land > .9 && (moving > .3 || far > .5) ? 'working' : 'normal', t, dt); gl.render(scene, cam); done();
  }
  return { st, frame, again() { gl.render(scene, cam); done() }, size, point(x, y) { ptr.tx = x; ptr.ty = y }, jump(x, y) { const p = rig.position.clone().project(cam), dx = (p.x * .5 + .5) * W - x, dy = (.5 - p.y * .5) * H - y; if (Math.hypot(dx, dy) < H * .17) hop = performance.now() / 1000 } };
}
