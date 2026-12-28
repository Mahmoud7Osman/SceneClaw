import { useMemo, useRef } from 'react';

// Keeps the canvas fast: React redraws whatever gets a NEW object or function, even when nothing in it changed. These helpers hand out the previous one
// while its content is the same, so moving one node redraws that node (not all of them, the side panel and the menus), and a progress number redraws what shows it.

// Same content? Plain objects, arrays and Sets are compared by value, everything else (functions too) by identity.
export function same(a, b) {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (a instanceof Set) return b instanceof Set && a.size === b.size && [...a].every((x) => b.has(x));
  const p = Object.getPrototypeOf(a); if ((p !== Object.prototype && p !== null) || Object.getPrototypeOf(b) !== p) return false;
  const k = Object.keys(a); return k.length === Object.keys(b).length && k.every((x) => Object.hasOwn(b, x) && same(a[x], b[x]));
}

// A value: the previous one while the new one says the same.
export function useSteadyValue(v) { const r = useRef(v); if (!same(r.current, v)) r.current = v; return r.current; }

// Nodes or wires (by id): every item that did not change stays the same object, and so does the list when nothing did.
// epoch: when it changes every item is handed out anew. For what the items show but do not carry (the option lists in lib/graph.js, which load after the page).
export function useSteadyList(list, epoch) {
  const r = useRef({ epoch, by: new Map(), out: [] });
  return useMemo(() => {
    const was = r.current; const fresh = was.epoch !== epoch;
    const out = list.map((n) => { if (fresh) return { ...n, data: { ...n.data } }; const o = was.by.get(n.id); return o && same(o, n) ? o : n; });
    if (!fresh && out.length === was.out.length && out.every((n, i) => n === was.out[i])) return was.out;
    r.current = { epoch, by: new Map(out.map((n) => [n.id, n])), out }; return out;
  }, [list, epoch]);
}

// The project as the panels and menus see it: while a node is being dragged and ONLY positions change, it stays what it was; they catch up when the node is let go.
const MOVES = new Set(['position', 'dragging']);
const onlyMoved = (a, b) => a === b || (Object.keys({ ...a, ...b }).every((k) => MOVES.has(k) || a[k] === b[k]));
export function useStillProject(project) {
  const r = useRef(project); const p = r.current;
  if (p !== project) {
    const still = p && project && project.nodes.some((n) => n.dragging) && p.nodes.length === project.nodes.length
      && Object.keys(project).every((k) => k === 'nodes' || p[k] === project[k]) && project.nodes.every((n, i) => onlyMoved(p.nodes[i], n));
    if (!still) r.current = project;
  }
  return r.current;
}

// For things made after an early return, where hooks are not allowed:
//   fns('name', { a, b })  the same functions on every render; each call runs the newest version, so nothing works with old data
//   value('name', { … })   the previous object while its fields are the same ones
export function useSteady() {
  const r = useRef(null);
  if (!r.current) {
    const F = {}; const V = {};
    r.current = {
      fns(name, now) { const s = (F[name] ||= { now, out: {} }); s.now = now; for (const k of Object.keys(now)) s.out[k] ||= (...a) => s.now[k](...a); return s.out; },
      value(name, now) { const o = V[name]; const k = Object.keys(now); return o && k.length === Object.keys(o).length && k.every((x) => Object.is(o[x], now[x])) ? o : (V[name] = now); },
    };
  }
  return r.current;
}
