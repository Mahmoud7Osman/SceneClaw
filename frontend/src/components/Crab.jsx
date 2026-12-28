import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { SHAPES, pose, attrs, draw, animate } from '../lib/crab.js';
import { useCrabOut } from '../lib/crabOut.js';
import { useCrabFace, watchLevel } from '../lib/crabView.js';

// The SceneClaw logo, alive. size = its width (it is wider than tall). mood: what its screen shows (lib/crab.js); level(): the progress for 'watching'.
export default function Crab({ size = 64, mood = 'normal', level, className = '' }) {
  const kind = size > 40 ? 'big' : 'small', id = 'crab' + useId().replace(/\W/g, ''), el = useRef(null), live = useRef(null);
  const html = useMemo(() => ({ __html: draw(kind, attrs(SHAPES[kind], pose(SHAPES[kind], 'logo', 0)), { tile: false, id }) }), [kind, id]);
  useEffect(() => { live.current = animate(el.current, { size: kind }); return () => live.current.stop(); }, [kind]);
  useEffect(() => { live.current?.set(mood, level); }, [mood, level, kind]);
  return <svg ref={el} className={`crab ${className}`} viewBox="0 7 64 50" width={size} height={Math.round(size * 50 / 64)} aria-hidden="true" dangerouslySetInnerHTML={html} />;
}

// The top bar sits outside the editor, so the editor tells it here whether the open project is running something.
const bus = new EventTarget(); let busyNow = false;
const say = (v) => { if (v !== busyNow) { busyNow = v; bus.dispatchEvent(new Event('change')); } };
export function CrabBusy({ on }) { useEffect(() => { say(!!on); return () => say(false); }, [on]); return null; }
export function HeaderCrab({ size }) {
  const [busy, setBusy] = useState(busyNow); const out = useCrabOut(), face = useCrabFace(), was = useRef(false); // out: it is on the canvas (CanvasCrab.jsx), only its outline stays here
  useEffect(() => { const f = () => setBusy(busyNow); f(); bus.addEventListener('change', f); return () => bus.removeEventListener('change', f); }, []);
  useEffect(() => { if (was.current && !out) document.querySelector('.brand .crab')?.animate([{ scale: 1.35 }, { scale: .9, offset: .45 }, { scale: 1 }], { duration: 420, easing: 'ease-out' }); was.current = out; }, [out]);
  return <Crab size={size} mood={out ? 'normal' : face || (busy ? 'working' : 'normal')} level={watchLevel} className={out ? 'away' : ''} />;
}
