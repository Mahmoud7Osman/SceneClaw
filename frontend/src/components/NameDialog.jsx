import React, { useRef, useState } from 'react';
import Modal from './Modal.jsx';

// One name to type (rename or create a project / group). groups: chips to pick the group a new project goes to; onSubmit(name, group) may throw, its message is shown.
export default function NameDialog({ title, sub, initial = '', label = 'Name', action = 'Save', working, groups, group: given = '', onSubmit, onClose }) {
  const [name, setName] = useState(initial); const [group, setGroup] = useState(given || ''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const first = useRef(true);
  const go = async (e) => { e.preventDefault(); if (busy || !name.trim()) return; setBusy(true); setErr(''); try { await onSubmit(name.trim(), group || null); onClose(); } catch (x) { setErr(x.message); setBusy(false); } };
  const chip = (id, t) => <button type="button" role="radio" key={id} aria-checked={group === id} className={group === id ? 'on' : ''} onClick={() => setGroup(id)}>{t}</button>;
  return (<Modal title={<span className="sx-title"><b>{title}</b>{sub && <small>{sub}</small>}</span>} onClose={onClose} className="sx sm"><form onSubmit={go}>
    <div className="sx-body">
      <input autoFocus placeholder={label} aria-label={label} value={name} maxLength={80} onFocus={(e) => { if (first.current) { first.current = false; e.target.select(); } }} onChange={(e) => setName(e.target.value)} />
      {groups?.length > 0 && <div className="sx-f"><span>Group</span><div className="sx-chips" role="radiogroup" aria-label="Group">{chip('', 'Ungrouped')}{groups.map((g) => chip(g.id, g.name))}</div></div>}
      {err && <div className="err" role="alert">{err}</div>}
    </div>
    <footer className="sx-foot"><span className="grow" /><button type="button" onClick={onClose}>Cancel</button><button className="primary" disabled={!name.trim() || busy}>{busy && working ? working : action}</button></footer>
  </form></Modal>);
}
