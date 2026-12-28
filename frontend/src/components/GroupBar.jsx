import React, { useCallback, useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { api } from '../lib/api.js';
import SharePackageDialog from './SharePackage.jsx';
import DetailsWindow from './DetailsWindow.jsx';
import CheckSigned from './CheckSigned.jsx';
import { useImportPackage } from './ImportPackage.jsx';
import NameDialog from './NameDialog.jsx';
import { useEscLayer } from './Modal.jsx';
import { ask } from '../lib/ask.jsx';
import { useGlide } from '../lib/glide.js';
import './topbar.css';
import { toast } from '../lib/notify.jsx';

export const NONE = '__ungrouped';

// Group picker (header) + group actions menu.  Data lives in the backend's group_config.json.
export function GroupPicker({ data, active, setActive, projectId, onChanged, onImported }) {
  const [open, setOpen] = useState(null); /* 'groups' | 'more' */ const [dlg, setDlg] = useState(null); const ref = useRef();
  useEffect(() => { const h = (e) => !ref.current?.contains(e.target) && setOpen(null); window.addEventListener('mousedown', h); return () => window.removeEventListener('mousedown', h); }, []);
  const groups = data?.groups || []; const cur = groups.find((g) => g.id === active);
  const menu = useRef(); const last = useRef(null); const shut = () => { setOpen(null); last.current?.focus(); };
  useEscLayer(shut, !!open);
  useEffect(() => { if (open) (menu.current?.querySelector('.active') || menu.current?.querySelector('.menu-item'))?.focus({ preventScroll: false }); }, [open]); // the arrow keys work right away
  const keys = (e) => { const l = [...menu.current.querySelectorAll('.menu-item')]; const i = l.indexOf(document.activeElement); const to = { ArrowDown: (i + 1) % l.length, ArrowUp: (i - 1 + l.length) % l.length, Home: 0, End: l.length - 1 }[e.key]; if (to !== undefined) { e.preventDefault(); l[to].focus(); } };
  const toggle = (what) => (e) => { last.current = e.currentTarget; setOpen(open === what ? null : what); };
  const item = (icon, label, fn, cls = '') => <button className={`menu-item ${cls}`} role="menuitem" onClick={() => { setOpen(null); fn(); }}><Icon name={icon} size={15} /><span className="grow">{label}</span></button>;
  const choice = (id, name, n) => <button key={id} className={`menu-item ${active === id ? 'active' : ''}`} role="menuitemradio" aria-checked={active === id} title={name} onClick={() => { shut(); setActive(id); }}><Icon name={active === id ? 'check' : 'folder'} size={15} /><span className="grow">{name}</span><em>{n}</em></button>;
  const loose = data?.ungrouped?.length || 0;
  const save = async (next, msg) => { try { await api.saveGroups(next); await onChanged(); if (msg) toast(msg); } catch (e) { toast('Group error', e.message, 'error'); } };
  const move = async (g) => { try { await api.assignProject(projectId, g); await onChanged(); setActive(g ?? NONE); } catch (e) { toast('Group error', e.message, 'error'); } };
  // a shared file: a group arrives as a new group, a project joins the group that is open
  const imp = useImportPackage({ group: active && active !== NONE ? active : '', onDone: async (r) => { await onChanged(); if (r.group) setActive(r.group.id); onImported?.(r); } }); const { pct } = imp;
  return (<div className="gp" ref={ref}>
    {imp.view}
    <button className="gp-cur" title="Project group: click to open another one" aria-haspopup="menu" aria-expanded={open === 'groups'} onClick={toggle('groups')}><Icon name="folder" size={15} /><span>{cur ? cur.name : 'Ungrouped'}</span><em>{cur ? cur.projects.length : loose}</em><Icon name="chevron" size={12} /></button>
    <button className={`gp-more ${pct != null ? 'busy' : ''}`} title="Manage: create, rename, delete groups · move this project · share / import" aria-label="Manage groups" aria-haspopup="menu" aria-expanded={open === 'more'} onClick={toggle('more')}>{pct != null ? `Importing ${Math.round(pct * 100)}%` : <Icon name="dots" size={16} />}</button>
    {open === 'groups' && <div className="menu-pop gp-pop" role="menu" ref={menu} onKeyDown={keys}>
      {groups.map((g) => choice(g.id, g.name, g.projects.length))}
      {choice(NONE, 'Ungrouped', loose)}
      <div className="menu-sep" />{item('plus', 'New group…', () => setDlg('new'))}
    </div>}
    {open === 'more' && <div className="menu-pop gp-pop" role="menu" ref={menu} onKeyDown={keys}>
      {item('plus', 'New group…', () => setDlg('new'))}
      {cur && item('edit', 'Rename group…', () => setDlg('rename'))}
      {cur && item('upload', 'Share group…', () => setDlg('share'))}
      {cur && item('transcript', 'Group details & terms…', () => setDlg('details'))}
      {item('download', 'Import a project or group…', imp.open)}
      {item('pen', 'Check a signed PDF…', () => setDlg('check'))}
      {cur && item('trash', 'Delete group (keeps projects)', async () => { const n = cur.projects.length; if (!(await ask(`Delete the group “${cur.name}”?`, { text: n ? `Its ${n} project${n === 1 ? ' is' : 's are'} not deleted, ${n === 1 ? 'it moves' : 'they move'} to Ungrouped.` : 'It is empty.', ok: 'Delete group', danger: true }))) return; await save(groups.filter((g) => g.id !== cur.id), 'Group deleted'); setActive(NONE); }, 'danger-text')}
      {projectId && <div className="menu-group">Move current project to</div>}
      {projectId && [...groups.map((g) => [g.id, g.name, g.projects.includes(projectId), g.id]), ['', 'Ungrouped', !groups.some((g) => g.projects.includes(projectId)), null]].map(([k, name, here, to]) => <button key={k} className={`menu-item ${here ? 'here' : ''}`} role="menuitem" onClick={() => { setOpen(null); move(to); }}><Icon name={here ? 'check' : 'moveto'} size={15} /><span className="grow">{name}</span></button>)}
    </div>}
    {dlg === 'share' && cur && <SharePackageDialog kind="group" id={cur.id} name={cur.name} onClose={() => setDlg(null)} />}
    {dlg === 'details' && cur && <DetailsWindow kind="group" id={cur.id} name={cur.name} onClose={() => setDlg(null)} />}
    {dlg === 'check' && <CheckSigned onClose={() => setDlg(null)} />}
    {(dlg === 'new' || dlg === 'rename') && <NameDialog title={dlg === 'new' ? 'New group' : 'Rename group'} label="Group name" action={dlg === 'new' ? 'Create' : 'Rename'} initial={dlg === 'new' ? '' : cur.name} onClose={() => setDlg(null)}
      onSubmit={async (name) => {
        if (dlg === 'new') { // the server picks the id (its own slug rule): select the group it reports back, not a guess
          const old = new Set(groups.map((g) => g.id)); const out = await api.saveGroups([...groups, { name, projects: [] }]); await onChanged();
          const made = (out?.groups || []).find((g) => !old.has(g.id)); if (made) setActive(made.id); }
        else { await api.saveGroups(groups.map((g) => (g.id === cur.id ? { ...g, name } : g))); await onChanged(); }
      }} />}
  </div>);
}

// Horizontal project tabs of the active group.
export function ProjectTabs({ projects, activeId, onSelect, onRename, after, more }) {
  const list = useRef(); const [edit, setEdit] = useState(null); // { id, value }
  const cancelled = useRef(false); // Esc: the blur that follows must not save
  const commit = async () => { const e = edit; setEdit(null); if (cancelled.current) { cancelled.current = false; return; } const p = projects.find((x) => x.id === e?.id); const name = e?.value.trim(); if (p && name && name !== p.name) { try { await onRename(p.id, name); } catch (x) { toast('Rename failed', x.message, 'error'); } } };
  const { box, mark } = useGlide('.ptab.on'); const strip = useCallback((n) => { list.current = n; box(n); }, []);
  // the ends of the strip fade out where more tabs are hidden
  const ends = () => { const l = list.current; if (!l) return; l.toggleAttribute('data-l', l.scrollLeft > 2); l.toggleAttribute('data-r', l.scrollLeft + l.clientWidth < l.scrollWidth - 2); };
  useEffect(() => { ends(); const ro = new ResizeObserver(ends); ro.observe(list.current); return () => ro.disconnect(); }, [projects.length]);
  // bring the active tab into view, clear of the faded ends
  useEffect(() => {
    const l = list.current; const b = l?.querySelector('.ptab.on'); if (!b) return;
    const lr = l.getBoundingClientRect(), br = b.getBoundingClientRect();
    if (br.right > lr.right - 36) l.scrollLeft += br.right - lr.right + 44; else if (br.left < lr.left + 36) l.scrollLeft -= lr.left - br.left + 44;
  }, [activeId, projects.length]);
  return (<nav className="ptabs">
    <div className="ptabs-list" ref={strip} onScroll={ends} onWheel={(e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) list.current.scrollLeft += e.deltaY; }}>
      <i className="ptab-glide" ref={mark} aria-hidden="true" />
      {projects.map((p) => (edit?.id === p.id
        ? <input key={p.id} className="ptab-edit" autoFocus value={edit.value} maxLength={80} onChange={(e) => setEdit({ ...edit, value: e.target.value })} onFocus={(e) => e.target.select()}
            onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { cancelled.current = true; setEdit(null); } }} />
        : <div key={p.id} className={`ptab ${p.id === activeId ? 'on' : ''}`}>
            <button className="ptab-main" title={`${p.name} — double-click to rename`} onClick={() => onSelect(p.id)} onDoubleClick={() => { if (onRename) { cancelled.current = false; setEdit({ id: p.id, value: p.name }); } }}>{p.name}</button>
            {more && more(p)}
          </div>))}
      {!projects.length && <span className="muted small ptabs-empty">No projects in this group yet.</span>}
    </div>
    {after}
  </nav>);
}
