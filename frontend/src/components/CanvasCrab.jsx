import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { ViewportPortal, useReactFlow } from '@xyflow/react';
import { createCrab, markup } from '../lib/canvasCrab.js';
import { createRig, SKULL } from '../lib/crabRig.js';
import { useCanvasCrab, setCrabOut } from '../lib/crabOut.js';
import { crabFace, watchLevel } from '../lib/crabView.js';
import './canvas-crab.css';
import './crab-rig.css';

// The logo crab on the canvas: it goes to the node that is running and shows how it went (lib/canvasCrab.js decides and draws). Off in Settings → Canvas, and for
// people whose computer asks for less motion. On a rope or in the
// helicopter it is drawn in a layer of its own over the visible part of the canvas (lib/crabRig.js): only the rope and the helicopter take clicks there. The skull button gets rid of it.
const Here = ({ say }) => { useEffect(() => { say(true); }, [say]); return null; };
function CanvasCrab(props) {
  const on = useCanvasCrab(); const calm = useMemo(() => matchMedia('(prefers-reduced-motion:reduce)').matches, []);
  const [there, setThere] = useState(false); // React Flow makes the layer that moves with the canvas a moment after the first draw
  if (!on || calm) return null; return there ? <Rig {...props} /> : <ViewportPortal><Here say={setThere} /></ViewportPortal>;
}
const SKULL_HTML = { __html: SKULL };
function Rig({ runs, ready, startId, finishId, edges }) {
  const rf = useReactFlow(), svg = useRef(null), crab = useRef(null), wake = useRef(() => {}), over = useRef(null); const [alive, setAlive] = useState(false), [pressed, setPressed] = useState(false); const html = useMemo(() => ({ __html: markup() }), []);
  useEffect(() => {
    const pane = svg.current.closest('.react-flow'), host = over.current; let W = 0, H = 0, bar = 0, dock = 0, read = 0;
    const size = () => { const st = getComputedStyle(pane); bar = parseFloat(st.getPropertyValue('--bar')) || 0; dock = parseFloat(st.getPropertyValue('--dock')) || 0; W = pane.clientWidth; H = pane.clientHeight; };
    // the visible part of the canvas in pixels: where a node is follows from the pan and the zoom, so nothing has to be measured on the page
    const layout = () => { if (performance.now() - read > 400) { read = performance.now(); size(); } if (!W) return null; const { x, y, zoom: z } = rf.getViewport(); return { W, H, left: 0, top: 0, key: Math.round(z * 100) + (z > 0 ? '' : ''), ids: () => rf.getNodes().map((n) => n.id),
      rect: (id) => { const n = rf.getInternalNode(id), p = n?.internals.positionAbsolute; return n?.measured?.width ? { x: x + p.x * z, y: y + p.y * z, w: n.measured.width * z, h: n.measured.height * z } : null; } }; };
    const toPx = (p) => { const v = rf.getViewport(); return { x: v.x + p.x * v.zoom, y: v.y + p.y * v.zoom }; }, toFlow = (p) => { const v = rf.getViewport(); return { x: (p.x - v.x) / v.zoom, y: (p.y - v.y) / v.zoom }; }; size(); let rig = null;
    const c = crab.current = createCrab({ svg: svg.current, rf, onOut: setCrabOut, face: crabFace, level: watchLevel, toPx, toFlow, skyAt: () => toFlow({ x: 0, y: bar }), floorAt: () => toFlow({ x: 0, y: H }).y, onAlive: (v) => { setAlive(v); if (v) setPressed(false); },
      rig: (on) => (rig = createRig({ cls: 'crab-rig', id: 'canvasrig', around: true, mount: (...l) => host.append(...l), layout, top: () => bar, floor: () => dock, scale: () => Math.max(.72, Math.min(1.15, (rf.getZoom() || 1) * 1.05)), nest: { l: 300, r: 120 }, face: crabFace, level: watchLevel, ...on })),
      logoAt: () => { const r = document.querySelector('.brand .crab')?.getBoundingClientRect(); return rf.screenToFlowPosition(r ? { x: r.left + r.width / 2, y: r.bottom } : { x: 150, y: 0 }); },
      nudge: (id, px) => pane.querySelector(`.react-flow__node[data-id="${CSS.escape(id)}"] > *`)?.animate([{ translate: '0 0' }, { translate: `0 ${px}px`, offset: .3 }, { translate: '0 -1px', offset: .7 }, { translate: '0 0' }], { duration: 380, easing: 'ease-out' }) });
    let id = 0; const loop = (t) => { const a = c.tick(t), b = rig.tick(t); id = a || b ? requestAnimationFrame(loop) : 0; }; // it sleeps while the crab is in the logo
    wake.current = () => { if (!id) { rig.wake(); id = requestAnimationFrame(loop); } };
    return () => { cancelAnimationFrame(id); wake.current = () => {}; setCrabOut(false); host.replaceChildren(); };
  }, [rf]);
  const wires = useRef(edges); wires.current = edges;
  useEffect(() => { if (!ready) return; crab.current.feed(runs, { startId, finishId, edges: wires.current }); wake.current(); }, [runs, ready, startId, finishId]);
  const kill = () => { if (pressed) return; setPressed(true); setTimeout(() => { crab.current?.kill(); wake.current(); }, 260); }; // first the skull opens its mouth
  return (<><ViewportPortal><svg ref={svg} className="canvas-crab" width="1" height="1" aria-hidden="true" dangerouslySetInnerHTML={html} /></ViewportPortal><div ref={over} className="crab-over" />
    <button type="button" className={`skull ${alive ? 'on' : ''} ${pressed ? 'go' : ''}`} disabled={!alive || pressed} title="Do not press" aria-label="Get rid of the crab until the next run" onClick={kill} dangerouslySetInnerHTML={SKULL_HTML} /></>);
}
export default memo(CanvasCrab);
