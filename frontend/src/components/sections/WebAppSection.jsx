import React, { useEffect, useMemo, useRef, useState } from 'react';
import Icon from '../Icon.jsx';
import { api } from '../../lib/api.js';
import { toast } from '../../lib/notify.jsx';
import { copyText } from '../../lib/links.js';
import Modal from '../Modal.jsx';
import { qrMatrix } from '../../lib/qr.js';
import { webIO } from '../../lib/graph.js';
import { ask } from '../../lib/ask.jsx';

const rid = () => Math.random().toString(36).slice(2, 8);
const OKIND = { text: 'Text', number: 'Number', boolean: 'Yes / No', list: 'List', map: 'Key / value', files: 'File', live: 'Live screen', player: 'Live preview', empty: 'Waiting', none: 'Not wired' };
const KIND = { button: 'Button', textarea: 'Text', text: 'Text', choice: 'Choice', boolean: 'Switch', number: 'Number', float: 'Decimal number', file: 'File upload', none: 'Not wired' };
const PAGE_ICONS = ['file', 'sliders', 'play', 'film', 'mic', 'transcript', 'image', 'monitor', 'chart', 'folder', 'message', 'star', 'settings']; // drawn by NAV_ICON in backend/src/lib/webapp-template.html
const MAIN_PAGE = 'Control Panel';
const ago = (t) => { const s = Math.max(0, Math.round((Date.now() - t) / 1000)); return s < 60 ? 'just now' : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} d ago`; };
function CopyBtn({ text, label = 'Copy' }) {
  const [ok, setOk] = useState(false);
  return <button className="mini" onClick={async () => { if (!(await copyText(text))) return toast('Could not copy', 'Select the text and copy it by hand.', 'error'); setOk(true); setTimeout(() => setOk(false), 1200); }}>{ok ? 'Copied' : label}</button>;
}
// A QR code of exactly this link (to open the page on a phone): drawn as one SVG, with a quiet zone, black on white so every scanner reads it.
function QrBtn({ link }) {
  const [open, setOpen] = useState(false);
  const qr = useMemo(() => { if (!open) return null; try { return { m: qrMatrix(link) }; } catch (e) { return { err: e.message }; } }, [open, link]);
  const n = qr?.m?.length || 0; const Q = 4; // quiet zone, in modules
  return (<>
    <button className="mini" title="Show a QR code of this link" aria-label="Show a QR code of this link" onClick={() => setOpen(true)}>QR</button>
    {open && <Modal title="QR code" onClose={() => setOpen(false)}>
      {qr?.err ? <div className="err small">{qr.err}</div> : <div className="wa-qr">
        <svg viewBox={`0 0 ${n + Q * 2} ${n + Q * 2}`} role="img" aria-label={`QR code of ${link}`} shapeRendering="crispEdges"><rect width="100%" height="100%" fill="#fff" />
          <path fill="#000" d={qr.m.flatMap((row, y) => row.map((d, x) => (d ? `M${x + Q} ${y + Q}h1v1h-1z` : ''))).join('')} /></svg>
        <div className="muted small">Scan it with a phone camera to open this link.</div>
        <code className="wa-qr-link">{link}</code>
      </div>}
    </Modal>}
  </>);
}
const Sw = ({ checked, onChange, title, sub }) => (<label className="whx-sw"><input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} /><span>{title}{sub && <small>{sub}</small>}</span></label>);

// Web Interface panel. I/O: one card per row of the node. Its RIGHT port (entry in data.inputs) makes it a button or field, its LEFT port (entry in data.outputs)
// makes the page show what a node holds; each side's settings are there only while that side is wired. Name, description and page belong to both.
// Open: the links to the page (one fixed dashboard template). Connect: the address + token. Activity: what the page did.
export default function WebAppSection({ project, node, update, save }) {
  const d = node.data; const { inputs, outputs } = useMemo(() => webIO(d), [d.inputs, d.outputs]); const on = d.enabled !== false;
  const [tab, setTab] = useState('io'); const [doc, setDoc] = useState(null); const [log, setLog] = useState([]); const [err, setErr] = useState(''); const [show, setShow] = useState(false);

  // The document comes from the server, built from the editor's CURRENT nodes (unsaved edits included): this node, what it is wired to, and the wires.
  const payload = useMemo(() => {
    const out = project.edges.filter((e) => e.source === node.id && String(e.sourceHandle).startsWith('out:')); const ids = new Set(out.map((e) => e.target));
    const vars = [...ids].filter((id) => project.nodes.find((n) => n.id === id)?.type === 'variable'); // a Variable takes the type of the input it feeds: include what it feeds
    const shows = project.edges.filter((e) => e.target === node.id && String(e.targetHandle).startsWith('show:')); for (const e of shows) ids.add(e.source); // the nodes feeding the outputs
    const screens = project.edges.filter((e) => e.targetHandle === 'input' && ids.has(e.target) && project.nodes.find((n) => n.id === e.target)?.type === 'previewscreen'); for (const e of screens) ids.add(e.source); // what a Preview Screen shows
    const vEdges = project.edges.filter((e) => vars.includes(e.source) && e.sourceHandle === 'value'); for (const e of vEdges) ids.add(e.target);
    return { nodes: [{ id: node.id, type: node.type, position: node.position, data: d }, ...project.nodes.filter((n) => ids.has(n.id)).map((n) => ({ id: n.id, type: n.type, position: n.position, data: n.data }))], edges: [...out, ...shows, ...screens, ...vEdges, ...project.edges.filter((e) => ids.has(e.target) && e.target !== node.id && vars.includes(e.target))] };
  }, [project.nodes, project.edges, node.id, node.type, node.position, d]);
  const sig = JSON.stringify(payload);
  const load = () => api.webappDoc(project.id, node.id, payload).then((r) => { if (r.error) throw new Error(r.error); setDoc(r.doc); setLog(r.log || []); setErr(''); }).catch((e) => setErr(e.message));
  useEffect(() => { const h = setTimeout(load, 300); return () => clearTimeout(h); }, [sig, project.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (tab !== 'activity') return undefined; const t = setInterval(load, 3000); return () => clearInterval(t); }, [tab, sig]); // eslint-disable-line react-hooks/exhaustive-deps


  const change = (list, id, patch) => list.map((x) => (x.id === id ? { ...x, ...patch } : x));
  const setI = (id, patch) => update({ inputs: change(inputs, id, patch), outputs }); // the right side
  const setO = (id, patch) => update({ inputs, outputs: change(outputs, id, patch) }); // the left side
  const setIO = (id, patch) => update({ inputs: change(inputs, id, patch), outputs: change(outputs, id, patch) }); // name, description, page
  const sends = (id) => project.edges.some((e) => e.source === node.id && e.sourceHandle === `out:${id}`); const shows = (id) => project.edges.some((e) => e.target === node.id && e.targetHandle === `show:${id}`);
  const pages = d.pages || []; const mainName = (d.mainPage || '').trim() || MAIN_PAGE;
  const setP = (id, patch) => update({ pages: pages.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
  const moveP = (at, by) => { const l = [...pages]; const [x] = l.splice(at, 1); l.splice(at + by, 0, x); update({ pages: l }); };
  const off = ({ page, ...x }, id) => (page === id || !page ? x : { ...x, page }); // back to the main page
  const dropP = (id) => update({ pages: pages.filter((p) => p.id !== id), inputs: inputs.map((i) => off(i, id)), outputs: outputs.map((o) => off(o, id)) });
  const dropIO = (id) => update({ inputs: inputs.filter((y) => y.id !== id), outputs: outputs.filter((y) => y.id !== id).map(({ link, ...o }) => (link && link !== id ? { ...o, link } : o)) }); // what was shown under it stands on its own again
  const linkOf = (o) => (sends(o.id) ? null : inputs.find((i) => i.id === o.link && sends(i.id))); // the other I/O it is shown under
  const pageOf = (x) => pages.find((p) => p.id === x.page); const count = (id) => inputs.filter((i, at) => (pageOf(linkOf(outputs[at]) || i)?.id || '') === id).length;
  const pagePick = (x) => (pages.length ? <label style={{ gridColumn: '1 / -1' }}><span>Page</span><select value={pageOf(x)?.id || ''} onChange={(e) => setIO(x.id, { page: e.target.value || undefined })}><option value="">{mainName}</option>{pages.map((p) => <option key={p.id} value={p.id}>{p.name || 'Page'}</option>)}</select></label> : null);
  const nameOf = (x) => x.name || 'no name yet';
  const oinfo = (id) => doc?.outputs?.find((o) => o.id === id); // what the output shows (its kind comes from what feeds it)
  const info = (id) => doc?.inputs?.find((i) => i.id === id); // what the server made of it (its kind comes from what it is wired to)
  const wired = doc?.inputs?.filter((i) => i.kind !== 'none').length || 0;
  const link = doc?.url;

  return (<div className="whx">
    <div className="whx-url"><span className={`whx-post ${on ? '' : 'off'}`} style={on ? undefined : { background: '#4a5266', color: '#cbd0dd' }}>{on ? 'WEB · serving' : 'WEB · off'}</span>
      <code className="grow ellipsis" title={link}>{doc ? link.replace(/reverse_proxy=.*/, 'reverse_proxy=…') : 'loading…'}</code>{doc && <a className="mini whx-open" href={link} target="_blank" rel="noopener noreferrer" title="Open the page in a new tab"><Icon name="link" size={13} /> Open</a>}{doc && <CopyBtn text={link} label="Copy link" />}</div>
    {err && <div className="whx-bad">{err}</div>}
    <div className="whx-id">
      <label><span>App name <span className="muted">(shown on the page; empty = the project's name)</span></span><input value={d.appName || ''} placeholder={project.name} onChange={(e) => update({ appName: e.target.value })} /></label>
      <label><span>Description <span className="muted">(shown under the name on the page)</span></span><textarea rows={2} value={d.description || ''} placeholder="e.g. Order a product video: pick the style, type the headline, then start the render." onChange={(e) => update({ description: e.target.value })} /></label>
    </div>
    <Sw checked={on} onChange={(v) => update({ enabled: v })} title="Serve this web interface" sub="Off: the page and its API answer 503." />
    <Sw checked={d.improve !== false} onChange={(v) => update({ improve: v })} title="Suggest Changes and Auto Fix on the Home page" sub="Lets people with the link change the whole video (like the Video section’s whole-video tools) from the page. Off: the two buttons are hidden." />
    <div className="whx-tabs wa-tabs">{[['io', `I/O${inputs.length ? ` ${inputs.length}` : ''}`], ['pages', `Pages${pages.length ? ` ${pages.length + 1}` : ''}`], ['page', 'Open'], ['connect', 'Connect'], ['activity', 'Activity']].map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>

    {tab === 'io' && <div className="whx-pane">
      <div className="whx-info">Each I/O is one row on the node, with a port on both sides. Wire what you need; a side without a wire is not on the page. <b>Right port:</b> wired to a <b>trigger</b> (Start → Preview / Bulk Preview / Render, a tool's Trigger) it is a <b>button</b>; wired to a Prompt / Context input, a tool option or a Media / Assets input it is a <b>field</b>, typed by what it feeds. <b>Left port:</b> the page shows, in the same card, what a node holds <b>right now</b>, and updates it while the project runs. Wire a <b>Variable</b> (any type), the <b>give</b> port of a Prompt, Context, Transcript, Media, Assets, Examples, Skill or Background Track node, a <b>Preview Screen</b>, or a <b>Virtual Desktop Agent</b> (live preview) to it. A tool's result goes in through the sub-node it delivers to (e.g. a Media node). The page has no Send button: its fields are sent when a <b>button</b> is pressed.</div>
      {doc?.problems?.filter((p) => !inputs.some((i) => !sends(i.id) && p.startsWith(`“${i.name || 'Input'}”`))).map((p, i) => <div className="whx-warn" key={i}>{p}</div>)}
      {inputs.length === 0 && <div className="muted small">No I/Os yet.</div>}
      {inputs.map((i, at) => { const o = outputs[at]; const right = sends(i.id), left = shows(i.id); const x = right ? info(i.id) : null, w = left ? oinfo(i.id) : null;
        const kind = x?.kind || 'none'; const isData = right && !['button', 'none'].includes(kind); const okind = w?.kind || 'none'; const label = okind === 'files' ? (w.count > 1 ? `${w.count} files` : ({ image: 'Image', video: 'Video', audio: 'Audio' })[w.files?.[0]?.view] || 'File') : OKIND[okind] || okind;
        const under = linkOf(o); const mine = right ? outputs.filter((y) => linkOf(y)?.id === i.id) : []; return (
        <div className="whx-fld" key={i.id}>
          <div className="whx-fld-h">
            <input className="grow" value={i.name || ''} placeholder="Name shown on the page" onChange={(e) => setIO(i.id, { name: e.target.value })} />
            <button className="ghost mini" title="Remove this I/O" onClick={() => dropIO(i.id)}><Icon name="trash" /></button>
          </div>
          <input value={i.description || ''} placeholder="Description (shown under it on the page)" onChange={(e) => setIO(i.id, { description: e.target.value })} />
          {under ? pages.length > 0 && <div className="muted small">On the page “{pageOf(under)?.name || mainName}”, with “{nameOf(under)}”.</div> : pages.length > 0 && <div className="whx-2">{pagePick(i)}</div>}
          {!right && !left && <div className="muted small">Not wired yet, so not on the page. Wire its <b>right</b> port to make it a button or a field, its <b>left</b> port to show something.</div>}
          {right && <div className="wa-side">
            <div className="wa-side-h"><span className={`wa-kind ${kind}`} title={x?.problem || ''}>{!doc ? '…' : kind === 'number' && x?.float ? KIND.float : KIND[kind] || kind}</span><span className="muted small">{x?.what?.length ? `Pressing it sends: ${x.what.join(' · ')}` : x?.target ? `Feeds: ${x.target}${x.options ? ` · ${x.options.length} choice${x.options.length === 1 ? '' : 's'}` : ''}${x.accept ? ` · ${x.accept.join(', ')}` : ''}` : ''}</span></div>
            {isData && x.note && <div className="whx-warn">{x.note}</div>}
            {isData && <div className="whx-2">
              <label className="whx-sw" style={{ alignItems: 'center' }}><input type="checkbox" checked={x.required} onChange={(e) => setI(i.id, { required: e.target.checked })} /><span>Required</span></label>
              {x.canPick && <label><span>Files</span><select value={x.fileMode || 'upload'} onChange={(e) => setI(i.id, { fileMode: e.target.value })}><option value="upload">Upload a new file</option><option value="pick">Pick an existing file</option></select></label>}
              {['textarea', 'text', 'number'].includes(kind) && <label className="whx-sw" style={{ alignItems: 'center' }} title="The page asks for a text file (.txt, .md, .csv, .json… any plain text file) instead of a typing box, and the text inside it becomes the value. Binary files are refused."><input type="checkbox" checked={i.fromFile === true} onChange={(e) => setI(i.id, { fromFile: e.target.checked })} /><span>From file<small>the page picks a text file; its text is the value</small></span></label>}
              <label className="whx-sw" style={{ alignItems: 'center' }} title="The page shows what the connected node holds now, and sends the field only when the visitor changes it. Off: the page cannot read it."><input type="checkbox" checked={i.showCurrent !== false} onChange={(e) => setI(i.id, { showCurrent: e.target.checked })} /><span>Show current value<small>anyone with the link can read it</small></span></label>
              {!x.canPick && kind !== 'file' && i.fromFile !== true && <label title="Used when the connected node holds no value (or current values are not shown)"><span>Default</span><input value={i.default ?? ''} placeholder="(none)" onChange={(e) => setI(i.id, { default: e.target.value })} /></label>}
            </div>}
          </div>}
          {left && <div className="wa-side">
            <div className="wa-side-h"><span className={`wa-kind ${okind}`} title={w?.note || ''}>{!doc ? '…' : label}</span><span className="muted small">{w?.supplier ? `Shows: ${w.supplier}${w.kind === 'files' && w.files?.length ? ` · ${w.files.map((f) => f.name).join(', ')}` : ''}` : ''}</span></div>
            {(okind === 'none' || okind === 'empty') && w?.note && <div className="whx-warn">{w.note}</div>}
            {!right && inputs.some((y) => y.id !== i.id && sends(y.id)) && <div className="whx-2"><label><span>Show under</span><select value={under?.id || ''} onChange={(e) => setO(i.id, { link: e.target.value || undefined })}><option value="">On its own (last)</option>{inputs.filter((y) => y.id !== i.id && sends(y.id)).map((y) => <option key={y.id} value={y.id}>{info(y.id)?.kind === 'button' ? 'Button: ' : ''}{nameOf(y)}</option>)}</select></label></div>}
          {okind === 'live' && <label className="whx-sw" style={{ alignItems: 'center' }} title="The page gets the chat with this agent, under its screen and beside it in View large: messages, Stop & send, Finish and the two waiting switches."><input type="checkbox" checked={o.chat === true} onChange={(e) => setO(o.id, { chat: e.target.checked })} /><span>Allow chat<small>anyone with the link can tell the agent what to do on its desktop</small></span></label>}
          {!['live', 'player'].includes(okind) && <label className="whx-sw" style={{ alignItems: 'center' }} title="The page does not show the value: it offers it as a download. The value is saved as a file in Files → Media → “Web Interface . <name>”."><input type="checkbox" checked={o.toFile === true} onChange={(e) => setO(o.id, { toFile: e.target.checked })} /><span>To file<small>a download button instead of the value</small></span></label>}
          {o.toFile === true && !['live', 'player'].includes(okind) && <div className="whx-2">
            <label><span>File name <span className="muted">(with its extension)</span></span><input value={o.fileName || ''} placeholder={w?.kind === 'files' ? 'e.g. result.mp4 (empty = its name)' : 'e.g. report.md (empty = its name, .txt)'} onChange={(e) => setO(o.id, { fileName: e.target.value })} /></label>
            <label className="whx-sw" style={{ alignItems: 'center' }}><input type="checkbox" checked={o.autoDownload === true} onChange={(e) => setO(o.id, { autoDownload: e.target.checked })} /><span>Auto download<small>the page downloads it as soon as it is ready</small></span></label>
            <label className="whx-sw" style={{ alignItems: 'center' }} title="After the page downloaded the file successfully, it is deleted from this project (never from the visitor's downloads). A new file is made when the value changes."><input type="checkbox" checked={o.deleteAfter === true} onChange={(e) => setO(o.id, { deleteAfter: e.target.checked })} /><span>Delete when download successful<small>removes it from the project's files</small></span></label>
            <div className="muted small">Saved in Files → Media → <b>Web Interface . {d.appName || project.name}</b> as <b>{(o.fileName || '').trim() ? (() => { const n = (o.fileName || '').trim(); const m = /(\.[A-Za-z0-9]{1,16})$/.exec(n); return m ? `${n.slice(0, -m[1].length)}_xxxxxx${m[1]}` : `${n}_xxxxxx`; })() : 'name_xxxxxx.txt'}</b> (xxxxxx = a random slug; the extension is kept).{w?.kind === 'files' && w.count > 1 ? ' It holds several files: only the first is offered.' : ''}</div>
          </div>}
          </div>}
          {mine.length > 0 && <div className="wa-res"><span className="muted small">Also shown under it</span>{mine.map((y) => <span className="wa-chip" key={y.id}>{nameOf(y)}<button title="Show it on its own again" aria-label={`Unlink ${nameOf(y)}`} onClick={() => setO(y.id, { link: undefined })}>×</button></span>)}</div>}
        </div>); })}
      <button className="whx-add" onClick={() => { const row = { id: rid(), name: '', description: '' }; update({ inputs: [...inputs, row], outputs: [...outputs, { ...row }] }); }}>+ Add new I/O</button>
    </div>}

    {tab === 'pages' && <div className="whx-pane">
      <div className="whx-info">These are the entries of the web page's menu, below Home and Progress Graph. All I/Os share one page; <b>add pages</b> to split them up, then choose the page of each one in the <b>I/O</b> tab. A button sends every change made on the page, and asks only for the required fields of its own page.</div>
      <div className="whx-fld"><div className="whx-fld-h"><Icon name="sliders" size={15} /><input className="grow" value={d.mainPage || ''} placeholder={MAIN_PAGE} aria-label="Name of the first page" onChange={(e) => update({ mainPage: e.target.value })} /><span className="muted small wa-n">{count('')} I/O</span></div>
        {pages.length > 0 && !count('') && <div className="muted small">Nothing is on it, so the menu leaves it out.</div>}</div>
      {pages.map((p, at) => (
        <div className="whx-fld" key={p.id}>
          <div className="whx-fld-h">
            <input className="grow" value={p.name || ''} placeholder="Name in the menu" onChange={(e) => setP(p.id, { name: e.target.value })} />
            <button className="ghost mini" title="Move up" disabled={!at} onClick={() => moveP(at, -1)}><Icon name="up" /></button>
            <button className="ghost mini" title="Move down" disabled={at === pages.length - 1} onClick={() => moveP(at, 1)}><Icon name="down" /></button>
            <button className="ghost mini" title="Remove this page (what is on it moves to the first page)" onClick={() => dropP(p.id)}><Icon name="trash" /></button>
          </div>
          <input value={p.description || ''} placeholder="Description (shown under its title)" onChange={(e) => setP(p.id, { description: e.target.value })} />
          <div className="wa-icons" role="radiogroup" aria-label="Icon">{PAGE_ICONS.map((k) => <button key={k} role="radio" aria-checked={(p.icon || 'file') === k} aria-label={k} title={k} className={(p.icon || 'file') === k ? 'on' : ''} onClick={() => setP(p.id, { icon: k })}><Icon name={k} size={15} /></button>)}</div>
          <div className="muted small">{count(p.id) ? `${count(p.id)} I/O on it` : 'Nothing on it yet'}</div>
        </div>))}
      <button className="whx-add" onClick={() => update({ pages: [...pages, { id: rid(), name: '', description: '', icon: 'file' }] })}>+ Add a page</button>
    </div>}

    {tab === 'page' && <div className="whx-pane wa-page">
      <div className="muted small">The page is a ready-made dashboard (light / dark switch, works on a phone) that builds its controls from this node's I/Os and its name from the project, so changing them needs no update. Nothing has to be created: it is always available while this node is on.</div>
      {link && <><div className="whx-h">Open it</div>
        <div className="wa-links"><div className="wa-link"><code title={link}>{link}</code><button className="mini" onClick={() => window.open(link, '_blank', 'noopener')}>Open</button><CopyBtn text={link} /><QrBtn link={link} /></div>
          {doc.lan?.map((u) => <div className="wa-link" key={u}><code title={u}>{u}</code><CopyBtn text={u} label="Copy" /><QrBtn link={u} /></div>)}</div>
        {doc.lan?.length > 0 && <div className="muted small">The first link uses <code>localhost</code>: it works on this computer only. The others use this computer's network address, for a phone or another computer on the same network.</div>}
        {!doc.lan?.length && <div className="muted small">For another device, open it with the address that device uses to reach SceneClaw (set <code>WEBHOOK_PUBLIC_URL</code> in <code>.env</code> to make this link show it, e.g. your tunnel or domain).</div>}</>}
    </div>}

    {tab === 'connect' && <div className="whx-pane">
      <div className="whx-h">Address</div>
      <div className="muted small">The page and its API are served under <code>/webapp/{project.id}/{node.id}/</code> by the same listener as Incoming Webhooks and MCP Servers, and reached through the <b>frontend port</b> (the reverse proxy), so one published port is enough.</div>
      <div className="whx-h">Access token</div>
      <div className="whx-token"><code className="grow ellipsis">{doc ? (show ? doc.token : '•'.repeat(32)) : '…'}</code>
        <button className="mini" onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button>{doc && <CopyBtn text={doc.token} />}
        <button className="mini" title="Invalidates every link made with the old token" onClick={async () => { if (await ask('Make a new token?', { text: 'Links made with the old one stop working.', ok: 'Make a new token', danger: true })) { try { await api.webappToken(project.id, node.id); load(); } catch (e) { toast('Could not make a new token', e.message, 'error'); } } }}>New token</button></div>
      <div className="muted small">The token is part of the page's link (<code>?reverse_proxy=…</code>) and is sent with every request the page makes. Treat the link like a password. A new token invalidates the old links.</div>
      <div className="whx-h">API</div>
      {doc && <div className="whx-code-box"><div className="whx-code-h"><span className="muted small">What the page calls (Bearer token)</span></div>
        <pre className="whx-pre">{`GET  …/api/config\nPOST …/api/submit        {"values": {"<I/O id>": value}, "button": "<I/O id>" (optional)}\nPOST …/api/press/<I/O id>\nGET  …/api/status\nGET  …/api/video`}</pre></div>}
    </div>}

    {tab === 'activity' && <div className="whx-pane">
      {log.length === 0 ? <div className="muted small">Nothing yet: open the page and press a button or send the form.</div> : <div className="whx-table">{log.map((l, i) => (
        <div className="whx-row" key={i}><div className="whx-row-h"><span className={`whx-code ${l.ok ? 'ok' : ''}`}>{l.ok ? 'ok' : 'fail'}</span><span className="grow" /><span className="muted small">{new Date(l.ts).toLocaleTimeString()}</span></div>
          <div className="whx-row-d"><span>{l.summary}</span>{l.what?.length > 0 && <code className="small ellipsis">→ {l.what.join(', ')}</code>}</div></div>))}</div>}
    </div>}
  </div>);
}
