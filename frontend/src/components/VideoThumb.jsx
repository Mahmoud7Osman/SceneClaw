import React, { useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';

// A video's own picture in Files. The picture is grabbed once per file (a frame near the start, drawn small on a canvas) and kept in memory;
// only two files are read at a time and none keeps a connection open, so many large videos do not hold up the app's other requests.
// With `scrub`, moving the pointer across the picture plays through the video. A file this browser cannot decode keeps its icon.
const pics = new Map(); // key -> { img, dur } | null (cannot be shown)
const waiting = []; let busy = 0;
const pump = () => { while (busy < 2 && waiting.length) { const job = waiting.shift(); if (!job.live()) continue; busy++; grab(job.src).then((r) => { pics.set(job.key, r); if (pics.size > 400) pics.delete(pics.keys().next().value); job.done(r); }).finally(() => { busy--; pump(); }); } };
const free = (v) => { v.removeAttribute('src'); v.load(); };
const grab = (src) => new Promise((resolve) => {
  const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'metadata'; let over = false;
  const end = (r) => { if (over) return; over = true; clearTimeout(t); free(v); resolve(r); };
  const t = setTimeout(() => end(null), 15000);
  v.onerror = () => end(null);
  v.onloadedmetadata = () => { if (!v.videoWidth) return end(null); v.currentTime = Number.isFinite(v.duration) ? Math.min(1.5, v.duration * 0.2) : 0.1; };
  v.onseeked = () => {
    try { const c = document.createElement('canvas'); c.width = 400; c.height = Math.max(1, Math.round(400 * v.videoHeight / v.videoWidth)); c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); end({ img: c.toDataURL('image/jpeg', 0.8), dur: Number.isFinite(v.duration) ? v.duration : 0 }); } catch { end(null); }
  };
  v.src = src;
});
export const clock = (s) => { const t = Math.round(s); const h = Math.floor(t / 3600); const p = (n) => String(n).padStart(2, '0'); return h ? `${h}:${p(Math.floor(t / 60) % 60)}:${p(t % 60)}` : `${Math.floor(t / 60)}:${p(t % 60)}`; };

// mounted only while the pointer is on the picture; while one seek runs, only the newest position is remembered
function Scrub({ src, at }) {
  const ref = useRef(); const want = useRef(at); const [on, setOn] = useState(false); want.current = at;
  const go = () => { const v = ref.current; if (!v || v.seeking || !Number.isFinite(v.duration)) return; const t = Math.min(want.current * v.duration, v.duration - 0.05); if (Math.abs(v.currentTime - t) > 0.04) v.currentTime = Math.max(0, t); };
  useEffect(() => { const v = ref.current; v.src = src; return () => free(v); }, [src]);
  useEffect(go, [at]);
  return <video ref={ref} className={on ? 'on' : ''} muted playsInline preload="metadata" onLoadedMetadata={go} onSeeked={() => { setOn(true); go(); }} />;
}

export default function VideoThumb({ src, version, scrub }) {
  const key = `${src}|${version || ''}`; const box = useRef(); const [pic, setPic] = useState(() => pics.get(key)); const [at, setAt] = useState(null);
  useEffect(() => {
    if (pics.has(key)) { setPic(pics.get(key)); return undefined; }
    setPic(undefined); let live = true; let asked = false;
    const io = new IntersectionObserver(([e]) => { if (!e.isIntersecting || asked) return; asked = true; io.disconnect(); waiting.push({ key, src, live: () => live, done: (r) => live && setPic(r) }); pump(); }, { rootMargin: '150px' });
    io.observe(box.current); return () => { live = false; io.disconnect(); };
  }, [key]);
  const canScrub = scrub && pic?.dur > 0;
  const move = (e) => { if (!canScrub || e.pointerType === 'touch') return; const r = box.current.getBoundingClientRect(); setAt(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width))); };
  return (<span ref={box} className={`fe-vid ${pic ? 'has' : ''}`} onPointerMove={move} onPointerLeave={() => setAt(null)}>
    {pic ? <img src={pic.img} alt="" draggable={false} /> : <Icon name="media" size={20} />}
    {canScrub && at !== null && <><Scrub src={src} at={at} /><i className="fe-scrub" style={{ transform: `scaleX(${at})` }} /></>}
    {scrub && pic?.dur > 0 && <em className="fe-dur">{at === null ? clock(pic.dur) : clock(at * pic.dur)}</em>}
  </span>);
}
