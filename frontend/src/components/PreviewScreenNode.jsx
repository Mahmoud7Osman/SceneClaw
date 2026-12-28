import React, { useContext, useEffect, useRef, useState } from 'react';
import { Handle, Position } from '@xyflow/react';
import LivePreview from './LivePreview.jsx';
import DeskChat from './DeskChat.jsx';
import { PreviewCtx } from '../lib/previewCtx.js';
import { mediaUrl } from '../lib/api.js';
import { startWatching, stopWatching } from '../lib/crabView.js';

const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
// Preview Screen (ToolBox): a small TV. Attach a Media node (video or audio) to watch / listen to it right on the canvas, honouring its IN / OUT marks;
// attach nothing and it shows the project's Remotion live preview (the same player as the Video tab).
function MediaScreen({ src, kind, inT, outT, alpha }) {
  const audio = kind === 'audio';
  if (kind === 'image') return <div className="tv-media"><div className="tv-screen checker"><img src={src} alt="" draggable={false} /></div></div>;
  const el = useRef(); const [playing, setPlaying] = useState(false); const [t, setT] = useState(0); const [dur, setDur] = useState(0);
  const lo = Number.isFinite(inT) ? inT : 0;
  const hi = () => (Number.isFinite(outT) && outT > lo ? outT : el.current?.duration || 0);
  useEffect(() => { setPlaying(false); setT(0); }, [src]);
  useEffect(() => { if (!playing) return undefined; const key = {}; startWatching(key, () => ((el.current?.currentTime || 0) - lo) / ((hi() || 0) - lo)); return () => stopWatching(key); }, [playing, src, inT, outT]); // the logo crab's screen shows how far it is
  const toggle = () => { const v = el.current; if (!v) return; if (v.paused) { if (v.currentTime < lo || v.currentTime >= hi() - 0.05) v.currentTime = lo; v.play().catch(() => {}); } else v.pause(); };
  const Tag = audio ? 'audio' : 'video';
  return (<div className="tv-media">
    <div className={`tv-screen${audio ? ' audio' : ''}${alpha ? ' checker' : ''}`}>
      <Tag ref={el} src={src} preload="metadata" playsInline onClick={toggle} className="nodrag"
        onLoadedMetadata={(e) => { setDur(e.target.duration || 0); if (lo) e.target.currentTime = lo; setT(lo); }}
        onTimeUpdate={(e) => { const v = e.target; setT(v.currentTime); const h = hi(); if (h && v.currentTime >= h) { v.pause(); v.currentTime = lo; } }}
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => { setPlaying(false); if (el.current) el.current.currentTime = lo; }} />
      {audio && <div className="tv-note">♪</div>}
    </div>
    <div className="tv-ctl nodrag">
      <button className="tv-play" onClick={toggle} title={playing ? 'Pause' : 'Play'}>{playing ? '❚❚' : '▶'}</button>
      <input type="range" min={lo} max={Math.max(lo + 0.01, hi() || dur || 1)} step="0.05" value={Math.min(Math.max(t, lo), hi() || dur || 1)} onChange={(e) => { if (el.current) el.current.currentTime = +e.target.value; setT(+e.target.value); }} />
      <span className="tv-time">{fmt(Math.max(0, t - lo))} / {fmt(Math.max(0, (hi() || dur) - lo))}</span>
    </div>
  </div>);
}

// The Virtual Desktop Agent's screen while it records (its "live preview" port). Only pictures arrive: there is nothing here to click through to.
// With TurboVNC the backend's view-only page (/vnc/watch) in a frame the mouse passes through; else ffmpeg's pictures (MJPEG).
function Stream({ src }) {
  const img = useRef(); const [attempt, setAttempt] = useState(0);
  useEffect(() => { const el = img.current; let timer; el.onerror = () => { el.style.visibility = 'hidden'; /* no broken-picture icon */ timer = setTimeout(() => setAttempt((n) => n + 1), 1500); }; el.style.visibility = ''; el.src = `${src}?t=${attempt}`; // not up yet: try again
    return () => { clearTimeout(timer); el.onerror = null; el.removeAttribute('src'); }; }, [src, attempt]); // removing src ends the connection
  return <img ref={img} className="tv-stream" alt="" draggable={false} />;
}
// -> 'vnc' | 'mjpeg' once the recording's screen is up (null until then)
function useViewer(projectId, node, on) {
  const [mode, setMode] = useState(null);
  useEffect(() => {
    let timer; let gone = false; setMode(null);
    const ask = async () => {
      try {
        const r = await fetch('/vnc/api/watch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project: projectId, node }) });
        const d = r.status === 404 ? { mjpeg: true } : await r.json(); // 404: a backend from before this viewer
        if (!gone && (d.token || d.mjpeg)) return setMode(d.token ? 'vnc' : 'mjpeg');
      } catch { /* not reachable for a moment */ }
      if (!gone) timer = setTimeout(ask, 1500);
    };
    if (on) ask();
    return () => { gone = true; clearTimeout(timer); };
  }, [projectId, node, on]);
  return on ? mode : null;
}
function LiveScreen({ projectId, node, recording, editing }) {
  const src = `/api/projects/${encodeURIComponent(projectId)}/vdesktop/live/${encodeURIComponent(node)}`;
  const watch = `/vnc/watch?project=${encodeURIComponent(projectId)}&node=${encodeURIComponent(node)}`;
  const on = recording && !editing; const mode = useViewer(projectId, node, on);
  return (<div className="tv-media">
    <div className="tv-screen">
      <div className="tv-wait muted small">{editing ? 'Recording finished. Editing the video…' : recording ? 'The desktop is starting…' : 'Not recording. The agent’s screen appears here while it runs.'}</div>
      {on && mode === 'vnc' && <iframe className="tv-vnc" src={watch} title="The agent's screen (view only)" tabIndex={-1} />}
      {on && mode === 'mjpeg' && <Stream src={src} />}
    </div>
    {on && <div className="tv-ctl nodrag"><a className="small" href={`${watch}&chat=1`} target="_blank" rel="noreferrer" title="The screen in its own tab, with the chat beside it">Watch large</a><span className="muted small">view only</span></div>}
    <DeskChat projectId={projectId} node={node} live={on} />
  </div>);
}

// A slide deck (Slide Generation Agent). It is agent-written, so it runs sandboxed; the buttons talk to its presenter by message.
function DeckScreen({ src }) {
  const frame = useRef(); const [at, setAt] = useState(null);
  useEffect(() => {
    const on = (e) => { if (e.source === frame.current?.contentWindow && e.data?.sceneclawDeck === 'state') setAt(e.data); };
    window.addEventListener('message', on); return () => window.removeEventListener('message', on);
  }, []);
  useEffect(() => setAt(null), [src]);
  const send = (cmd) => frame.current?.contentWindow?.postMessage({ sceneclawDeck: cmd }, '*');
  const onKey = (e) => { const cmd = { ArrowRight: 'next', ArrowLeft: 'prev', Home: 'first', End: 'last' }[e.key]; if (cmd) { e.preventDefault(); e.stopPropagation(); send(cmd); } }; // the arrows move slides here, not the node
  return (<div className="tv-media" onKeyDown={onKey}>
    <div className="tv-screen"><iframe key={src} ref={frame} src={src} sandbox="allow-scripts" title="Slides" className="tv-deck" onLoad={() => send('state')} /></div>
    <div className="tv-ctl nodrag">
      <button className="tv-play" onClick={() => send('prev')} title="Back (Left arrow)">‹</button>
      <button className="tv-play" onClick={() => send('next')} title="Next point or slide (Right arrow, or click the slide)">›</button>
      <span className="tv-time tv-at">{at ? `slide ${at.slide + 1} / ${at.slides}${at.steps ? ` · point ${at.step} / ${at.steps}` : ''}` : 'loading…'}</span>
      <a className="small" href={src} target="_blank" rel="noreferrer" title="Open the deck in its own tab: arrows move, F11 for full screen">Present large</a>
    </div>
  </div>);
}

export default function PreviewScreenNode({ id, data, selected }) {
  const { projectId, previewKey } = useContext(PreviewCtx); const m = data._src; const rem = !m;
  return (
    <div className={`node tool-node tv-node ${selected ? 'sel' : ''}`}>
      <div className="tv-bezel">
        <div className="tv-title">{data.title || 'Preview Screen'} <span className="muted small">{rem ? '· live preview' : `· ${m.label}`}</span></div>
        {rem ? (projectId ? <div className="tv-live nodrag nowheel"><LivePreview projectId={projectId} refreshKey={previewKey} bare /></div> : <div className="muted small">No project</div>)
          : m.kind === 'live' ? <LiveScreen projectId={projectId} node={m.node} recording={!!data._recording} editing={!!data._editing} />
          : m.kind === 'deck' ? <DeckScreen src={`${mediaUrl(projectId, m.ref)}${m.v ? `?v=${encodeURIComponent(m.v)}` : ''}`} />
          : <MediaScreen src={mediaUrl(projectId, m.ref)} kind={m.kind} inT={m.in} outT={m.out} alpha={m.alpha} />}
        <div className="tv-foot"><span className="tv-led" /><span className="muted small">{m?.kind === 'deck' ? 'click the slide or use ‹ › · unplug the input to see the live preview' : rem ? 'wire a Media / Assets “give” (a picture, video, audio or slide deck), a tool output (e.g. Single-Frame Puller), a Virtual Desktop Agent’s “live preview” or a Video node into the input to show it here instead' : m.kind === 'live' ? 'watching the agent’s screen · clicks here do not reach it, the chat does' : 'unplug the input to see the live preview'}</span></div>
      </div>
      <div className="tv-stand" />
      <Handle type="target" position={Position.Left} id="input" className="port-handle in" style={{ top: '50%' }} title="Input: a Media / Assets “give”, a ToolBox node's output port (image, video, audio it made) or a Video node's right-hand connection (its timeline media)" /><span className="port-label in" style={{ top: '50%' }}>input</span>
      <Handle type="source" position={Position.Right} id="view" className="port-handle out" style={{ top: '50%' }} title="To web page: wire it to an input of a Web Interface node and the page shows what this screen shows (a picture, video, audio, slide deck, an agent's live screen, or the live preview)" /><span className="port-label out" style={{ top: '50%' }}>to web page</span>
    </div>
  );
}
