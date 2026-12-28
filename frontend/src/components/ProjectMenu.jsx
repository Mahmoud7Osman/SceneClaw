import React, { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { createPortal } from 'react-dom';
import Modal, { useEscLayer } from './Modal.jsx';
import Icon from './Icon.jsx';
import { toast } from '../lib/notify.jsx';
import { projectLink, videoLink, copyLink } from '../lib/links.js';
import SharePackageDialog, { PARTS, PartsGrid, PartsPresets, size } from './SharePackage.jsx';
import NameDialog from './NameDialog.jsx';
import { pointerLight } from '../lib/glide.js';
import DetailsWindow from './DetailsWindow.jsx';
import CheckSigned from './CheckSigned.jsx';

// Copy links (project, latest video) / move to a group / rename / duplicate / share / clean up / delete a project. It is the "⋯" at the end of a project tab and acts on THAT
// tab's project, open or not. The pop-up is a portal (the tab strip scrolls and would clip it).
export default function ProjectMenu({ project, onChanged, onDeleted, onOpen }) {
  const [pos, setPos] = useState(null); const [dlg, setDlg] = useState(null); const btn = useRef(); const pop = useRef(); const open = !!pos;
  useEscLayer(() => setPos(null), open);
  useEffect(() => {
    if (!open) return undefined;
    const down = (e) => { if (!pop.current?.contains(e.target) && !btn.current?.contains(e.target)) setPos(null); };
    const close = () => setPos(null);
    window.addEventListener('mousedown', down); window.addEventListener('resize', close); window.addEventListener('scroll', close, true);
    return () => { window.removeEventListener('mousedown', down); window.removeEventListener('resize', close); window.removeEventListener('scroll', close, true); };
  }, [open]);
  if (!project) return null;
  const toggle = (e) => { e.stopPropagation(); if (open) return setPos(null); const r = btn.current.getBoundingClientRect(); setPos({ top: r.bottom + 6, left: Math.max(8, Math.min(r.left, window.innerWidth - 248)) }); };
  const item = (icon, label, fn, cls = '') => <button className={`menu-item ${cls}`} role="menuitem" onClick={() => { setPos(null); fn(); }}><Icon name={icon} size={15} /><span className="grow">{label}</span></button>;
  return (<>
    <button ref={btn} className="ptab-more" title={`More options for “${project.name}”`} aria-label={`More options for ${project.name}`} aria-haspopup="menu" aria-expanded={open} onClick={toggle}><Icon name="dots" /></button>
    {open && createPortal(<div ref={pop} className="menu-pop ptab-pop" role="menu" style={{ position: 'fixed', top: pos.top, left: pos.left, right: 'auto' }}>
      {item('link', 'Copy project link', () => copyLink(projectLink(project.id), 'Project link copied', 'Opening it shows this project in the studio.'))}
      {item('film', 'Copy link to latest video', () => copyLink(videoLink(project.id, 'latest'), 'Video link copied', 'One click downloads the newest render of this project, also after you render again.'))}
      {item('moveto', 'Move to group…', () => setDlg('move'))}
      {item('edit', 'Rename…', () => setDlg('rename'))}
      {item('copy', 'Duplicate…', () => setDlg('duplicate'))}
      {item('upload', 'Share…', () => setDlg('share'))}
      {item('transcript', 'Details & terms…', () => setDlg('details'))}
      {item('pen', 'Check a signed PDF…', () => setDlg('check'))}
      {item('archive', 'Clean up disk space…', () => setDlg('cleanup'))}
      {item('trash', 'Delete project…', () => setDlg('delete'), 'danger-text')}
    </div>, document.body)}
    {dlg === 'move' && <MoveDialog project={project} onClose={() => setDlg(null)} onMoved={() => onChanged(project.id)} />}
    {dlg === 'rename' && <NameDialog title="Rename project" initial={project.name} label="Project name" action="Rename" onClose={() => setDlg(null)}
      onSubmit={async (name) => { await api.saveProject(project.id, { name }); onChanged(project.id); toast('Project renamed', name); }} />}
    {dlg === 'duplicate' && <DuplicateDialog project={project} onClose={() => setDlg(null)}
      onSubmit={async (name, parts) => { const p = await api.duplicateProject(project.id, name, parts); onChanged(project.id); onOpen(p.id); toast('Project duplicated', name); }} />}
    {dlg === 'share' && <SharePackageDialog kind="project" id={project.id} name={project.name} onClose={() => setDlg(null)} />}
    {dlg === 'details' && <DetailsWindow kind="project" id={project.id} name={project.name} onClose={() => setDlg(null)} />}
    {dlg === 'check' && <CheckSigned onClose={() => setDlg(null)} />}
    {dlg === 'cleanup' && <Cleanup project={project} onClose={() => setDlg(null)} />}
    {dlg === 'delete' && <DeleteDialog project={project} onClose={() => setDlg(null)} onDeleted={() => onDeleted(project.id)} />}
  </>);
}

const Title = ({ t, sub }) => <span className="sx-title"><b>{t}</b><small>{sub}</small></span>;

// What a copy contains. Everything = the whole project (run logs and rendered videos are never copied); Workflow only = nodes, settings, scenes, code
// and skills. The Global files and clips are shared on this computer, so they are never copied and the nodes keep pointing at them.
const DUP_PARTS = PARTS.filter(([k]) => ['videos', 'transcripts', 'assets', 'examples', 'outputs', 'history'].includes(k));
function DuplicateDialog({ project, onSubmit, onClose }) {
  const [name, setName] = useState(`${project.name} (copy)`); const [parts, setParts] = useState(() => Object.fromEntries(DUP_PARTS.map(([k]) => [k, true]))); const [info, setInfo] = useState(null); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { let live = true; api.packageInfo('project', project.id, {}).then((r) => live && setInfo(r)).catch(() => live && setInfo({ cats: {} })); return () => { live = false; }; }, [project.id]);
  const has = DUP_PARTS.map(([k]) => [parts[k], info?.cats?.[k]]).filter(([, c]) => c?.files); const take = has.filter(([on]) => on).map(([, c]) => c); const files = take.reduce((a, c) => a + c.files, 0);
  const go = async (e) => { e.preventDefault(); if (busy || !name.trim()) return; setBusy(true); setErr(''); try { await onSubmit(name.trim(), parts); onClose(); } catch (x) { setErr(x.message); setBusy(false); } };
  return (<Modal title={<Title t="Duplicate project" sub={project.name} />} onClose={onClose} className="sx sm dup"><form onSubmit={go}>
    <div className="sx-body" {...pointerLight('.sx-card')}>
      <label className="sx-f"><span>Name of the copy</span><input autoFocus value={name} maxLength={80} onFocus={(e) => e.target.select()} onChange={(e) => setName(e.target.value)} /></label>
      <section className="sx-card">
        <div className="sx-h"><i><Icon name="copy" size={17} /></i><div><b>What to copy</b><small>Nodes, scenes and code always are</small></div><PartsPresets list={DUP_PARTS} parts={parts} setParts={setParts} /></div>
        <PartsGrid list={DUP_PARTS} cats={info?.cats} parts={parts} setParts={setParts} />
        <p className="dt-fine">Run logs and rendered videos are not copied.{take.length < has.length ? ' Nodes that point at a file you leave out become empty slots.' : ''}</p>
      </section>
      {err && <div className="err" role="alert">{err}</div>}
    </div>
    <footer className="sx-foot"><div className="sh-file grow"><Icon name="copy" size={18} /><span><b>{!info ? 'Counting…' : files ? `${files} file${files === 1 ? '' : 's'} to copy` : 'Workflow only'}</b><small>{!info ? '' : files ? size(take.reduce((a, c) => a + c.bytes, 0)) : 'No media or other files'}</small></span></div><button type="button" onClick={onClose}>Cancel</button><button className="primary" disabled={!name.trim() || busy}>{busy ? 'Duplicating…' : 'Duplicate'}</button></footer>
  </form></Modal>);
}

// Pick the group to move a project to, or name a new one. The groups are read when it opens, so it works from any place the menu is.
function MoveDialog({ project, onMoved, onClose }) {
  const [groups, setGroups] = useState(null); const [name, setName] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { let live = true; api.groups().then((r) => live && setGroups(r.groups)).catch((e) => live && setErr(e.message)); return () => { live = false; }; }, []);
  const here = groups?.find((g) => g.projects.includes(project.id))?.id || null;
  const run = async (fn) => { setBusy(true); setErr(''); try { const to = await fn(); onMoved(); toast('Moved', `${project.name} → ${to}`); onClose(); } catch (x) { setErr(x.message); setBusy(false); } };
  const move = (id, label) => run(async () => { await api.assignProject(project.id, id); return label; });
  const create = (e) => { e.preventDefault(); if (name.trim() && !busy && groups) run(async () => (await api.moveToNewGroup(project.id, name.trim())).name); };
  const pick = (id, label, n) => <button type="button" key={id || ''} className={`sx-row ${here === id ? 'on' : ''}`} aria-pressed={here === id} disabled={busy || here === id} onClick={() => move(id, label)}><Icon name={here === id ? 'check' : 'folder'} size={16} /><span>{label}</span><small>{here === id ? 'It is here now' : n != null ? `${n} project${n === 1 ? '' : 's'}` : ''}</small></button>;
  return (<Modal title={<Title t="Move to a group" sub={project.name} />} onClose={onClose} className="sx sm"><form onSubmit={create}>
    <div className="sx-body">{!groups ? (!err && <div className="sx-wait"><div className="spinner" /></div>) : <div className="sx-list">{groups.map((g) => pick(g.id, g.name, g.projects.length))}{pick(null, 'Ungrouped')}</div>}{err && <div className="err" role="alert">{err}</div>}</div>
    <footer className="sx-foot"><input className="grow" placeholder="Or name a new group" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} aria-label="Name of a new group" /><button className={name.trim() ? 'primary' : ''} disabled={!name.trim() || busy || !groups}>Create and move</button></footer>
  </form></Modal>);
}

function Cleanup({ project, onClose }) {
  const [u, setU] = useState(null); const [sel, setSel] = useState(['renders', 'previews']); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const load = () => api.usage(project.id).then(setU).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const free = u ? sel.reduce((a, k) => a + (u.cleanable[k]?.bytes || 0), 0) : 0;
  const go = async () => { setErr(''); setBusy(true); try { const r = await api.cleanup(project.id, sel); toast('Cleaned up', `Freed ${size(r.freed)}`); await load(); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  return (<Modal title={<Title t="Clean up disk space" sub={project.name} />} onClose={onClose} className="sx sm">
    <div className="sx-body">{!u ? <div className="sx-wait">{!err && <div className="spinner" />}</div> : <>
      <p className="sx-p">This project uses <b>{size(u.total)}</b>. Your own files ({size(Object.values(u.sources).reduce((a, b) => a + b, 0))}) are never removed here.</p>
      <div className="sx-list">{Object.entries(u.cleanable).map(([k, c]) => <label key={k} className="sx-row"><span title={c.label}>{c.label}</span><small>{size(c.bytes)}</small><input type="checkbox" checked={sel.includes(k)} onChange={(e) => setSel(e.target.checked ? [...sel, k] : sel.filter((x) => x !== k))} /></label>)}</div>
      {sel.includes('outputs') && <div className="sx-warn"><Icon name="alert" size={15} /><span>Without the agent outputs, later agents no longer see the earlier design plans.</span></div>}</>}
      {err && <div className="err" role="alert">{err}</div>}</div>
    <footer className="sx-foot"><span className="grow" /><button type="button" onClick={onClose}>Close</button><button type="button" className="stop" disabled={!u || busy || !sel.length || !free} onClick={go}>{busy ? 'Deleting…' : free ? `Delete and free ${size(free)}` : 'Nothing to delete'}</button></footer>
  </Modal>);
}

function DeleteDialog({ project, onClose, onDeleted }) {
  const [txt, setTxt] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const sure = txt === project.name;
  const go = async (e) => { e.preventDefault(); if (!sure || busy) return; setBusy(true); setErr(''); try { await api.deleteProject(project.id); toast('Project deleted', project.name); onClose(); onDeleted(); } catch (x) { setErr(x.message); setBusy(false); } };
  return (<Modal title={<Title t="Delete this project?" sub={project.name} />} onClose={onClose} className="sx sm"><form onSubmit={go}>
    <div className="sx-body"><div className="sx-note bad"><Icon name="trash" size={16} /><div><b>Everything in it is deleted for good:</b> videos, transcripts, scenes and renders. Global files stay.</div></div>
      <label className="sx-f"><span>Type the project’s name to confirm</span><input autoFocus autoComplete="off" value={txt} placeholder={project.name} onChange={(e) => setTxt(e.target.value)} /></label>
      {err && <div className="err" role="alert">{err}</div>}</div>
    <footer className="sx-foot"><span className="grow" /><button type="button" onClick={onClose}>Cancel</button><button className="stop" disabled={!sure || busy}>{busy ? 'Deleting…' : 'Delete forever'}</button></footer>
  </form></Modal>);
}
