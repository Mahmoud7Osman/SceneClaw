import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { runsApi, followRun, mediaUrl, api } from '../lib/api.js';
import { toast } from '../lib/notify.jsx';
import { MdView, MdModal } from './Markdown.jsx';
import { useEscLayer } from './Modal.jsx';
import './run-drawer.css';

// /media serves only these file types (no scene code): other paths are shown as text, a node's scene opens through the scene API
const SERVED = /\.(mp4|webm|mov|mkv|mp3|wav|m4a|ogg|aac|flac|opus|png|jpe?g|gif|webp|svg|glb|srt|vtt|txt|json|md)$/i;
const SCENE = /^src\/scenes\/([^/]+)\.tsx$/;

export const PHASES = { preparing: 'Preparing', 'building-context': 'Building context', thinking: 'Thinking', 'gathering-context': 'Reading context', 'creating-content': 'Creating content', composing: 'Composing timeline', rendering: 'Rendering video', queued: 'Waiting for another render', repairing: 'Fixing a broken scene', designing: 'Designing', building: 'Building scenes', slicing: 'Cutting node previews', exporting: 'Encoding the final file', sending: 'Sending to webhook', 'running-tool': 'Running tool' };

const phaseName = (p) => PHASES[p] || String(p || '').replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());
const STATE = { running: 'Running', done: 'Finished', failed: 'Failed', cancelled: 'Cancelled', interrupted: 'Interrupted' };
const MARK = { running: 'play', done: 'check', failed: 'x', cancelled: 'stop', interrupted: 'alert' };
const nameOf = (m, project) => { const node = project.nodes.find((n) => n.id === m.node)?.data.title || m.node || '';
  return m.kind === 'agent' ? `${m.agent} · ${node}` : m.kind === 'export' ? 'Export' : m.kind === 'webhook' ? 'Send to webhook' : m.kind === 'render' ? (m.node ? `Preview · ${node}` : 'Render video') : m.kind === 'pipeline' ? (m.node ? `Node pipeline · ${node}` : m.label || 'Generate video') : m.label || m.kind; };
const when = (t) => { if (!t) return ''; const d = new Date(t); return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }); };
const took = (ms) => (ms < 0 || !Number.isFinite(ms) ? '' : ms < 60000 ? `${(ms / 1000).toFixed(ms < 10000 ? 1 : 0)} s` : `${Math.floor(ms / 60000)} min ${Math.round((ms % 60000) / 1000)} s`);
const Dot = ({ status }) => <span className={`rt-dot ${status === 'running' ? 'live' : ''}`} style={{ '--tone': { running: '#5fb8ff', done: '#34d399', cancelled: '#fbbf24' }[status] || '#f87171' }}><Icon name={MARK[status] || 'clock'} size={14} /></span>;

// One line of the feed. memo: a long run adds thousands, and only the new ones are drawn. r: the result of a tool call; live: the run still goes on.
const Line = memo(function Line({ e, r, live, open, toggle, project, openScene, openMd }) {
  const tag = e.sub ? <span className="rt-sub">{e.sub}</span> : null; const row = (cls, icon, body) => <div className={`rt-ev ${cls}`}>{icon ? <Icon name={icon} size={14} /> : <i />}<div>{body}</div></div>;
  if (e.type === 'phase') return row('phase', 'chevron', <>{tag}{phaseName(e.phase)}</>);
  if (e.type === 'prompt') return row('', 'transcript', <>{tag}<button type="button" className="rt-more" aria-expanded={open} onClick={() => toggle(e.seq, open)}>{open ? 'Hide the prompt' : 'Show the prompt'}</button>{open && <pre>{e.text}</pre>}</>);
  if (e.type === 'text') return e.final ? null : row('text', 'message', <>{tag}{e.text}</>);
  if (e.type === 'tool') return row(`tool ${r ? (r.ok ? 'ok' : 'bad') : live ? 'wait' : ''}`, r ? (r.ok ? 'check' : 'x') : live ? 'refresh' : 'clock', <>{tag}<code>{e.name}</code><span>{e.summary}</span></>);
  if (e.type === 'file') { const md = /\.md$/i.test(e.path);
    return row('file', 'file', <>{tag}{e.action}: {SCENE.test(e.path) ? <a onClick={() => openScene(e.path)} title="Show the scene's current code">{e.path}</a> : SERVED.test(e.path) ? <a href={mediaUrl(project, e.path)} target="_blank" rel="noreferrer" onClick={md ? (ev) => { ev.preventDefault(); openMd(e.path); } : undefined}>{e.path}</a> : <code>{e.path}</code>}</>); }
  if (e.type === 'log') return row('log', '', <>{tag}{e.text}</>);
  return null;
});

// The terminal: follows one run live, or shows a finished one again. runId: null while nothing has run yet; runs: the project's runs, newest first; onPick(id): another one.
export default function RunDrawer({ project, runId, runs, onPick, onHide, height, setHeight }) {
  const [meta, setMeta] = useState(null); const [metaErr, setMetaErr] = useState(false); const [events, setEvents] = useState([]); const [phase, setPhase] = useState(''); const [progress, setProgress] = useState(null);
  const [shownPrompts, setShownPrompts] = useState({}); const [mdFile, setMdFile] = useState(null); const [code, setCode] = useState(null); const [behind, setBehind] = useState(false); const [list, setList] = useState(false);
  const pid = project.id; const openScene = useCallback((p) => api.scene(pid, p.match(SCENE)[1]).then((r) => setCode({ title: p, text: `\`\`\`tsx\n${r.code || ''}\n\`\`\`` })).catch((x) => toast('Could not open the scene', x.message, 'error')), [pid]);
  const togglePrompt = useCallback((seq, open) => setShownPrompts((p) => ({ ...p, [seq]: !open })), []);
  const feed = useRef(); const stick = useRef(true); // stick to the bottom like a terminal, unless the user scrolled up to read
  useEffect(() => {
    // A new run starts clean: no header, feed, bar or scroll position of the previous one, and a late reply for it is ignored (alive).
    setMeta(null); setMetaErr(false); setEvents([]); setPhase(''); setProgress(null); setShownPrompts({}); setBehind(false); stick.current = true;
    if (!runId) return undefined;
    let alive = true; let after = -1; let stop = null; let retry = null; let metaRetry = null;
    // backend unreachable: keep what is shown; with nothing shown yet, say so and try again every few seconds
    const refresh = () => runsApi.get(project.id, runId).then((m) => { if (alive) { setMeta(m); setMetaErr(false); } return m; }).catch(() => { if (alive) { setMetaErr(true); clearTimeout(metaRetry); metaRetry = setTimeout(refresh, 3000); } return null; });
    // The stream ends when the run ends, but also when the connection drops (backend restart, proxy reset, sleep): then follow it
    // again from the last event seen, until the run is no longer running.
    const connect = () => { stop = followRun(project.id, runId, (e) => {
      if (!alive) return; if (Number.isFinite(e.seq)) after = Math.max(after, e.seq);
      if (e.type === 'phase') setPhase(e.phase); else if (e.type === 'progress') { setProgress(e); return; } else if (e.type === 'end') { setPhase(''); refresh(); }
      setEvents((x) => [...x, e]); // progress events are never drawn in the feed: they only move the bar
    }, () => { if (!alive) return; refresh().then((m) => { if (alive && (!m || m.status === 'running')) retry = setTimeout(connect, 2000); }); }, after); };
    refresh(); connect();
    return () => { alive = false; stop?.(); clearTimeout(retry); clearTimeout(metaRetry); };
  }, [runId]);
  useEffect(() => { const f = feed.current; if (f && stick.current) f.scrollTop = f.scrollHeight; }, [events.length]);
  const toEnd = () => { stick.current = true; setBehind(false); const f = feed.current; f?.scrollTo({ top: f.scrollHeight, behavior: 'smooth' }); };
  const pick = useRef(); useEscLayer(() => setList(false), list);
  useEffect(() => { if (!list) return undefined; const away = (e) => !pick.current?.contains(e.target) && setList(false); window.addEventListener('pointerdown', away, true); return () => window.removeEventListener('pointerdown', away, true); }, [list]);
  const root = useRef(); const [maxed, setMaxed] = useState(false); const [dragging, setDragging] = useState(false);
  // VS Code-style resize: drag the top edge. Height is clamped to the canvas area and remembered by the parent.
  const startDrag = (e) => {
    e.preventDefault(); setMaxed(false);
    const parentH = root.current.offsetParent.clientHeight; const y0 = e.clientY; const h0 = root.current.offsetHeight;
    const move = (ev) => setHeight(Math.min(parentH - 130, Math.max(150, h0 + (y0 - ev.clientY))));
    const up = () => { setDragging(false); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); document.body.classList.remove('resizing'); };
    setDragging(true); document.body.classList.add('resizing'); window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
  const running = meta?.status === 'running';
  const usage = events.findLast((e) => e.type === 'usage');
  const results = useMemo(() => Object.fromEntries(events.filter((e) => e.type === 'tool_result').map((e) => [e.id, e])), [events]);
  const final = events.findLast((e) => e.final)?.text;
  const title = !runId ? 'Terminal' : meta ? nameOf(meta, project) : metaErr ? 'The backend does not answer, trying again…' : 'Loading…';
  const facts = !meta ? [] : [running && phase ? `${phaseName(phase)}…` : '', meta.model, when(meta.startedAt), !running && took(meta.endedAt - meta.startedAt), usage?.costUsd != null && `$${usage.costUsd.toFixed(4)}`, usage?.turns > 0 && `${usage.turns} turn${usage.turns === 1 ? '' : 's'}`].filter(Boolean);
  const recent = (runs || []).filter((r) => !r.parent || r.id === runId).slice(0, 30);

  return (<section className={`rt ${meta?.status || ''}`} aria-label="Terminal" ref={root} style={{ height: maxed ? 'calc(100% - var(--bar, 0px) - 22px)' : height }} data-anim={dragging ? undefined : ''} data-max={maxed ? '' : undefined}>
    <div className="rt-grip" onPointerDown={startDrag} onDoubleClick={() => setMaxed(!maxed)} title="Drag to resize, double-click for full height" />
    <header className="rt-head">
      <div className="rt-pick" ref={pick}>
        <button type="button" className="rt-run" disabled={!recent.length} title={recent.length ? 'Show another run' : undefined} aria-haspopup="menu" aria-expanded={list} onClick={() => setList(!list)}>
          {meta ? <Dot status={meta.status} /> : <span className="rt-dot"><Icon name="terminal" size={15} /></span>}<span className="rt-name"><b>{title}</b>{meta && <small><em>{STATE[meta.status] || meta.status}</em>{facts.map((f) => ` · ${f}`).join('')}</small>}</span>{recent.length > 0 && <Icon name="chevron" size={12} />}</button>
        {list && <div className="menu-pop rt-menu" role="menu"><div className="menu-group">Runs of this project</div>{recent.map((r) => <button type="button" role="menuitem" key={r.id} className={`menu-item ${r.id === runId ? 'active' : ''}`} onClick={() => { setList(false); onPick(r.id); }}><Dot status={r.status} /><span className="rt-name"><b>{nameOf(r, project)}</b><small>{[STATE[r.status] || r.status, when(r.startedAt)].filter(Boolean).join(' · ')}</small></span></button>)}</div>}
      </div>
      <span className="grow" />
      {running && <button type="button" className="rt-btn stop" title="Stop this run" onClick={() => runsApi.cancel(project.id, runId).catch((x) => toast('Could not cancel', x.message, 'error'))}><Icon name="stop" size={13} /><span>Cancel</span></button>}
      <button type="button" className="rt-btn" onClick={() => setMaxed(!maxed)} title={maxed ? 'Smaller' : 'Full height'} aria-label={maxed ? 'Smaller' : 'Full height'}><Icon name={maxed ? 'chevron-down' : 'chevron-up'} size={15} /></button>
      <button type="button" className="rt-btn" onClick={onHide} title="Hide the terminal (Ctrl+`)" aria-label="Hide the terminal"><Icon name="x" size={14} /></button>
    </header>
    {running && progress && <div className="rt-prog"><div><i style={{ transform: `scaleX(${Math.min(1, Math.max(0, progress.value || 0))})` }} /></div><span><span>{progress.label}</span><span>{Math.round((progress.value || 0) * 100)}%</span></span></div>}
    {!runId ? <div className="rt-none"><Icon name="terminal" size={30} /><b>Nothing has run yet</b><span>When you make a preview, render the video or run a node, you can follow it here.</span></div> : <div className="rt-body">
      <div className="rt-pane rt-feed" ref={feed} onScroll={(e) => { const f = e.currentTarget; stick.current = f.scrollHeight - f.scrollTop - f.clientHeight < 60; if (behind === stick.current) setBehind(!stick.current); }}>
        {events.map((e) => <Line key={e.seq} e={e} r={e.type === 'tool' ? results[e.id] : undefined} live={e.type === 'tool' && running} open={e.type === 'prompt' && (shownPrompts[e.seq] ?? !!e.open)} toggle={togglePrompt} project={project.id} openScene={openScene} openMd={setMdFile} />)}
        {meta?.error && <div className="rt-err"><Icon name="alert" size={16} /><span>{meta.error}</span></div>}
      </div>
      {final && <div className="rt-pane rt-result"><h4>Result</h4><MdView text={final} filename={meta?.output?.split('/').pop()} /></div>}
      {behind && !final && <button type="button" className="rt-new" onClick={toEnd}><Icon name="down" size={14} />{running ? 'Follow it again' : 'To the end'}</button>}
    </div>}
    {code && <MdModal title={code.title} text={code.text} onClose={() => setCode(null)} />}
    {mdFile && <MdModal title={mdFile} url={mediaUrl(project.id, mdFile)} filename={mdFile.split('/').pop()} onClose={() => setMdFile(null)} />}
  </section>);
}
