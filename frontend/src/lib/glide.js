import { useEffect, useLayoutEffect, useRef, useState } from 'react';
// A highlight (or pill) that is laid over the active element of a list; the CSS transition on its transform makes it glide there.
// `box` must be the positioned element that holds both. No element = the mark is hidden.
export const putOver = (mark, el, box) => {
  if (!mark) return; if (!el) { mark.style.opacity = 0; return; }
  let x = 0, y = 0; for (let e = el; e && e !== box; e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop; }
  mark.style.opacity = 1; for (const [k, v] of [['x', x], ['y', y], ['w', el.offsetWidth], ['h', el.offsetHeight]]) mark.style.setProperty(`--${k}`, `${v}px`);
};

// The same for a component: put `box` and `mark` on the list and its mark; `sel` = the selector of the active element inside the box.
export function useGlide(sel) {
  const [el, box] = useState(null); const mark = useRef(null); const shown = useRef(false);
  const place = () => {
    const m = mark.current; if (!el || !m) return; const to = el.querySelector(sel);
    if (to && !shown.current) { m.style.transition = 'none'; putOver(m, to, el); void m.offsetWidth; m.style.transition = ''; } else putOver(m, to, el); // the first time it is simply there: nothing flies in from the corner
    shown.current = !!to;
  };
  const ref = useRef(place); ref.current = place;
  useLayoutEffect(() => { place(); });
  useEffect(() => { if (!el) return undefined; const ro = new ResizeObserver(() => ref.current()); ro.observe(el); return () => ro.disconnect(); }, [el]);
  return { box, mark };
}

// The light around the pointer: every element that matches gets the pointer's position relative to itself (--mx / --my), so its neighbours' edges light up too.
export const pointerLight = (sel) => ({
  onPointerMove: (e) => { const b = e.currentTarget; const { clientX: x, clientY: y } = e; if (b._light) return; b._light = requestAnimationFrame(() => { b._light = 0;
    const all = [...b.querySelectorAll(sel)].map((el) => [el, el.getBoundingClientRect()]); for (const [el, o] of all) { el.style.setProperty('--mx', `${x - o.left}px`); el.style.setProperty('--my', `${y - o.top}px`); } b.dataset.lit = ''; }); },
  onPointerLeave: (e) => { const b = e.currentTarget; cancelAnimationFrame(b._light); b._light = 0; delete b.dataset.lit; },
});
