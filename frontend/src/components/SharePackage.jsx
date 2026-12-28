import React, { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import Modal from './Modal.jsx';
import Icon from './Icon.jsx';
import DetailsWindow from './DetailsWindow.jsx';
import { toast } from '../lib/notify.jsx';
import { copyText } from '../lib/links.js';
import { pointerLight } from '../lib/glide.js';
import { full, facts, blanks, isEmpty, needsSign, makePassword, strength } from '../lib/details.js';
import './share-window.css';

export const size = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(2)} GB` : b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.ceil(b / 1e3)} kB`);
const download = (token, filename) => { const a = document.createElement('a'); a.href = `/api/package/download/${token}`; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); };

// What can be left out of the shared file. Nodes, settings, scenes, code and skills always travel.
export const PARTS = [
  ['videos', 'Media', 'The videos and audio in the project’s Files.'],
  ['transcripts', 'Transcripts', 'Transcript and subtitle files.'],
  ['assets', 'Assets', 'Images, logos and other assets of the project.'],
  ['examples', 'Examples', 'Example files used as references.'],
  ['outputs', 'Generated outputs', 'Notes, frames and other files agents produced (rendered videos and previews are never included).'],
  ['history', 'History', 'The project’s undo / version history.'],
  ['globals', 'Global files', 'The Global files the nodes point at.'],
  ['clips', 'SceneClaw clips', 'The clips the nodes use. Without them, nodes made from a clip need the clip on the importing computer.'],
];
const ICONS = { videos: 'film', transcripts: 'transcript', assets: 'image', examples: 'star', outputs: 'spark', history: 'clock', globals: 'globe', clips: 'scissors' };
const every = (list, on) => Object.fromEntries(list.map(([k]) => [k, on]));
const ALL = every(PARTS, true);
// "Everything" / "Workflow only", and one switch per kind of file. list: rows of PARTS; cats: how many files and bytes there are of each kind.
export function PartsPresets({ list = PARTS, parts, setParts }) {
  const on = list.every(([k]) => parts[k]) ? 'all' : list.every(([k]) => !parts[k]) ? 'none' : '';
  return <span className="sh-pre"><button type="button" className={on === 'all' ? 'on' : ''} aria-pressed={on === 'all'} onClick={() => setParts(every(list, true))}>Everything</button><button type="button" className={on === 'none' ? 'on' : ''} aria-pressed={on === 'none'} onClick={() => setParts(every(list, false))}>Workflow only</button></span>;
}
export function PartsGrid({ list = PARTS, cats, parts, setParts, kind = 'project' }) {
  return <div className="sh-parts">{list.map(([k, label, hint]) => { const c = cats?.[k]; const none = !!cats && !c?.files; return (
    <label key={k} className={none ? 'none' : parts[k] ? 'on' : ''} title={none ? `${hint} None in this ${kind}.` : hint}><Icon name={ICONS[k]} size={16} /><span><b>{label}</b><small>{!cats ? '…' : none ? 'None' : `${c.files} file${c.files === 1 ? '' : 's'}, ${size(c.bytes)}`}</small></span><input type="checkbox" checked={!none && !!parts[k]} disabled={none} onChange={(e) => setParts({ ...parts, [k]: e.target.checked })} /></label>); })}</div>;
}
const STRONG = ['', 'Weak: easy to guess', 'Fair: longer is better', 'Good', 'Strong'];

// Share a project or a whole group as one .sceneclaw file. kind: 'project' | 'group'.
export default function SharePackageDialog({ kind, id, name, onClose }) {
  const [info, setInfo] = useState(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [tick, setTick] = useState(0);
  const [parts, setParts] = useState(ALL); const [missing, setMissing] = useState('empty'); const [edit, setEdit] = useState(false); const [done, setDone] = useState(null);
  const [lock, setLock] = useState(false); const [pw, setPw] = useState(''); const [see, setSee] = useState(false); const [first, setFirst] = useState(true); const lockRef = useRef();
  useEffect(() => { if (lock) lockRef.current?.scrollIntoView({ block: 'end' }); }, [lock]);
  const leaving = PARTS.some(([k]) => !parts[k]); const opts = { ...parts, missing };
  useEffect(() => { let live = true; api.packageInfo(kind, id, opts).then((r) => live && (setInfo(r), setErr(''))).catch((e) => live && setErr(e.message)); return () => { live = false; }; }, [kind, id, tick, JSON.stringify(opts)]); // eslint-disable-line react-hooks/exhaustive-deps
  const old = info && !info.v; // a backend that was not restarted yet: neither password nor details
  const sign = !!info && needsSign({ ...full(info.details), parts: info.parts }); // the receiver signs before they get the password
  const go = async () => {
    setBusy(true); setErr('');
    try {
      const r = await api.buildPackage(kind, id, { ...opts, ...(lock ? { password: pw, detailsFirst: first || sign } : {}) }); download(r.token, r.filename);
      if (r.protected) { setDone(r); setBusy(false); return; } // the password must not disappear with the window
      toast('File ready', `${r.filename} · ${size(r.size)}${r.cleared ? ` · ${r.cleared} file reference${r.cleared === 1 ? '' : 's'} cleared` : ''}`); onClose();
    } catch (e) { setErr(e.message); setBusy(false); }
  };
  const copy = async () => toast((await copyText(pw)) ? 'Password copied' : 'Could not copy the password', '');
  const title = <span className="sx-title"><b>Share this {kind}</b><small>{name}</small></span>;
  if (!info) return <Modal title={title} onClose={onClose} className="sx sh"><div className="sx-wait">{err ? <div className="err">{err}</div> : <div className="spinner" />}</div></Modal>;
  if (done) return (<Modal title={title} onClose={onClose} className="sx sh">
    <div className="sx-body sh-done"><div className="sh-seal"><Icon name="lock" size={30} /></div><h2>Your file is ready and locked</h2><p>{done.filename} · {size(done.size)}{done.signature && <><br />Code <b className="ck-code">{done.signature}</b></>}</p>
      <div className="sh-pw"><code>{see ? pw : '•'.repeat(Math.min(pw.length, 24))}</code><button type="button" className="dt-ic" title={see ? 'Hide the password' : 'Show the password'} aria-label={see ? 'Hide the password' : 'Show the password'} onClick={() => setSee(!see)}><Icon name="eye" size={16} /></button><button type="button" className="sx-btn" onClick={copy}><Icon name="copy" size={15} />Copy password</button></div>
      <p className="sx-soft">{done.signature ? 'Send the file now, and keep the password until you have the signed PDF. SceneClaw does not keep it: without it, nobody can open this file, not even you.' : 'Send the password another way than the file, for example by phone. SceneClaw does not keep it: without it, nobody can open this file, not even you.'}</p></div>
    <footer className="sx-foot"><span className="grow" /><button type="button" className="primary" onClick={onClose}>Done</button></footer>
  </Modal>);

  const det = isEmpty(info.details) ? null : full(info.details); const gaps = det && !info.details.received ? blanks(det, info.name) : []; /* the gaps of received terms are their sender's */ const inner = info.parts || []; const s = strength(pw);
  return (<Modal title={title} onClose={onClose} className="sx sh">
    <div className="sx-body" {...pointerLight('.sx-card')}>
      <section className="sx-card">
        <div className="sx-h"><i><Icon name="box" size={17} /></i><div><b>What is inside</b><small>{kind === 'group' ? `${info.projects} project${info.projects === 1 ? '' : 's'}, ` : ''}{info.files} files, {size(info.bytes)}{leaving && info.fullBytes > info.bytes ? ` of ${size(info.fullBytes)}` : ''}</small></div>
          <PartsPresets parts={parts} setParts={setParts} /></div>
        <PartsGrid cats={info.cats || {}} parts={parts} setParts={setParts} kind={kind} />
        {leaving && <label className="sx-switch"><span><b>Leave nodes empty when their file is missing</b><small>{missing === 'empty' ? 'Nobody is asked for files, and your file names do not travel.' : 'Off: the receiver is told which files are missing, by name.'}</small></span><input type="checkbox" checked={missing === 'empty'} onChange={(e) => setMissing(e.target.checked ? 'empty' : 'prompt')} /></label>}
        <p className="dt-fine">Nodes, settings, scenes and code are always included. Rendered videos, previews, run logs and webhook / MCP tokens never are.</p>
      </section>

      {old ? <div className="sx-note"><Icon name="alert" size={16} /><div>Restart SceneClaw once to add details, terms and a password here.</div></div> : <>
        <section className={`sx-card ${det ? '' : 'invite'}`}>
          <div className="sx-h"><i><Icon name="transcript" size={17} /></i><div><b>Details &amp; terms</b><small>{det ? (info.details.received ? `Came with the import${info.details.received.by ? ` from ${info.details.received.by}` : ''}` : 'Shown to the receiver before importing') : 'Copyright, license, an NDA: shown before importing'}</small></div><button type="button" className="sx-btn" onClick={() => setEdit(true)}><Icon name={det ? 'edit' : 'plus'} size={15} />{det ? 'Open' : 'Add'}</button></div>
          {det && facts(det).length > 0 && <div className="sx-facts">{facts(det).map((f) => <span key={f.text} className={f.tone || ''}><Icon name={f.icon} size={13} />{f.text}</span>)}</div>}
          {info.details?.received && det?.permissions.share === 'no' && <div className="sx-warn"><Icon name="alert" size={15} />The sender asked you not to pass this on.</div>}
          {sign && !lock && <div className="sx-warn"><Icon name="lock" size={15} /><span>You ask for a signed copy. Without a password, they can import right after signing, also if they never send you the PDF.</span></div>}
          {gaps.length > 0 && <div className="sx-warn"><Icon name="edit" size={15} /><span>Still to fill in: {gaps.map((g) => g.label).join(', ')}. The receiver would see these gaps.</span></div>}
          {inner.length > 0 && <p className="dt-fine">{inner.length === 1 ? `“${inner[0].name}” has` : `${inner.length} projects have`} details of {inner.length === 1 ? 'its' : 'their'} own. They are included.</p>}
        </section>

        <section className="sx-card" ref={lockRef}>
          <label className="sx-h"><i><Icon name="lock" size={17} /></i><div><b>Protect with a password</b><small>AES-256. It also opens in 7-Zip with the password.</small></div><input type="checkbox" checked={lock} onChange={(e) => { setLock(e.target.checked); setErr(''); }} /></label>
          {lock && <div className="sh-lock">
            <div className="sh-pw"><input type={see ? 'text' : 'password'} autoFocus autoComplete="new-password" maxLength={200} value={pw} placeholder="Password" aria-label="Password for the file" onChange={(e) => setPw(e.target.value)} />
              <button type="button" className="dt-ic" title={see ? 'Hide the password' : 'Show the password'} aria-label={see ? 'Hide the password' : 'Show the password'} aria-pressed={see} onClick={() => setSee(!see)}><Icon name="eye" size={16} /></button>
              <button type="button" className="sx-btn" onClick={() => { setPw(makePassword()); setSee(true); }}>Make one</button></div>
            <div className="sh-str" data-s={s} role="status"><i /><i /><i /><i /><span>{STRONG[s] || 'Nobody can open the file without it, so keep it safe.'}</span></div>
            {sign ? <p className="dt-fine">The details and terms stay readable without the password, so they can be signed first. Give the password when you have the signed PDF.</p> : (det || inner.length > 0) && <label className="sx-switch"><span><b>Show the details before the password</b><small>{first ? 'The receiver sees who sent it and the terms first. Anybody who has the file can read them.' : 'The details are locked too. File names always stay readable.'}</small></span><input type="checkbox" checked={first} onChange={(e) => setFirst(e.target.checked)} /></label>}
          </div>}
        </section></>}
    </div>
    <footer className="sx-foot"><div className="sh-file grow"><Icon name={lock ? 'lock' : 'box'} size={18} /><span><b>.sceneclaw file</b><small>{size(info.bytes)} before compression</small></span></div>{err && <span className="err">{err}</span>}<button type="button" onClick={onClose}>Cancel</button><button type="button" className="primary" disabled={busy || (lock && !pw)} onClick={go}><Icon name="download" size={15} />{busy ? 'Making the file…' : 'Create file'}</button></footer>
    {edit && <DetailsWindow kind={kind} id={id} name={name} onClose={() => setEdit(false)} onSaved={() => setTick((n) => n + 1)} />}
  </Modal>);
}
