// The glass cards of the chain, and the wires that stay plugged into them wherever they float.
import { Group, Mesh, BufferGeometry, Float32BufferAttribute, PlaneGeometry, ExtrudeGeometry, SphereGeometry, TorusGeometry, Shape, Vector2, Vector3, Color, MeshPhysicalMaterial, MeshBasicMaterial, ShaderMaterial, CanvasTexture, LinearFilter, AdditiveBlending } from './three.js';
import { SCENES, STILL } from './art.js';
import { soft } from './soft.js';

const D = '"Funnel Display", sans-serif', B = '"Funnel Sans", sans-serif', K = 260, raw = (c) => new Color(c).convertLinearToSRGB(), PW = 640, PH = 360;
const paper = (w, h) => { const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); return [c.getContext('2d'), c.width, c.height, c] }, tex = (c) => { const t = new CanvasTexture(c); t.anisotropy = 8; return t };

function icon(g, n, x, y, s) { // the coloured tile with its sign
  const l = g.createLinearGradient(x, y, x + s * .4, y + s); l.addColorStop(0, '#ffffff66'); l.addColorStop(.5, '#ffffff00'); for (const f of [n.c, l]) { g.fillStyle = f; g.beginPath(); g.roundRect(x, y, s, s, s * .3); g.fill() }
  g.save(); g.translate(x + s / 2, y + s / 2); g.scale(s / 76, s / 76); g.fillStyle = n.scene === undefined ? '#120c0e' : '#fff'; g.beginPath();
  if (n.kind === 'finish') g.roundRect(-13, -13, 26, 26, 6); else if (n.kind === 'Transition') { g.moveTo(-23, -17); g.lineTo(0, 0); g.lineTo(-23, 17); g.moveTo(23, -17); g.lineTo(0, 0); g.lineTo(23, 17) } else { g.moveTo(-10, -18); g.lineTo(18, 0); g.lineTo(-10, 18) } g.fill(); g.restore();
}
function label(n, h) { // everything that is written on the glass
  const [g, w, H, c] = paper(n.w * K, h * K), big = n.scene !== undefined, two = big || n.kind === 'Transition', s = big ? 86 : 74, x = big ? 30 : 34, y = (H - s) / 2; icon(g, n, x, y, s);
  g.fillStyle = '#fff6ef'; g.font = `650 ${big ? 46 : 56}px ${D}`; g.fillText(n.name, x + s + 22, two ? H / 2 + (big ? 32 : 38) : H / 2 + 19); if (two) { g.fillStyle = '#d3c1b8'; g.font = `500 28px ${B}`; g.fillText(n.kind, x + s + 22, H / 2 - (big ? 17 : 18)) }
  if (big) { g.translate(w - 56, H / 2); g.fillStyle = '#34d399'; g.beginPath(); g.arc(0, 0, 23, 0, 7); g.fill(); g.strokeStyle = '#06281b'; g.lineWidth = 7; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(-10, 1); g.lineTo(-2, 9); g.lineTo(11, -8); g.stroke() } return tex(c);
}
function prompt(n) { const [g, w, h, c] = paper(PW, PH), lines = []; g.font = `500 41px ${B}`; let l = ''; for (const s of n.say.split(' ')) { if (g.measureText(l + s).width > w - 96) { lines.push(l); l = '' } l += s + ' ' } lines.push(l); g.fillStyle = '#ffeadf'; lines.forEach((s, i) => g.fillText(s, 46, h / 2 + 14 + (i - (lines.length - 1) / 2) * 54)); return tex(c) }

const FLAT = 'varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }';
const SKIN = `varying vec2 u; uniform vec2 size; uniform float r,ph,lit,time,seed,live; uniform vec3 c; uniform sampler2D lab,say,pic;
float box(vec2 p, vec2 b, float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
void main(){
  vec2 p=(u-.5)*size; float d=box(p,size*.5,r), aa=fwidth(d)+.0005, shape=1.-smoothstep(-aa,aa*.2,d); if(shape<.002) discard;
  float tl=clamp(1.-length((p-vec2(-size.x,size.y)*.5)/size.x),0.,1.), on=smoothstep(0.,.25,lit);
  vec3 col=mix(vec3(.085,.062,.072),c,tl*tl*(.2+.3*on)); float a=.8;
  float split=size.y*.5-ph;
  if(ph>0. && p.y>split){ // the prompt, and the picture that is wiped over it
    vec2 q=vec2(u.x,(p.y-split)/ph); vec4 s=texture2D(say,q); float shim=smoothstep(.75,1.,sin(q.x*2.4-q.y*.7-time*1.5+seed)); vec3 dark=mix(vec3(.035,.026,.032),c,.05+.05*shim); dark=mix(dark,s.rgb,s.a*(.86+.14*shim));
    float edge=lit*1.24-.12+(q.y-.5)*.12, m=1.-smoothstep(edge-.012,edge+.012,q.x), line=exp(-abs(q.x-edge)*26.)*step(.001,lit)*step(lit,.999); col=mix(dark,texture2D(pic,q).rgb,m)+mix(c,vec3(1.),.45)*line; a=.97; col*=mix(.72,1.,smoothstep(0.,.05,abs(q.y)));
  } else { vec4 s=texture2D(lab, ph>0. ? vec2(u.x,u.y*size.y/(size.y-ph)) : u); float ok=ph>0. && p.x>size.x*.5-.36 ? smoothstep(.85,1.,lit) : 1.; col=mix(col,s.rgb,s.a*ok); a=mix(a,1.,s.a*ok); }
  float glare=exp(-pow((p.x+p.y*.55-(fract(time*.075+seed*.37)*3.4-1.2)*size.x)/.32,2.)); col+=glare*.055*vec3(1.,.93,.9);
  float rim=smoothstep(-.021-aa,-.021+aa,d), ang=atan(p.y/size.y,p.x/size.x)/6.2832, beam=pow(fract(ang-time*.22+seed),5.)+pow(fract(ang-time*.22+seed+.5),9.)*.5;
  vec3 edgec=mix(vec3(.36,.29,.31)*(.55+u.y*.9),c*1.05,on*.75)+mix(c,vec3(1.),.55)*beam*(.3+.7*on)*live; col=mix(col,edgec,rim); a=mix(a,1.,rim*.9);
  col+=c*exp(d*9.)*.13*on; gl_FragColor=vec4(col,a*shape); }`;

export function makeCard(n, i) {
  const g = new Group(), big = n.scene !== undefined, ph = big ? n.w * PH / PW : 0, r = big ? .2 : .27, w = n.w / 2 - .03, h = n.h / 2 - .03, q = r - .03, s = new Shape(); s.moveTo(-w + q, -h); s.lineTo(w - q, -h); s.absarc(w - q, -h + q, q, -Math.PI / 2, 0); s.lineTo(w, h - q); s.absarc(w - q, h - q, q, 0, Math.PI / 2); s.lineTo(-w + q, h); s.absarc(-w + q, h - q, q, Math.PI / 2, Math.PI); s.lineTo(-w, -h + q); s.absarc(-w + q, -h + q, q, Math.PI, Math.PI * 1.5);
  const glass = new MeshPhysicalMaterial({ color: '#2b1d22', roughness: .2, metalness: .3, clearcoat: 1, clearcoatRoughness: .12, envMapIntensity: 1.3, emissive: new Color(n.c), emissiveIntensity: 0, transparent: true, opacity: .74 }), slab = soft(new ExtrudeGeometry(s, { depth: .05, bevelEnabled: true, bevelThickness: .04, bevelSize: .03, bevelSegments: 6, curveSegments: 14 })); slab.translate(0, 0, -.025); g.add(new Mesh(slab, glass));
  let pc = null, pt = null; const [t0, t1] = [[.3, 4.5], [2.4, 7.8], [0, 10], [.3, 7.6]][n.scene] || []; if (big) { const [a, , , c] = paper(PW, PH); pc = a; SCENES[n.scene](pc, PW, PH, STILL[n.scene]); pt = tex(c); pt.generateMipmaps = false; pt.minFilter = LinearFilter }
  const skin = new ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: FLAT, fragmentShader: SKIN, uniforms: { size: { value: new Vector2(n.w, n.h) }, r: { value: r }, ph: { value: ph }, lit: { value: 0 }, time: { value: 0 }, seed: { value: i * .39 }, live: { value: 1 }, c: { value: raw(n.c) }, lab: { value: label(n, n.h - ph) }, say: { value: big ? prompt(n) : null }, pic: { value: pt } } }), front = new Mesh(new PlaneGeometry(n.w, n.h), skin); front.position.z = .085; front.renderOrder = 2; g.add(front);
  // a socket on each side that has a wire
  const ports = [-1, 1].map((side) => { if (n.kind === (side < 0 ? 'start' : 'finish')) return null; const ring = new Mesh(new TorusGeometry(.085, .024, 12, 28), new MeshPhysicalMaterial({ color: '#4a383d', roughness: .3, clearcoat: 1 })), core = new Mesh(new SphereGeometry(.058, 18, 14), new MeshBasicMaterial({ color: '#5a4649', toneMapped: false })); ring.position.set(side * n.w / 2, 0, .07); core.position.copy(ring.position); g.add(ring, core); return core.material }), hot = new Color(n.c).lerp(new Color('#fff'), .35), cold = new Color('#5a4649');
  return { g, big, set(lit, t, calm) { skin.uniforms.lit.value = lit; skin.uniforms.time.value = t; glass.emissiveIntensity = lit * .22; ports.forEach((m) => m?.color.copy(cold).lerp(hot, lit)); this.lit = lit; skin.uniforms.live.value = calm ? 0 : 1 },
    play(t, gl) { if (!big || this.lit < .02) return; SCENES[n.scene](pc, PW, PH, t0 + (t + i * 1.3) % (t1 - t0)); pt.needsUpdate = true; gl.initTexture(pt) } };
}

const TUBE = `attribute vec2 ring; varying float k; varying vec3 vn; uniform vec3 a,b,c,d; uniform float r;
void main(){ float t=position.x, s=1.-t; k=t; vec3 p=a*s*s*s+b*3.*s*s*t+c*3.*s*t*t+d*t*t*t, q=normalize((b-a)*s*s+(c-b)*2.*s*t+(d-c)*t*t+vec3(1e-5)), n=normalize(cross(q,normalize(vec3(.12,.21,1.)))), m=cross(q,n), o=n*ring.x+m*ring.y; vn=normalize(normalMatrix*o); gl_Position=projectionMatrix*modelViewMatrix*vec4(p+o*r,1.); }`;
const FLOW = `varying float k; varying vec3 vn; uniform float draw,lit,fade,time,len; uniform vec3 ca,cb; float on(){ return (1.-smoothstep(lit-.01,lit+.01,k))*fade; } float head(){ return exp(-abs(k-lit)*len*3.2)*step(.004,lit)*step(lit,.996)*fade; } float flow(){ return pow(fract(k*len*.42-time*.9),7.); }`;
function tube(SEG = 72, R = 12) { const p = [], ring = [], ix = []; for (let i = 0; i <= SEG; i++) for (let j = 0; j <= R; j++) { p.push(i / SEG, 0, 0); ring.push(Math.cos(j / R * 6.28319), Math.sin(j / R * 6.28319)); if (i < SEG && j < R) { const o = i * (R + 1) + j, u = o + R + 1; ix.push(o, o + 1, u, u, o + 1, u + 1) } } const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(p, 3)); g.setAttribute('ring', new Float32BufferAttribute(ring, 2)); g.setIndex(ix); return g }
let shared;
export function makeLink(from, to) {
  shared ||= tube(); const v = () => ({ value: new Vector3() }), U = { a: v(), b: v(), c: v(), d: v(), draw: { value: 1 }, lit: { value: 0 }, fade: { value: 1 }, time: { value: 0 }, len: { value: 1 }, ca: { value: raw(from.c) }, cb: { value: raw(to.c) } }, group = new Group();
  const core = new Mesh(shared, new ShaderMaterial({ uniforms: { ...U, r: { value: .034 } }, vertexShader: TUBE, fragmentShader: FLOW + 'void main(){ if(k>draw) discard; float z=clamp(normalize(vn).z,0.,1.); vec3 c=mix(vec3(.33,.25,.265),mix(ca,cb,k)*1.05,on()); c*=.5+.6*z; c+=vec3(1.,.93,.86)*(flow()*on()*.75+head()*1.2)+pow(z,18.)*.16; gl_FragColor=vec4(c,1.); }' }));
  const aura = new Mesh(shared, new ShaderMaterial({ uniforms: { ...U, r: { value: .2 } }, transparent: true, depthWrite: false, blending: AdditiveBlending, vertexShader: TUBE, fragmentShader: FLOW + 'void main(){ if(k>draw) discard; float z=pow(clamp(normalize(vn).z,0.,1.),3.5); vec3 c=mix(ca,cb,k); gl_FragColor=vec4(mix(c,vec3(1.,.9,.8),head()*.6),z*(on()*(.2+.35*flow())+head()*.95)); }' })); aura.renderOrder = 3; core.frustumCulled = aura.frustumCulled = false; group.add(core, aura);
  const A = new Vector3(), Z = new Vector3(), e = new Vector3(); return { group, set(ga, gb, t, lit, fade, loose, draw) { // from the right socket of one card to the left socket of the next
    A.set(from.w / 2, 0, .06); ga.localToWorld(A); Z.set(-to.w / 2, 0, .06); gb.localToWorld(Z); const far = A.distanceTo(Z), pull = far * (.36 + loose * .14); U.a.value.copy(A); U.d.value.copy(Z); e.set(1, 0, 0).transformDirection(ga.matrixWorld); e.z *= 1 - loose * .85; U.b.value.copy(A).addScaledVector(e, pull); e.set(-1, 0, 0).transformDirection(gb.matrixWorld); e.z *= 1 - loose * .85; U.c.value.copy(Z).addScaledVector(e, pull); const sway = loose * far * .07; U.b.value.y += Math.sin(t * .9 + from.at.x) * sway; U.c.value.y += Math.cos(t * .8 + to.at.x) * sway; U.time.value = t; U.lit.value = lit; U.fade.value = fade; U.draw.value = draw; U.len.value = far } };
}
