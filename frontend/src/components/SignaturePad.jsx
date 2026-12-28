import React, { useEffect, useMemo, useRef, useState } from 'react';
import Icon from './Icon.jsx';

// Sign by drawing (mouse, finger, pen) or by typing the name in a handwriting font of this computer. onChange(png): a PNG data URL of dark ink on nothing, or null.
const W = 560; const H = 170; const INK = '#1b2149'; const SCALE = 2;
const HANDS = [['Snell Roundhand', 'Segoe Script', 'Z003', 'URW Chancery L', 'Apple Chancery', 'Lucida Handwriting', 'Dancing Script'], ['Bradley Hand', 'Ink Free', 'Segoe Print', 'Noteworthy', 'Caveat', 'Comic Neue', 'Chalkduster']];
// a font is there when it draws at least one text wider or narrower than both of its stand-ins
const there = (() => { const seen = {}; return (f) => { if (f in seen) return seen[f]; const c = document.createElement('canvas').getContext('2d'); const w = (x) => { c.font = `40px ${x}`; return c.measureText('Signature mWQil').width; }; return (seen[f] = w(`"${f}", monospace`) !== w('monospace') || w(`"${f}", serif`) !== w('serif')); }; })();

const sheet = () => { const c = document.createElement('canvas'); c.width = W * SCALE; c.height = H * SCALE; const g = c.getContext('2d'); g.scale(SCALE, SCALE); g.strokeStyle = INK; g.fillStyle = INK; g.lineCap = 'round'; g.lineJoin = 'round'; return [c, g]; };
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
function segment(g, s, i) { // from the middle before point i to the middle after it: a smooth line that is thinner where the hand was fast
  const p = s[i]; if (!i) { if (s.length === 1) { g.beginPath(); g.arc(p[0], p[1], p[2] * 0.6, 0, 7); g.fill(); } return; }
  const from = i > 1 ? mid(s[i - 2], s[i - 1]) : s[0]; const to = i === s.length - 1 && s.end ? p : mid(s[i - 1], p); g.lineWidth = p[2]; g.beginPath(); g.moveTo(from[0], from[1]); g.quadraticCurveTo(s[i - 1][0], s[i - 1][1], to[0], to[1]); g.stroke();
}
const drawAll = (g, strokes) => { g.clearRect(0, 0, W, H); for (const s of strokes) for (let i = 0; i < s.length; i++) segment(g, s, i); };
function write(g, text, font) { let size = 74; const set = () => { g.font = `${font.slant ? 'italic ' : ''}${size}px ${font.css}`; }; set(); while (size > 18 && g.measureText(text).width > W - 60) { size -= 2; set(); } g.textBaseline = 'middle'; g.fillText(text, 30, H * 0.52); }

export default function SignaturePad({ name, onChange }) {
  const [how, setHow] = useState('draw'); const [style, setStyle] = useState(0); const [strokes, setStrokes] = useState([]); const cv = useRef(); const live = useRef(null); const cb = useRef(onChange); cb.current = onChange;
  const fonts = useMemo(() => { const hand = HANDS.map((l) => l.find(there)).filter(Boolean).map((f) => ({ css: `"${f}", cursive` })); return [...hand, { css: 'Georgia, "Liberation Serif", "Noto Serif", serif', slant: true }]; }, []);
  const typed = name.trim(); const font = fonts[style] || fonts[0];
  useEffect(() => { // what is on the paper = what goes into the PDF
    const g = cv.current?.getContext('2d'); if (g) { g.setTransform(SCALE, 0, 0, SCALE, 0, 0); g.strokeStyle = INK; g.fillStyle = INK; g.lineCap = 'round'; g.lineJoin = 'round'; drawAll(g, how === 'draw' ? strokes : []); if (how === 'type' && typed) write(g, typed, font); }
    const long = strokes.reduce((a, s) => a + s.reduce((b, p, i) => b + (i ? Math.hypot(p[0] - s[i - 1][0], p[1] - s[i - 1][1]) : 0), 0), 0);
    if (how === 'draw' ? long < 40 : !typed) return cb.current(null); const [c, o] = sheet(); if (how === 'draw') drawAll(o, strokes); else write(o, typed, font); cb.current(c.toDataURL('image/png')); return undefined;
  }, [how, strokes, typed, style]); // eslint-disable-line react-hooks/exhaustive-deps
  const at = (e) => { const r = cv.current.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H]; };
  const down = (e) => { if (how !== 'draw' || (e.pointerType === 'mouse' && e.button)) return; e.preventDefault(); e.currentTarget.setPointerCapture?.(e.pointerId); live.current = { id: e.pointerId, t: e.timeStamp, w: 2.6, s: [[...at(e), 2.6]] }; };
  const move = (e) => { const l = live.current; if (!l || l.id !== e.pointerId) return; const g = cv.current.getContext('2d');
    for (const x of e.nativeEvent.getCoalescedEvents?.().length ? e.nativeEvent.getCoalescedEvents() : [e.nativeEvent]) { const p = at(x); const o = l.s.at(-1); const d = Math.hypot(p[0] - o[0], p[1] - o[1]); if (d < 1.2 || l.s.length > 4000) continue; const v = d / Math.max(1, x.timeStamp - l.t); l.t = x.timeStamp; l.w += (Math.max(1.5, 3.9 - v * 1.5) - l.w) * 0.25; l.s.push([...p, l.w]); segment(g, l.s, l.s.length - 1); } };
  const up = (e) => { const l = live.current; if (!l || l.id !== e.pointerId) return; live.current = null; l.s.end = true; setStrokes((x) => [...x, l.s]); };
  const tab = (id, icon, t) => <button type="button" className={how === id ? 'on' : ''} aria-pressed={how === id} onClick={() => setHow(id)}><Icon name={icon} size={14} />{t}</button>;
  return (<div className="sg">
    <div className="sg-bar"><span className="sh-pre">{tab('draw', 'pen', 'Draw')}{tab('type', 'type', 'Type')}</span><span className="grow" />
      {how === 'draw' ? <><button type="button" className="sx-btn" disabled={!strokes.length} onClick={() => setStrokes(strokes.slice(0, -1))}><Icon name="undo" size={14} />Undo</button><button type="button" className="sx-btn" disabled={!strokes.length} onClick={() => setStrokes([])}>Clear</button></>
        : fonts.map((f, i) => <button type="button" key={i} className={`sx-btn sg-font ${i === style ? 'on' : ''}`} aria-pressed={i === style} aria-label={`Style ${i + 1}`} style={{ fontFamily: f.css, fontStyle: f.slant ? 'italic' : undefined }} onClick={() => setStyle(i)}>Abc</button>)}</div>
    <div className={`sg-paper ${how}`}><canvas ref={cv} width={W * SCALE} height={H * SCALE} role="img" aria-label={how === 'draw' ? 'Draw your signature here' : `Your name as a signature: ${typed}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
      {how === 'draw' && !strokes.length && <span>Sign here with the mouse, a finger or a pen</span>}{how === 'type' && !typed && <span>Write your name above</span>}<i /></div>
  </div>);
}
