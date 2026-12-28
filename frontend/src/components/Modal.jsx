import React, { useEffect, useRef } from 'react';
import Icon from './Icon.jsx';
import { createPortal } from 'react-dom';
import './windows.css';

// Esc closes only the top-most window: every window / popup that closes on Esc registers a layer, and only the newest open one reacts
// (one Esc used to close the Move menu together with the Files window, and stacked modals all at once).
const layers = [];
export function useEscLayer(onEsc, active = true) {
  const cb = useRef(onEsc); cb.current = onEsc;
  useEffect(() => {
    if (!active) return undefined;
    const me = {}; layers.push(me);
    const k = (e) => { if (e.key === 'Escape' && layers[layers.length - 1] === me) cb.current(e); };
    window.addEventListener('keydown', k);
    return () => { window.removeEventListener('keydown', k); const i = layers.indexOf(me); if (i >= 0) layers.splice(i, 1); };
  }, [active]);
}

// className with sx (or rd-modal): the window lays out its own body and foot. Any other window gets .gx, the shared look for plain content (windows.css).
// into: where it is put instead of <body> (lib/ask.jsx).
export default function Modal({ title, onClose, children, wide, className = '', into }) {
  useEscLayer(() => onClose());
  const own = /\b(sx|rd-modal)\b/.test(className);
  // Portal to <body>: inside the editor the modal sat in a lower stacking layer than the project tab bar and header, so they painted over it.
  return createPortal(<div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
    <div className={`modal ${wide ? 'wide' : ''} ${own ? '' : 'gx'} ${className}`} role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined}><div className="modal-head"><b>{title}</b><button type="button" className="ghost" title="Close" aria-label="Close" onClick={onClose}><Icon name="x" /></button></div>{own ? children : <div className="gx-body">{children}</div>}</div>
  </div>, into || document.body);
}
