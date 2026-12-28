import React, { useRef, useState } from 'react';
import { api } from '../lib/api.js';
import Modal from './Modal.jsx';
import Icon from './Icon.jsx';
import DetailsView from './DetailsView.jsx';
import SignaturePad from './SignaturePad.jsx';
import { toast } from '../lib/notify.jsx';
import { DEFAULT_STATEMENT, needsAccept, needsSign, niceDate } from '../lib/details.js';
import './share-window.css';

const some = (l) => { const n = [...new Set(l)]; return `${n.slice(0, 4).join(', ')}${n.length > 4 ? ', …' : ''}`; };
const many = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
function tell(r) {
  toast(r.kind === 'group' ? 'Group imported' : 'Project imported', `${r.projects.map((p) => p.name).join(', ')}${r.addedGlobal.length ? ` · ${many(r.addedGlobal.length, 'Global file')} added` : ''}${r.addedClips?.length ? ` · ${many(r.addedClips.length, 'SceneClaw clip')} added` : ''}`);
  if (r.missingFiles?.length) toast('Some files are not included', `${many(r.missingFiles.length, 'node setting')} ${r.missingFiles.length === 1 ? 'points' : 'point'} at files that were left out (${some(r.missingFiles.map((m) => m.name))}). Add them in Files and pick them in the nodes.`, 'error');
  else if (r.left?.length) toast('Imported without', `${r.left.join(', ')}: the nodes that used them are empty slots, pick your own files.`);
}

// Import a .sceneclaw (or older .zip) file, from Home and from the group menu. pct: null, or 0 to 1 while it uploads; open(): the file picker;
// view: put it anywhere in the page. A plain file is imported at once; one with details or a password opens a window first.
export function useImportPackage({ group = '', onDone }) {
  const [pct, setPct] = useState(null); const [ask, setAsk] = useState(null); const pick = useRef();
  const finish = async (r) => { setAsk(null); await onDone(r); tell(r); };
  const start = async (file) => {
    if (!file) return; setPct(0); const to = group; // the group that is open now, also if another one is opened meanwhile
    try {
      let i; try { i = await api.packageUpload(file, setPct); } catch (e) { if (e.status !== 404) throw e; await finish(await api.packageImportNow(file, setPct, to)); return; } // a backend that was not restarted yet
      if (i.locked || i.details) setAsk({ ...i, file: file.name, group: to }); else await finish(await api.packageImport(i.token, { group: to }));
    } catch (e) { toast('Could not import the file', e.message, 'error'); } finally { setPct(null); if (pick.current) pick.current.value = ''; }
  };
  const view = <><input ref={pick} type="file" accept=".sceneclaw,.zip,application/zip" hidden onChange={(e) => start(e.target.files?.[0])} />{ask && <ImportDialog info={ask} onDone={finish} onClose={() => { api.packageCancel(ask.token); setAsk(null); }} />}</>;
  return { pct, open: () => pick.current?.click(), view };
}

const save = (id) => { const a = document.createElement('a'); a.href = api.signedPdf(id); a.download = ''; document.body.appendChild(a); a.click(); a.remove(); };
const PDF_LOST = 'The PDF is not on this computer any more.';

// One window, up to three steps. Terms to sign: read → sign (a PDF is saved) → the password, now or later: the file can be opened again, SceneClaw remembers
// that it was signed. Everything else fits on one page.
function ImportDialog({ info: given, onDone, onClose }) {
  const [info, setInfo] = useState(given); const [pw, setPw] = useState(''); const [see, setSee] = useState(false); const [yes, setYes] = useState(false); const [who, setWho] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [no, setNo] = useState(0);
  const [signing, setSigning] = useState(false); const [ink, setInk] = useState(null); const [signed, setSigned] = useState(given.signed || null); const [fresh, setFresh] = useState(false);
  const d = info.details; const sign = needsSign(d) && info.needsSign; const must = needsAccept(d) && !(sign && signed); const all = d ? [d, ...(d.parts || []).map((p) => p.details)] : []; const asks = all.filter((x) => x.accept.required); const named = !sign && asks.some((x) => x.accept.askName);
  const step = !sign ? 'one' : signed ? 'open' : signing ? 'sign' : 'read'; const statements = [...new Set(asks.map((x) => x.accept.statement || DEFAULT_STATEMENT))]; const locked = info.locked && step !== 'read' && step !== 'sign';
  const ready = step === 'read' ? yes : step === 'sign' ? !!who.trim() && !!ink : (!must || (yes && (!named || who.trim()))) && (!info.locked || pw);
  const go = async (e) => {
    e.preventDefault(); if (!ready || busy) return; setErr(''); if (step === 'read') { setSigning(true); return; } setBusy(true);
    try {
      if (step === 'sign') { const r = await api.packageSign(info.token, { name: who.trim(), image: ink, tz: Intl.DateTimeFormat().resolvedOptions().timeZone, accepted: yes, password: pw || undefined }); setSigned(r); setFresh(true); setBusy(false); save(r.id); return; }
      let now = info; if (info.locked) { now = { ...info, ...(await api.packageUnlock(info.token, pw)) }; setInfo(now); if (now.details && !d) { setBusy(false); return; } } // the details were locked too: they are read first
      await onDone(await api.packageImport(info.token, { password: pw || undefined, accepted: must ? yes : undefined, acceptedBy: named ? who.trim() : undefined, group: info.group }));
    } catch (x) { setErr(x.message); setBusy(false); if (x.code === 'PASSWORD_WRONG') setNo((n) => n + 1); }
  };
  const what = info.kind ? `${info.kind === 'group' ? `Group “${info.name}”, ${many(info.projects.length, 'project')}` : `Project “${info.name}”`}` : info.file;
  const terms = d && <><DetailsView d={d} open={must && all.length === 1 && d.terms.length === 1} />
    {d.parts?.length > 0 && <div className="im-parts"><h4>Projects with their own details</h4>{d.parts.map((p) => <details key={p.project}><summary><Icon name="film" size={15} /><b>{p.name}</b>{p.details.accept.required && <span>{p.details.accept.sign ? 'Must be signed' : 'Must be accepted'}</span>}<Icon name="chevron" size={13} className="dv-chev" /></summary><DetailsView d={p.details} /></details>)}</div>}</>;
  const head = { read: 'Read before you sign', sign: 'Sign the terms', open: fresh ? 'Signed' : info.locked ? 'Enter the password' : 'Import' }[step] || (must ? 'Read before you import' : info.locked ? 'This file is locked' : 'Import');
  const act = { read: 'Continue to sign', sign: busy ? 'Making the PDF…' : 'Sign and save the PDF' }[step] || (busy ? 'Importing…' : info.locked ? 'Unlock and import' : must ? 'Agree and import' : 'Import');
  const by = signed?.by || d?.author?.organization || d?.author?.name || 'the sender'; const mail = signed?.email || d?.author?.email;
  return (<Modal title={<span className="sx-title"><b>{head}</b><small>{what}</small></span>} onClose={() => !busy && onClose()} className={`sx im ${d ? '' : 'small'}`}>
    <form onSubmit={go}>
      {sign && <ol className="im-steps" aria-label="Steps">{[['read', 'Read'], ['sign', 'Sign'], ['open', info.locked ? 'Password' : 'Import']].map(([k, t], i) => { const at = ['read', 'sign', 'open'].indexOf(step); return <li key={k} className={i < at ? 'done' : i === at ? 'on' : ''} aria-current={i === at ? 'step' : undefined}>{i < at && <Icon name="check" size={13} />}{t}</li>; })}</ol>}
      <div className="sx-body" key={step}>
        {(step === 'one' || step === 'read') && terms}
        {step === 'sign' && <>
          <div className="sx-note"><Icon name="check" size={16} /><div>{statements.map((s) => <b key={s} style={{ display: 'block' }}>{s}</b>)}</div></div>
          <label className="sx-f"><span>Your full name</span><input autoFocus value={who} maxLength={160} autoComplete="name" onChange={(e) => setWho(e.target.value)} /></label>
          <div className="sx-f"><span>Your signature</span><SignaturePad name={who} onChange={setInk} /></div>
          <p className="dt-fine">The PDF holds the terms you read, your name, your signature, the date and the code of this file. It is saved on this computer. SceneClaw does not send it to anybody.</p></>}
        {step === 'open' && <>
          <div className="im-signed"><div className="sh-seal"><Icon name="pen" size={30} /></div><h2>{fresh ? 'The terms are signed' : 'You already signed these terms'}</h2><p>{signed.name}, {niceDate(signed.at)}<br />Code <b className="ck-code">{signed.code}</b></p>
            <button type="button" className="sx-btn" disabled={signed.pdf === false} title={signed.pdf === false ? PDF_LOST : undefined} onClick={() => save(signed.id)}><Icon name="download" size={15} />{fresh ? 'Save the PDF again' : 'Save the signed PDF'}</button></div>
          {info.locked && <ol className="im-next"><li><span>Send the PDF to {by}{mail && <> (<b>{mail}</b>)</>}.</span></li><li><span>They give you the password. You can close this window until then: import the same file again, and you will not have to sign twice.</span></li></ol>}
          <details className="dv-text"><summary><Icon name="transcript" size={15} /><b>Read the terms again</b><Icon name="chevron" size={13} className="dv-chev" /></summary><div style={{ padding: '4px 16px 18px' }}>{terms}</div></details></>}
        {info.locked && !d && <div className="im-lock"><div className="sh-seal"><Icon name="lock" size={30} /></div><p>The sender protected this file. Ask them for the password if you do not have it.</p></div>}
      </div>
      <div className="im-sign">
        {must && step !== 'sign' && <label className="im-agree"><input type="checkbox" checked={yes} onChange={(e) => setYes(e.target.checked)} /><span>{statements.map((s) => <b key={s}>{s}</b>)}</span></label>}
        {named && <input className="im-who" value={who} maxLength={160} autoComplete="name" placeholder="Your full name" aria-label="Your full name" onChange={(e) => setWho(e.target.value)} />}
        {locked && <div className="sh-pw" key={no} data-no={no || undefined}><input type={see ? 'text' : 'password'} autoFocus={!must || no > 0} onFocus={(e) => no && e.target.select() /* after a wrong one: type over it */} autoComplete="off" maxLength={200} value={pw} placeholder="Password" aria-label="Password of the file" onChange={(e) => { setPw(e.target.value); setErr(''); }} /><button type="button" className="dt-ic" title={see ? 'Hide the password' : 'Show the password'} aria-label={see ? 'Hide the password' : 'Show the password'} aria-pressed={see} onClick={() => setSee(!see)}><Icon name="eye" size={16} /></button></div>}
        {err && <div className="err" role="alert">{err}</div>}
      </div>
      <footer className="sx-foot"><span className="grow" />{step === 'sign' ? <button type="button" disabled={busy} onClick={() => { setSigning(false); setInk(null); setErr(''); }}>Back</button> : <button type="button" disabled={busy} onClick={onClose}>{must ? 'Decline' : step === 'open' && info.locked ? 'Close for now' : 'Cancel'}</button>}<button className="primary" disabled={!ready || busy}>{act}</button></footer>
    </form>
  </Modal>);
}
