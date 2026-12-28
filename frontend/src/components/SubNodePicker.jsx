import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from './Icon.jsx';
import './subnode-picker.css';
import { ATTACH_ICON, ATTACH_LABEL, ATTACH_HINT, TOOL_ICON, attachSuggestions, nodeTitle } from '../lib/graph.js';
import { TONE, toneOf } from '../lib/nodeTone.js';
import { useGlide, pointerLight } from '../lib/glide.js';

const EXTRA = { start: 'What you attach to Start is shared with every node.', mcpserver: 'An MCP Server takes only MCP Tool nodes.' };
const iconOf = (n) => ({ manim: 'chart', three: 'cube', hyperframes: 'globe' }[n.data?.engine] || TONE[n.type]?.icon || TOOL_ICON[n.type] || { transition: 'swap', mcpserver: 'plug' }[n.type] || 'play');
const SHOWN = 6; // tiles on the wire before the rest becomes "+n"
const light = pointerLight('.sn-card');

// The window behind the + of a node (double-click): tick the sub-nodes to add. The strip at the bottom shows them wired to the node before they exist.
export default function SubNodePicker({ node, onAdd, onClose }) {
  const [q, setQ] = useState(''); const [active, setActive] = useState(0); const [sel, setSel] = useState([]); const input = useRef(); const stage = useRef(null); const byKey = useRef(false);
  const glide = useGlide('.sn-card.active'); const setStage = useCallback((el) => { stage.current = el; glide.box(el); }, []);
  const all = attachSuggestions(node); const att = node.data?._att || {};
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  const items = all.filter(({ type }) => { const hay = `${ATTACH_LABEL[type]} ${ATTACH_HINT[type]} ${type}`.toLowerCase(); return terms.every((t) => hay.includes(t)); });
  const toggle = (type) => setSel((s) => (s.includes(type) ? s.filter((t) => t !== type) : [...s, type]));
  const add = (list) => { const types = list.filter((t) => all.some((a) => a.type === t)); if (types.length) onAdd(types); }; // every ticked sub-node, in the order they were ticked
  const now = items[active]?.type; const name = nodeTitle(node); const c = (t) => TONE[t]?.c || '#8b6cff';
  useEffect(() => { input.current?.focus({ preventScroll: true }); }, []);
  // the list keeps its full height while you search, so the window does not jump
  useLayoutEffect(() => { if (stage.current) stage.current.style.minHeight = `${stage.current.offsetHeight}px`; }, []);
  useLayoutEffect(() => { if (byKey.current) { byKey.current = false; stage.current?.querySelector('.sn-card.active')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } }, [active]);
  const move = (d) => { byKey.current = true; setActive((a) => (items[a + d] ? a + d : a)); };
  const cols = () => (stage.current ? getComputedStyle(stage.current.querySelector('.sn-grid') || stage.current).gridTemplateColumns.split(' ').length : 1);
  const onKey = (e) => {
    e.stopPropagation(); const typing = e.target === input.current;
    if (e.key === 'Escape') onClose();
    else if (e.key === 'ArrowDown') { e.preventDefault(); move(cols()); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-cols()); }
    else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !q) { e.preventDefault(); move(e.key === 'ArrowRight' ? 1 : -1); } // while there is text, left / right belong to the text cursor
    else if (e.key === ' ' && typing && !q) { e.preventDefault(); if (now) toggle(now); }
    else if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') { e.preventDefault(); add(sel.length ? sel : now ? [now] : []); }
  };
  const wired = sel.slice(0, sel.length > SHOWN ? SHOWN - 1 : SHOWN); const more = sel.length - wired.length;
  return createPortal( // a window over the whole page (not under the node), so nothing needs scrolling on the canvas
    <div className="sn-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }} onWheel={(e) => e.stopPropagation()}>
      <div className="sn" role="dialog" aria-label={`Add sub-nodes to ${name}`} style={{ '--nc': now ? c(now) : toneOf(node), '--pc': toneOf(node) }} onKeyDown={onKey} onKeyUp={(e) => e.stopPropagation()}>
        <div className="sn-search"><Icon name="search" size={19} />
          <input ref={input} value={q} placeholder="Search sub-nodes…" aria-label="Search sub-nodes" onChange={(e) => { setQ(e.target.value); setActive(0); }} />
          <button className="sn-x" onClick={onClose} title="Close (Esc)" aria-label="Close"><Icon name="x" size={14} /></button></div>
        <div className="sn-body" {...light}>
          <div className="sn-head"><h3>{q ? 'Results' : <>Add to {name}</>}</h3><p>{EXTRA[node.type] || 'Tick one or more. Each becomes a sub-node connected to this node.'}</p></div>
          <div className="sn-stage" ref={setStage}><span className="sn-glide" ref={glide.mark} />
            <div className={`sn-grid ${all.length < 2 ? 'one' : ''}`}>
              {items.map(({ type, recommended }, i) => { const on = sel.includes(type); return (
                <label key={type} className={`sn-card ${i === active ? 'active' : ''} ${on ? 'picked' : ''}`} style={{ '--c': c(type), '--i': i }} onPointerMove={() => i !== active && setActive(i)} onFocus={() => setActive(i)}>
                  <span className="sn-tile"><Icon name={ATTACH_ICON[type]} size={20} /></span>
                  <span className="sn-txt"><b>{ATTACH_LABEL[type]}{recommended && !q && <em>Suggested</em>}{!!att[type] && <em>Has one</em>}</b><small>{ATTACH_HINT[type]}</small></span>
                  <input type="checkbox" checked={on} onChange={() => toggle(type)} />
                </label>); })}
            </div>
            {!items.length && <div className="sn-empty"><b>Nothing matches “{q}”</b>Try a shorter word.</div>}
          </div>
        </div>
        <div className="sn-foot">
          <div className="sn-wired" aria-hidden="true"><span className="sn-tile sn-parent"><Icon name={iconOf(node)} size={22} /></span>
            {wired.map((t) => <i key={t} className="sn-bead" style={{ '--c': c(t) }}><span className="sn-tile"><Icon name={ATTACH_ICON[t]} size={15} /></span></i>)}
            {more > 0 && <i className="sn-bead"><span className="sn-tile sn-more">+{more}</span></i>}
            {!sel.length && now && <i className="sn-bead ghost" key="ghost"><span className="sn-tile"><Icon name={ATTACH_ICON[now]} size={15} /></span></i>}</div>
          <div className="sn-sum">{sel.length ? <><b>{sel.length} sub-node{sel.length === 1 ? '' : 's'}</b><small>{sel.map((t) => ATTACH_LABEL[t]).join(', ')}</small></> : <><b>Nothing ticked yet</b><small>{now ? <><kbd>↵</kbd> adds {ATTACH_LABEL[now]}{!q && <> · <kbd>Space</kbd> ticks it</>}</> : 'Clear the search to see them all'}</small></>}</div>
          <button className="sn-add" disabled={!sel.length} onClick={() => add(sel)}>Add {sel.length > 1 ? `${sel.length} ` : ''}sub-node{sel.length === 1 ? '' : 's'}</button>
        </div>
      </div>
    </div>, document.body);
}
