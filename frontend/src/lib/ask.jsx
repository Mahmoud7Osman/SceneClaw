import React, { useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import Modal from '../components/Modal.jsx';

// The browser's confirm() and prompt(), as a window of SceneClaw. Both wait for the answer, from any code:
//   if (await ask('Delete “intro.mp4”?', { text: 'This cannot be undone.', ok: 'Delete', danger: true })) …
//   const name = await askText('Rename', { value: 'Old name' });   // null: cancelled
// It has its own React root and keeps clicks to itself, so the menu or drawer that asked does not close because of a "click outside".
function open(make) {
  return new Promise((resolve) => {
    const from = document.activeElement; const host = document.createElement('div'); document.body.append(host); const root = createRoot(host); let over = false;
    const done = (v) => { if (over) return; over = true; resolve(v); setTimeout(() => { root.unmount(); host.remove(); if (from?.isConnected) from.focus?.({ preventScroll: true }); }); };
    root.render(make(done, host)); for (const k of ['mousedown', 'pointerdown', 'click', 'wheel']) host.addEventListener(k, (e) => e.stopPropagation());
  });
}
const Head = ({ t, sub }) => <span className="sx-title"><b className="ask-t">{t}</b>{sub && <small>{sub}</small>}</span>;

function Ask({ title, text, ok, cancel, danger, done, host }) {
  return (<Modal title={<Head t={title} />} onClose={() => done(false)} className="sx ask" into={host}>
    {text && <div className="sx-body"><p className="sx-p">{text}</p></div>}
    <footer className="sx-foot"><span className="grow" /><button type="button" onClick={() => done(false)}>{cancel}</button><button type="button" autoFocus className={danger ? 'stop' : 'primary'} onClick={() => done(true)}>{ok}</button></footer>
  </Modal>);
}
function AskText({ title, label, value, ok, max, empty, done, host }) {
  const [v, setV] = useState(value); const first = useRef(true); const good = empty || !!v.trim();
  return (<Modal title={<Head t={title} />} onClose={() => done(null)} className="sx ask sm" into={host}><form onSubmit={(e) => { e.preventDefault(); if (good) done(v.trim()); }}>
    <div className="sx-body"><input autoFocus value={v} maxLength={max} aria-label={label || title} placeholder={label} onFocus={(e) => { if (first.current) { first.current = false; e.target.select(); } }} onChange={(e) => setV(e.target.value)} /></div>
    <footer className="sx-foot"><span className="grow" /><button type="button" onClick={() => done(null)}>Cancel</button><button className="primary" disabled={!good}>{ok}</button></footer>
  </form></Modal>);
}
export const ask = (title, { text = '', ok = 'OK', cancel = 'Cancel', danger = false } = {}) => open((done, host) => <Ask {...{ title, text, ok, cancel, danger, done, host }} />);
export const askText = (title, { label = 'Name', value = '', ok = 'Save', max = 120, empty = false } = {}) => open((done, host) => <AskText {...{ title, label, value, ok, max, empty, done, host }} />);
