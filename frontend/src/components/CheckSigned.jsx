import React, { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import Modal from './Modal.jsx';
import Icon from './Icon.jsx';
import { niceDate } from '../lib/details.js';
import './share-window.css';

// The sender's side of "Require a signed copy": which shared file does a signed PDF belong to, and is it still as SceneClaw made it? (backend lib/signature.js)
const time = (s) => { const d = new Date(s); return Number.isNaN(+d) ? '' : `${niceDate(s)}, ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`; };
const SAY = {
  match: ['ok', 'check', 'It matches', (r) => `${r.signed.name} signed the terms of “${r.signed.title || r.signed.file}” on ${time(r.signed.at)}.`],
  changed: ['bad', 'alert', 'This PDF was changed', () => 'It is not the PDF that SceneClaw made any more, so do not rely on what it says. Saving it again with another program is enough to change it: ask for the original file.'],
  terms: ['bad', 'alert', 'The terms are different', () => 'The file is yours, but the terms in this PDF are not the ones you sent with it.'],
  other: ['warn', 'search', 'Not a file you shared', () => 'The PDF is unchanged, but the file it belongs to was not shared from this SceneClaw.'],
  none: ['warn', 'file', 'No signature record in this PDF', () => 'It was not made by SceneClaw, or somebody printed or scanned it. If a code is printed on its pages, compare it with your files below.'],
};
const sameName = (to, name) => !to || to.toLowerCase().includes(name.toLowerCase()) || name.toLowerCase().includes(to.split(',')[0].trim().toLowerCase());

export default function CheckSigned({ onClose }) {
  const [list, setList] = useState(null); const [res, setRes] = useState(null); const [file, setFile] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [over, setOver] = useState(false); const [old, setOld] = useState(false); const pick = useRef();
  const load = () => api.sharedFiles().then((l) => { if (Array.isArray(l)) setList(l); else setOld(true); }).catch((e) => { setList([]); if (e.status === 404 || /not found|JSON/i.test(e.message)) setOld(true); else setErr(e.message); });
  useEffect(() => { load(); }, []);
  const check = async (f) => { if (!f || busy) return; setBusy(true); setErr(''); setRes(null); setFile(f.name); try { setRes(await api.checkSigned(f)); load(); } catch (e) { setErr(e.message); } finally { setBusy(false); if (pick.current) pick.current.value = ''; } };
  const [tone, icon, head, say] = SAY[res?.state] || []; const s = res?.shared;
  return (<Modal title={<span className="sx-title"><b>Check a signed PDF</b><small>For files you shared with “Require a signed copy”</small></span>} onClose={onClose} className="sx ck">
    <div className="sx-body">
      {old ? <div className="sx-note"><Icon name="alert" size={16} /><div>Restart SceneClaw once to use this: the running backend does not know signatures yet.</div></div> : <>
        <input ref={pick} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => check(e.target.files?.[0])} />
        {res && <section className={`ck-res ${tone}`} role="status"><div className="ck-seal"><Icon name={icon} size={24} /></div><div><h2>{head}</h2><p>{say(res)}</p>
          {res.state === 'match' && <dl className="dv-rows"><div><dt>File</dt><dd>{s.file}</dd></div>{s.to && <div><dt>You sent it to</dt><dd>{s.to}</dd></div>}<div><dt>Shared on</dt><dd>{time(s.at)}</dd></div><div><dt>Code</dt><dd className="ck-code">{res.signed.code}</dd></div></dl>}
          {res.state === 'match' && !sameName(s.to, res.signed.name) && <div className="sx-warn"><Icon name="alert" size={15} /><span>You sent it to {s.to}, but {res.signed.name} signed it.</span></div>}
          {res.state === 'match' && <p className="dt-fine">This shows that the PDF belongs to your file and to your terms. It does not prove who signed.</p>}</div></section>}
        <button type="button" className={`ck-drop ${over ? 'over' : ''} ${res ? 'small' : ''}`} disabled={busy} onClick={() => pick.current?.click()} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); check(e.dataTransfer.files?.[0]); }}>
          <Icon name="transcript" size={res ? 17 : 26} /><span><b>{busy ? `Checking ${file}…` : res ? 'Check another PDF' : 'Drop the signed PDF here'}</b>{!res && !busy && <small>or click to pick it</small>}</span></button>
        {err && <div className="err" role="alert">{err}</div>}
        {list?.length > 0 && <><h4>Files waiting for a signature, and signed ones</h4><div className="ck-list">{list.slice(0, 60).map((x) => { const last = x.signed.at(-1); return <div key={x.code} className={last ? 'on' : ''}><Icon name={last ? 'check' : 'clock'} size={16} /><span><b>{x.title || x.name}</b><small>{last ? `Signed by ${last.name} on ${niceDate(last.at)}` : `${x.to ? `Sent to ${x.to}` : 'Shared'} on ${niceDate(x.at)}, no PDF checked yet`}</small></span><code title="The code printed on the signed PDF">{x.code}</code></div>; })}</div></>}
        {list && !list.length && !err && <p className="dt-fine">You have not shared a file that asks for a signature from this SceneClaw yet. Turn on “Require a signed copy” in Details &amp; terms, on the Agreement page.</p>}</>}
    </div>
    <footer className="sx-foot"><span className="grow" /><button type="button" onClick={onClose}>Close</button></footer>
  </Modal>);
}
