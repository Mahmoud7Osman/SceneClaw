import React, { useEffect, useMemo, useRef, useState } from 'react';
import Modal from './Modal.jsx';
import Icon from './Icon.jsx';
import DetailsView from './DetailsView.jsx';
import CheckSigned from './CheckSigned.jsx';
import { api } from '../lib/api.js';
import { toast } from '../lib/notify.jsx';
import { useGlide, pointerLight } from '../lib/glide.js';
import { full, fill, isEmpty, blanks, clashes, pickLicense, niceDate, LEVELS, PERMS, WORDS, LICENSES, DEFAULT_STATEMENT, FIELD_LABELS } from '../lib/details.js';
import { TEMPLATES, TEXTS, text } from '../lib/detailsTemplates.js';
import './share-window.css';

const PAGES = [
  { id: 'start', icon: 'spark', label: 'Templates', title: 'Start from a template', hint: 'It fills in the license, the permissions and the texts. Everything stays editable.' },
  { id: 'about', icon: 'pen', label: 'About', title: 'About', hint: 'Who made it, and who is it for?' },
  { id: 'license', icon: 'file', label: 'License', title: 'Copyright and license', hint: 'Who owns it, and under which license is it shared?' },
  { id: 'allowed', icon: 'sliders', label: 'Permissions', title: 'Permissions', hint: 'What may the receiver do with it? What you leave open is not shown.' },
  { id: 'texts', icon: 'transcript', label: 'Terms', title: 'Terms and agreements', hint: 'An NDA, compliance rules, or anything else the receiver should read.' },
  { id: 'agree', icon: 'check', label: 'Agreement', title: 'Agreement', hint: 'Does the receiver have to agree before importing?' },
];
const has = { about: (d) => !!(d.summary || d.author.name || d.author.organization || d.recipient.name || d.recipient.organization || d.fields.length), license: (d) => !!(d.license.id || d.copyright.holder || d.copyright.notice), allowed: (d) => !!d.level || Object.values(d.permissions).some(Boolean), texts: (d) => d.terms.length > 0, agree: (d) => d.accept.required || !!d.validUntil };

const Field = ({ label, hint, wide, children }) => <label className={`dt-field ${wide ? 'wide' : ''}`}><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
function Seg({ value, options, onChange, label }) { const { box, mark } = useGlide('.on'); return <div className="dt-seg" role="group" aria-label={label} ref={box}><i className="dt-pill" ref={mark} aria-hidden="true" />{options.map(([v, t]) => <button type="button" key={v} className={value === v ? `on ${v}` : ''} aria-pressed={value === v} onClick={() => onChange(value === v ? '' : v)}>{t}</button>)}</div>; }

// "Details & terms": what the receiver of a shared project / group is shown (details.json in the shared file). kind: 'project' | 'group'.
export default function DetailsWindow({ kind, id, name, onClose, onSaved }) {
  const [d, setD] = useState(null); const [saved, setSaved] = useState(''); const [page, setPage] = useState('about'); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [ask, setAsk] = useState(false); const [peek, setPeek] = useState(false); const [canSign, setCanSign] = useState(true); const [check, setCheck] = useState(false);
  const [received, setReceived] = useState(null); const [locked, setLocked] = useState(false); const [undo, setUndo] = useState(null); const [mine, setMine] = useState([]); const [openText, setOpenText] = useState(null); const main = useRef();
  useEffect(() => { let live = true;
    api.details(kind, id).then((r) => { if (!live) return; const x = full(r.details); setCanSign(!!r.sign); setD(x); setSaved(JSON.stringify(x)); setReceived(r.details?.received || null); setLocked(!!r.details?.received && JSON.stringify(full(r.details)) === JSON.stringify(full(r.details.received.original))); setPage(isEmpty(r.details) ? 'start' : 'about'); })
      .catch((e) => live && setErr(/not found/i.test(e.message) ? 'Restart SceneClaw once to use this: the running backend does not know details yet.' : e.message));
    api.detailsTemplates().then((l) => live && setMine(l)).catch(() => {});
    return () => { live = false; }; }, [kind, id]);
  const dirty = !!d && JSON.stringify(d) !== saved; const nav = useGlide('.dt-nav.on');
  const shown = useMemo(() => d && fill(d, name), [d, name]); const gaps = useMemo(() => (d ? blanks(d, name) : []), [d, name]); const odd = useMemo(() => (d ? clashes(d) : []), [d]);
  const close = () => { if (dirty && !locked) { setAsk(true); setPeek(false); } else onClose(); };
  const go = (p) => { setPage(p); setPeek(false); main.current?.scrollTo(0, 0); };
  const set = (k, v) => setD((o) => ({ ...o, [k]: v })); const sub = (k, f) => (e) => setD((o) => ({ ...o, [k]: { ...o[k], [f]: e.target.value } })); const val = (k) => (e) => set(k, e.target.value);
  const save = async () => { setBusy(true); setErr(''); try { await api.saveDetails(kind, id, d, !!received); toast('Details saved', `They travel with “${name}” when you share it.`); onSaved?.(); onClose(); } catch (e) { setErr(e.message); setBusy(false); setAsk(false); } };
  const apply = (t) => { setUndo({ d, name: t.name }); setOpenText(null); // a built-in template, or one of the user's own (whole details)
    if (t.details) { const x = full(t.details); setD((o) => ({ ...x, title: o.title, summary: o.summary || x.summary, release: o.release, recipient: o.recipient, author: Object.values(o.author).some(Boolean) ? o.author : x.author, copyright: o.copyright.holder ? o.copyright : x.copyright, validUntil: o.validUntil, fields: o.fields.length ? o.fields : x.fields })); }
    else setD((o) => { const lic = LICENSES.find((l) => l.id === t.license); return { ...o, license: { id: lic.id, name: lic.name, url: lic.url, text: '' }, level: t.level, permissions: { ...t.permissions }, terms: t.texts.map(text), accept: { required: false, askName: false, statement: '', sign: false, ...t.accept }, copyright: { ...o.copyright, year: o.copyright.year || String(new Date().getFullYear()) } }; }); };

  const title = <span className="sx-title"><b>Details &amp; terms</b><small>{name}</small></span>;
  if (!d) return <Modal title={title} onClose={onClose} className="sx dt"><div className="sx-wait">{err ? <div className="err">{err}</div> : <div className="spinner" />}</div></Modal>;
  if (locked) return (<Modal title={title} onClose={onClose} className="sx dt-read">
    <div className="sx-body"><div className="sx-note"><Icon name="lock" size={16} /><div><b>These terms came with the file{received.by ? ` from ${received.by}` : ''}.</b> Imported on {niceDate(received.at)}{received.accepted ? `, ${received.accepted.signature ? 'signed' : 'accepted'}${received.accepted.name ? ` by ${received.accepted.name}` : ''}` : ''}. They stay with this {kind} when you share it.{received.accepted?.signature && <> <a className="sx-link" href={api.signedPdf(received.accepted.signature)} download>Save the signed PDF</a></>}</div></div><DetailsView d={shown} /></div>
    <footer className="sx-foot"><span className="grow" /><button type="button" onClick={() => setLocked(false)}>Write my own…</button><button type="button" className="primary" onClick={onClose}>Done</button></footer>
  </Modal>);

  const p = PAGES.find((x) => x.id === page); const terms = d.terms; const setTerm = (i, v) => set('terms', terms.map((t, k) => (k === i ? { ...t, ...v } : t))); const moveTerm = (i, by) => { const l = [...terms]; const [t] = l.splice(i, 1); l.splice(i + by, 0, t); set('terms', l); };
  const add = (k) => { const t = text(k); set('terms', [...terms, t]); setOpenText(t.id); };
  return (<Modal title={title} onClose={close} className="sx dt">
    <div className="dt-cols" data-peek={peek ? '' : undefined}>
      <nav className="dt-side" ref={nav.box} aria-label="Pages"><i className="dt-pill" ref={nav.mark} aria-hidden="true" />
        {PAGES.map((x) => <button type="button" key={x.id} className={`dt-nav ${page === x.id ? 'on' : ''}`} aria-current={page === x.id ? 'page' : undefined} onClick={() => go(x.id)}><Icon name={x.icon} size={16} /><span>{x.label}</span>{x.id === 'texts' && terms.length > 0 ? <em>{terms.length}</em> : has[x.id]?.(d) ? <Icon name="check" size={13} className="dt-ok" /> : null}</button>)}
      </nav>
      <div className="dt-main" ref={main} {...pointerLight('.dt-tile')}>
        <div className="dt-page" key={page}>
          <div className="dt-head"><h2>{p.title}</h2><p>{p.hint}</p></div>
          {received && <div className="sx-note"><Icon name="alert" size={16} /><div>This {kind} came with terms from {received.by || 'its sender'}. Writing your own does not change what you agreed to. <button type="button" className="sx-link" onClick={() => { setD(full(received.original)); }}>Put the original back</button></div></div>}

          {page === 'start' && <>
            {undo && <div className="sx-note ok" role="status"><Icon name="check" size={16} /><div className="grow">“{undo.name}” is filled in. <button type="button" className="sx-link" onClick={() => go('about')}>Now add your name</button></div><button type="button" className="sx-link" onClick={() => { setD(undo.d); setUndo(null); }}>Undo</button></div>}
            <div className="dt-tiles">{TEMPLATES.map((t, i) => <button type="button" key={t.id} className="dt-tile" style={{ '--i': i }} onClick={() => apply(t)}><i><Icon name={t.icon} size={18} /></i><b>{t.name}</b><span>{t.hint}</span></button>)}</div>
            <h4>My templates</h4>
            {mine.length > 0 && <ul className="dt-mine">{mine.map((t) => <li key={t.id}><button type="button" className="dt-use" onClick={() => apply(t)}><Icon name="star" size={15} /><span>{t.name}</span></button><button type="button" className="dt-ic" title={`Delete the template “${t.name}”`} aria-label={`Delete the template ${t.name}`} onClick={() => api.deleteDetailsTemplate(t.id).then(setMine).catch((e) => setErr(e.message))}><Icon name="trash" size={15} /></button></li>)}</ul>}
            <SaveTemplate empty={isEmpty(d)} names={mine.map((t) => t.name)} onSave={(n) => api.saveDetailsTemplate(n, d).then((l) => { setMine(l); toast('Template saved', n); })} />
            <p className="dt-fine">The texts are a starting point in plain words, not legal advice. For something important, have a lawyer read them.</p>
          </>}

          {page === 'about' && <div className="dt-grid">
            <Field label="Title" wide><input value={d.title} maxLength={160} placeholder={name} onChange={val('title')} /></Field>
            <Field label="Description" wide><textarea rows={3} value={d.summary} maxLength={2000} placeholder="What is it, and what is it for?" onChange={val('summary')} /></Field>
            <h4>From</h4>
            <Field label="Your name"><input value={d.author.name} autoComplete="name" onChange={sub('author', 'name')} /></Field>
            <Field label="Organization"><input value={d.author.organization} autoComplete="organization" onChange={sub('author', 'organization')} /></Field>
            <Field label="Email"><input type="email" value={d.author.email} autoComplete="email" onChange={sub('author', 'email')} /></Field>
            <Field label="Website"><input value={d.author.website} placeholder="example.com" onChange={sub('author', 'website')} /></Field>
            <h4>For</h4>
            <Field label="Receiver"><input value={d.recipient.name} placeholder="Leave empty if it is for anybody" onChange={sub('recipient', 'name')} /></Field>
            <Field label="Receiver’s organization"><input value={d.recipient.organization} onChange={sub('recipient', 'organization')} /></Field>
            <h4>More to show</h4>
            <Field label="Version"><input value={d.release} placeholder="1.0" maxLength={60} onChange={val('release')} /></Field>
            <div className="dt-rows wide">{d.fields.map((f, i) => { const put = (v) => set('fields', d.fields.map((x, k) => (k === i ? { ...x, ...v } : x))); return <div key={i}><input value={f.label} placeholder="Name, like Order number" aria-label="Name of the line" maxLength={80} onChange={(e) => put({ label: e.target.value })} /><input value={f.value} placeholder="Value" aria-label="Value of the line" maxLength={1000} onChange={(e) => put({ value: e.target.value })} /><button type="button" className="dt-ic" title="Remove this line" aria-label="Remove this line" onClick={() => set('fields', d.fields.filter((_, k) => k !== i))}><Icon name="x" size={15} /></button></div>; })}
              <button type="button" className="dt-add" onClick={() => set('fields', [...d.fields, { label: '', value: '' }])} disabled={d.fields.length >= 40}><Icon name="plus" size={15} />Add a line</button></div>
          </div>}

          {page === 'license' && <>
            <div className="dt-grid"><Field label="Copyright holder"><input value={d.copyright.holder} placeholder={d.author.organization || d.author.name || 'A person or an organization'} onChange={sub('copyright', 'holder')} /></Field><Field label="Year"><input value={d.copyright.year} placeholder={String(new Date().getFullYear())} maxLength={20} onChange={sub('copyright', 'year')} /></Field>
              <Field label="Copyright notice" wide hint="Leave it empty for the usual “© year holder”."><input value={d.copyright.notice} placeholder="© {year} {holder}. All rights reserved." onChange={sub('copyright', 'notice')} /></Field></div>
            <h4>License</h4>
            <div className="dt-tiles lic">{LICENSES.map((l, i) => <button type="button" key={l.id} className={`dt-tile ${d.license.id === l.id ? 'on' : ''}`} aria-pressed={d.license.id === l.id} style={{ '--i': i }} onClick={() => setD(pickLicense(d, l.id))}><b>{l.short}</b><span>{l.hint}</span>{d.license.id === l.id && <Icon name="check" size={15} className="dt-tick" />}</button>)}</div>
            {d.license.id !== 'custom' && <p className="dt-fine">Picking a license also sets the permissions that belong to it. You can change them on the Permissions page.</p>}
            {d.license.id === 'custom' && <div className="dt-grid"><Field label="Name of the license"><input value={d.license.name} onChange={sub('license', 'name')} /></Field><Field label="Link to it"><input value={d.license.url} placeholder="https://" onChange={sub('license', 'url')} /></Field><Field label="Text" wide><textarea rows={9} value={d.license.text} onChange={sub('license', 'text')} /></Field></div>}
          </>}

          {page === 'allowed' && <>
            <div className="dt-perms">{PERMS.map((x) => <div key={x.id}><Icon name={x.icon} size={17} /><b>{x.label}</b><Seg label={x.label} value={d.permissions[x.id]} options={Object.entries(x.words || WORDS)} onChange={(v) => set('permissions', { ...d.permissions, [x.id]: v })} /></div>)}</div>
            <h4>How secret is it?</h4>
            <div className="dt-tiles lvl">{LEVELS.map((l, i) => <button type="button" key={l.id} className={`dt-tile ${l.id} ${d.level === l.id ? 'on' : ''}`} aria-pressed={d.level === l.id} style={{ '--i': i }} onClick={() => set('level', d.level === l.id ? '' : l.id)}><i><Icon name={l.icon} size={17} /></i><b>{l.label}</b><span>{l.hint}</span></button>)}</div>
          </>}

          {page === 'texts' && <>
            <div className="dt-texts">{terms.map((t, i) => { const on = openText === t.id; return (<section key={t.id} className={on ? 'on' : ''}>
              <div className="dt-thead"><button type="button" className="dt-fold" aria-expanded={on} onClick={() => setOpenText(on ? null : t.id)}><Icon name="chevron" size={14} /><b>{t.title || 'Untitled'}</b>{!on && <span>{t.body.replace(/\s+/g, ' ').slice(0, 120)}</span>}</button>
                <button type="button" className="dt-ic" disabled={!i} title="Move up" aria-label={`Move ${t.title} up`} onClick={() => moveTerm(i, -1)}><Icon name="chevron-up" size={15} /></button><button type="button" className="dt-ic" disabled={i === terms.length - 1} title="Move down" aria-label={`Move ${t.title} down`} onClick={() => moveTerm(i, 1)}><Icon name="chevron-down" size={15} /></button><button type="button" className="dt-ic" title="Remove" aria-label={`Remove ${t.title}`} onClick={() => { setUndo(null); set('terms', terms.filter((x) => x.id !== t.id)); }}><Icon name="trash" size={15} /></button></div>
              {on && <div className="dt-tbody"><input value={t.title} placeholder="Title" aria-label="Title" maxLength={160} onChange={(e) => setTerm(i, { title: e.target.value })} /><textarea rows={14} value={t.body} placeholder="Write the text here" aria-label="Text" maxLength={60000} onChange={(e) => setTerm(i, { body: e.target.value })} /></div>}
            </section>); })}</div>
            <h4>{terms.length ? 'Add another text' : 'Add a text'}</h4>
            <div className="dt-adds">{Object.entries(TEXTS).map(([k, x]) => <button type="button" key={k} title={x.hint} disabled={terms.some((t) => t.kind === k) || terms.length >= 30} onClick={() => add(k)}><Icon name={x.icon} size={15} />{x.title}</button>)}<button type="button" onClick={() => add('own')} disabled={terms.length >= 30}><Icon name="plus" size={15} />My own text</button></div>
            <p className="dt-fine">Words in curly brackets are filled in from the About page: {Object.keys(FIELD_LABELS).map((k) => `{${k}}`).join(' ')}. The texts are a starting point, not legal advice.</p>
          </>}

          {page === 'agree' && <>
            <label className="sx-switch"><span><b>Ask the receiver to agree</b><small>SceneClaw shows the terms and imports nothing until the box is ticked. Somebody who unpacks the file with another program is not asked.</small></span><input type="checkbox" checked={d.accept.required} onChange={(e) => set('accept', { ...d.accept, required: e.target.checked })} /></label>
            {d.accept.required && <><Field label="What they agree to" wide><textarea rows={2} value={d.accept.statement} maxLength={600} placeholder={DEFAULT_STATEMENT} onChange={sub('accept', 'statement')} /></Field>
              {!d.accept.sign && <label className="sx-switch"><span><b>Ask for their name too</b><small>It is kept with their imported copy. It is not sent to you.</small></span><input type="checkbox" checked={d.accept.askName} onChange={(e) => set('accept', { ...d.accept, askName: e.target.checked })} /></label>}
              <label className="sx-switch"><span><b>Require a signed copy</b><small>{canSign ? 'They sign with their name and get a PDF of what they accepted, to send to you.' : 'Restart SceneClaw once to use this: the running backend does not know signatures yet.'}</small></span><input type="checkbox" checked={d.accept.sign} disabled={!canSign} onChange={(e) => set('accept', { ...d.accept, sign: e.target.checked })} /></label>
              {d.accept.sign && <div className="sx-note"><Icon name="pen" size={16} /><div><b>How it works.</b> Share the file with a password. The receiver reads the terms, signs, and sends you the PDF. You check it, then you give them the password. <button type="button" className="sx-link" onClick={() => setCheck(true)}>Check a signed PDF</button></div></div>}
              {d.accept.sign && !d.author.email && <p className="dt-fine">Add your email on the <button type="button" className="sx-link" onClick={() => go('about')}>About page</button>, so they know where to send the PDF.</p>}</>}
            <div className="dt-grid"><Field label="Valid until" hint="Shown to the receiver. The file does not stop working after this day."><input type="date" value={d.validUntil} onChange={val('validUntil')} /></Field></div>
          </>}
        </div>
      </div>
      <section className="dt-prev" aria-label="Preview"><div className="dt-prevh"><Icon name="eye" size={15} />What the receiver sees</div>
        <div className="dt-paper">{isEmpty(d) ? <div className="dt-blank"><Icon name="file" size={26} /><p>Nothing to show yet. Pick a template, or start with your name.</p></div> : <DetailsView d={shown} marks />}
          {!isEmpty(d) && d.accept.required && <div className="dt-sign">{d.accept.sign ? <Icon name="pen" size={16} /> : <i />}<span>{shown.accept.statement || DEFAULT_STATEMENT}{d.accept.sign && <small>Signed with their name, as a PDF</small>}</span></div>}</div>
        {(gaps.length > 0 || odd.length > 0) && <ul className="dt-checks">{odd.map((x) => <li key={x}><Icon name="alert" size={14} />{x}</li>)}{gaps.length > 0 && <li><Icon name="edit" size={14} />Still to fill in: {gaps.map((g) => g.label).join(', ')}</li>}</ul>}
      </section>
    </div>
    <footer className="sx-foot">
      {ask ? <><span className="grow sx-ask" role="alert">Close without saving your changes?</span><button type="button" onClick={onClose}>Discard</button><button type="button" onClick={() => setAsk(false)}>Keep editing</button></>
        : <><button type="button" className="dt-peek" aria-pressed={peek} onClick={() => setPeek(!peek)}><Icon name={peek ? 'edit' : 'eye'} size={15} />{peek ? 'Back to editing' : 'Preview'}</button>{err ? <span className="err grow">{err}</span> : <span className="grow sx-soft">{dirty ? 'Not saved yet' : 'Saved with this ' + kind}</span>}<button type="button" onClick={close}>Close</button></>}
      <button type="button" className="primary" disabled={busy || !dirty} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
    </footer>
    {check && <CheckSigned onClose={() => setCheck(false)} />}
  </Modal>);
}

function SaveTemplate({ empty, names, onSave }) {
  const [n, setN] = useState(''); const [err, setErr] = useState(''); const same = names.some((x) => x.toLowerCase() === n.trim().toLowerCase());
  const go = async (e) => { e.preventDefault(); setErr(''); try { await onSave(n.trim()); setN(''); } catch (x) { setErr(x.message); } };
  return <form className="dt-savet" onSubmit={go}><input value={n} maxLength={80} placeholder={empty ? 'Fill something in first, then save it here' : 'Name, like “Our client terms”'} aria-label="Name of the new template" disabled={empty} onChange={(e) => setN(e.target.value)} /><button disabled={empty || !n.trim()}>{same ? 'Replace' : 'Save these details as a template'}</button>{err && <div className="err">{err}</div>}</form>;
}
