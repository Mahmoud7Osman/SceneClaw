import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { useSfx, DEFAULT_PACK, playPack, packLabel } from '../lib/sfx.js';
import { api } from '../lib/api.js';
import { chromiumGpuView, showNvidia, showNvencFinal } from '../lib/hardwareView.js';
import { refreshAgents, useFilesVersion, bumpFiles, useRenderPrefs } from '../lib/hooks.js';
import { useNoSfxMount, setNoSfxMount, useAudioTags, setAudioTags, AUDIO_TAGS_MIN, AUDIO_TAGS_MAX, AUDIO_TAGS_DEFAULT } from '../lib/previewPrefs.js';
import { useCanvasCrab, setCanvasCrab } from '../lib/crabOut.js';
import { toast } from '../lib/notify.jsx';
import { copyText } from '../lib/links.js';

import { createPortal } from 'react-dom';
import './settings-window.css';
import { useGlide, pointerLight } from '../lib/glide.js';
import { ask } from '../lib/ask.jsx';

// Settings window: sections on the left, the selected section's settings on the right. `finds` = the settings of a section, for the search; each name is also the
// data-find of the card it leads to.
const SECTIONS = [
  { group: 'Generation', items: [
    { id: 'agents', label: 'Agents', icon: 'bot', c: '#e879f9', desc: 'Planning mode and the agents that build your scenes.', finds: [['Max Visual Perfectness Planning Mode', 'plan precision vda'], ['Agent turn limits', 'raise remove turns stuck loop'], ['Agents', 'models tools system prompt permission stage bash enable edit']] },
    { id: 'skills', label: 'Skills', icon: 'spark', c: '#facc15', desc: 'Skill packs the agents can follow.', finds: [['Skill packs', 'github download install update reinstall remove']] },
  ] },
  { group: 'Sound & voice', items: [
    { id: 'sound', label: 'Sound effects', icon: 'volume', c: '#22d3ee', desc: 'The sound pack and effects used in this project.', finds: [['Audio tags in the preview', 'sfx player number'], ['Disable SFX mounting', 'sfx preview stutter html5audio'], ['Let the agents add sound effects', 'sfx'], ['Sound pack', 'sfx sensory uisfx default listen']] },
    { id: 'voice', label: 'Voice', icon: 'mic', c: '#fb923c', desc: 'Narration and speech settings.', finds: [['Voicebox server', 'host port docker address test'], ['Import the generated audio', 'files media assets speech'], ['How speech is made', 'direct claude mcp mode']] },
  ] },
  { group: 'System', items: [
    { id: 'login', label: 'Login', icon: 'lock', c: '#34d399', desc: 'A password for the editor and the web interfaces.', finds: [['Password', 'login auth security sign in protect network set change remove'], ['Sign out', 'logout log out other devices sessions']] },
    { id: 'canvas', label: 'Canvas', icon: 'monitor', c: '#ff7a55', desc: 'What you see on the canvas while things run.', finds: [['Crab on the canvas', 'logo mascot animation jump parachute wings running success failure']] },
    { id: 'remote', label: 'Remote rendering', icon: 'plug', c: '#38bdf8', desc: 'Render on another machine.', finds: [['Accept remote renders', 'token port network computer access']] },
  ] },
];
const ALL = SECTIONS.flatMap((g) => g.items);
const light = pointerLight('.sw-card, .sw-agent, .sw-pack');

const DISCARD = { text: 'They are not saved yet.', ok: 'Discard', cancel: 'Keep editing', danger: true };
export default function SettingsPanel({ project, updateSettings, onClose }) {
  const [sub, setSubRaw] = useState(() => { let t = null; try { t = localStorage.getItem('sf.settingsTab'); } catch { /* storage blocked */ } return ALL.some((x) => x.id === t) ? t : 'agents'; }); // Render + Hardware live in the Render dialog
  const [q, setQ] = useState(''); const [target, setTarget] = useState(null); const content = useRef(null); const rail = useGlide('.sw-nav.on');
  useEffect(() => { try { localStorage.setItem('sf.settingsTab', sub); } catch { /* storage blocked */ } }, [sub]);
  // an agent being edited with unsaved changes: ask before throwing them away (close, Esc, another section)
  const dirty = useRef(false);
  const guard = async () => !dirty.current || ask('Discard your changes to this agent?', DISCARD);
  const close = async () => { if (await guard()) { dirty.current = false; onClose?.(); } };
  const setSub = async (id) => { if (id === sub) return true; if (!(await guard())) return false; dirty.current = false; setSubRaw(id); return true; };
  const closeRef = useRef(close); closeRef.current = close;
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape' && !document.querySelector('.modal-bg') && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) closeRef.current(); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, []);
  const cur = ALL.find((x) => x.id === sub) || ALL[0];
  const terms = q.trim().toLowerCase().split(/\s+/).filter(Boolean); const hit = (t) => terms.every((w) => t.toLowerCase().includes(w));
  const groups = SECTIONS.map((g) => ({ ...g, items: g.items.map((x) => ({ ...x, hits: terms.length ? x.finds.filter(([n, kw]) => hit(`${n} ${kw}`)).map(([n]) => n) : [] })).filter((x) => !terms.length || x.hits.length || hit(`${x.label} ${x.desc}`)) })).filter((g) => g.items.length);
  const go = async (id, name) => { if ((await setSub(id)) && name) setTarget({ name }); };
  const first = groups[0]?.items[0];
  // a setting picked in the search: scroll to its card and light it up for a moment (some cards appear only when their data has arrived)
  useEffect(() => {
    if (!target) return undefined; let tries = 0; let t = 0;
    const look = () => { const el = content.current?.querySelector(`[data-find="${target.name}"]`); if (!el) { if (++tries < 15) t = setTimeout(look, 100); return; } el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.classList.remove('found'); void el.offsetWidth; el.classList.add('found'); t = setTimeout(() => el.classList.remove('found'), 2200); };
    look(); return () => clearTimeout(t);
  }, [target]);
  return createPortal(<div className="sw-overlay" onMouseDown={(e) => e.target === e.currentTarget && close()}>
    <div className="sw-window" role="dialog" aria-label="Settings" style={{ '--sc': cur.c }}>
      <div className="sw-search"><Icon name="search" size={19} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search settings…" aria-label="Search settings"
          onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); if (q) setQ(''); else close(); } else if (e.key === 'Enter' && terms.length && first) go(first.id, first.hits[0]); }} />
        <button className="sw-x" title="Close (Esc)" aria-label="Close" onClick={close}><Icon name="x" size={14} /></button></div>
      <div className="sw-body">
        <nav className="sw-side" aria-label="Settings sections" ref={rail.box}><span className="sw-pill" ref={rail.mark} />
          {groups.map((g) => <div key={g.group} className="sw-group"><div className="sw-grouphead">{g.group}</div>
            {g.items.map((x) => <React.Fragment key={x.id}><button className={`sw-nav ${sub === x.id ? 'on' : ''}`} style={{ '--c': x.c }} title={x.label} aria-current={sub === x.id ? 'page' : undefined} onClick={() => go(x.id)}><Icon name={x.icon} size={18} /><span>{x.label}</span></button>
              {x.hits.map((n) => <button key={n} className="sw-hit" onClick={() => go(x.id, n)}>{n}</button>)}</React.Fragment>)}
          </div>)}
          {!groups.length && <div className="sw-none">Nothing matches “{q}”.</div>}
          <div className="sw-sidefoot"><small>Project</small><b title={project.name || project.id}>{project.name || project.id}</b></div>
        </nav>
        <main className="sw-main" ref={content} key={cur.id} {...light}>
          <header className="sw-pagehead"><span className="sw-tile big"><Icon name={cur.icon} size={24} /></span><div><h2>{cur.label}</h2><p>{cur.desc}</p></div></header>
          <div className="sw-content">
            {sub === 'agents' && <><PlanningMode project={project} updateSettings={updateSettings} /><TurnLimits /><AgentsEditor onDirty={(d) => { dirty.current = d; }} /></>}
            {sub === 'skills' && <SkillPacks />}
            {sub === 'login' && <LoginSettings />}
            {sub === 'canvas' && <CanvasSettings />}
            {sub === 'remote' && <RemoteRendering />}
            {sub === 'voice' && <VoiceSettings project={project} updateSettings={updateSettings} />}
            {sub === 'sound' && <SfxSettings project={project} updateSettings={updateSettings} />}
          </div>
        </main>
      </div>
    </div>
  </div>, document.body);
}

// ---- Building blocks of the window ------------------------------------------------------------------------
// Where a setting is kept: said on every card, so nobody changes all projects by surprise.
const SCOPE = { project: ['film', 'This project'], app: ['globe', 'Every project'], browser: ['monitor', 'This browser'] };
const Scope = ({ of }) => <span className="sw-scope"><Icon name={SCOPE[of][0]} size={12} />{SCOPE[of][1]}</span>;
const Card = ({ find, i = 0, className = '', children }) => <section className={`sw-card ${className}`} data-find={find} style={{ '--i': i }}>{children}</section>;
// a switch with its name on the left; the whole line can be clicked
const Switch = ({ title, scope, checked, disabled, onChange }) => <label className="sw-switch"><span className="sw-name"><b>{title}</b>{scope && <Scope of={scope} />}</span><input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} /></label>;
// the short explanation, and the rest behind "More"
const Note = ({ children, more }) => <div className="sw-note"><p>{children}</p>{more && <details><summary>More</summary><p>{more}</p></details>}</div>;

// ---- Visual Design Agent planning mode (per project) ------------------------------------------------------
function PlanningMode({ project, updateSettings }) {
  const on = !!project.settings?.vda?.maxPrecision;
  return (<Card find="Max Visual Perfectness Planning Mode">
    <Switch title="Max Visual Perfectness Planning Mode" scope="project" checked={on} onChange={(v) => updateSettings({ vda: { ...(project.settings?.vda || {}), maxPrecision: v } })} />
    <Note more="It plans where each element sits in the frame, its shape, colour, text and size, timecodes to a tenth of a second, motion paths, speed and easing in plain words, transitions, camera and sound beats. The Remotion agent then has far less to guess. It applies to the next Generate of each node.">Off by default. The Visual Design Agent then plans every visual and motion exactly. The plan is much longer and slower and costs more tokens.</Note>
  </Card>);
}

// ---- The login (whole app; backend lib/auth.js) -----------------------------------------------------------
function LoginSettings() {
  const [s, setS] = useState(null); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [now, setNow] = useState(''); const [next, setNext] = useState(''); const [again, setAgain] = useState('');
  const load = () => fetch('/api/auth/settings').then((r) => { if (!r.ok) throw new Error(r.status === 404 ? 'Restart the backend to use this setting.' : `HTTP ${r.status}`); return r.json(); }).then(setS).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  const send = async (path, body, said) => {
    setErr(''); setBusy(true);
    try { const r = await fetch(`/api/auth/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) }); const j = await r.json(); if (!r.ok) throw new Error(j.wait ? `${j.error} Try again in ${j.wait} s.` : j.error); setNow(''); setNext(''); setAgain(''); toast(...said); await load(); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  if (!s) return <Card><p className="sw-lead">{err || 'Loading…'}</p></Card>;
  const change = (e) => { e.preventDefault(); if (next.length < s.min) return setErr(`Use at least ${s.min} characters.`); if (next !== again) return setErr('The two new passwords are not the same.'); return send('password', { current: now, next }, s.on ? ['Password changed', 'Every other browser has to sign in again.'] : ['Password set', 'This browser is signed in. Others are asked for it.']); };
  const field = (label, value, set, auto) => <label className="grow">{label}<input type="password" value={value} autoComplete={auto} disabled={busy} onChange={(e) => { set(e.target.value); setErr(''); }} /></label>;
  return (<>
    <Card find="Password">
      <div className="sw-name"><b>Password</b><Scope of="app" /></div>
      <div className={`sw-status ${s.on ? 'ok' : ''}`}>{s.on ? `On. A sign-in lasts ${s.days} days in each browser.` : 'Off. Anyone who can open the editor can use it.'}</div>
      <Note more={<>Webhooks and MCP links keep working without it: programs use those, with their own tokens. Forgotten it? Set a new one in the terminal with <code>./start.sh password</code>.</>}>One password for the editor and every web interface. Whoever has it can use the whole editor, its terminal included.</Note>
      {s.env ? <div className="sw-info">The password comes from <b>SCENECLAW_PASSWORD</b>. Change it there and restart.</div>
        : <form onSubmit={change} style={{ display: 'contents' }}>
          <div className="sw-fields">{s.on && field('Current password', now, setNow, 'current-password')}{field('New password', next, setNext, 'new-password')}{field('The same again', again, setAgain, 'new-password')}</div>
          <div className="sw-btns"><button type="submit" disabled={busy || !next || !again || (s.on && !now)}><Icon name="lock" size={14} />{s.on ? 'Change password' : 'Set password'}</button>
            {s.on && !s.network && <button type="button" disabled={busy || !now} title={now ? undefined : 'Type the current password first'} onClick={() => send('password', { current: now, remove: true }, ['Password removed', 'The editor opens without a login.'])}><Icon name="trash" size={14} />Remove password</button>}</div>
        </form>}
      {err && <div className="err" role="alert">{err}</div>}
    </Card>
    {s.on && <Card find="Sign out" i={1}>
      <div className="sw-name"><b>Sign out</b></div>
      <div className="sw-btns"><button type="button" disabled={busy} onClick={async () => { await fetch('/api/auth/logout', { method: 'POST' }); await fetch('/api/auth/settings'); await load(); }}><Icon name="lock" size={14} />Sign out here</button>
        <button type="button" disabled={busy} onClick={() => send('others', null, ['Other devices signed out', 'This browser stays signed in.'])}><Icon name="globe" size={14} />Sign out other devices</button></div>
    </Card>}
  </>);
}

// ---- The crab on the canvas (this browser) ---------------------------------------------------------------
function CanvasSettings() {
  const on = useCanvasCrab(); const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  return (<Card find="Crab on the canvas">
    <Switch title="Crab on the canvas" scope="browser" checked={on} onChange={setCanvasCrab} />
    <Note more="With several nodes running it follows the one that started last. In a fast chain or loop it skips nodes that are already finished, but never a failure. It does not move your canvas. You can click the rope to cut it, and the helicopter to break it. The skull button at the bottom right gets rid of the crab until the next run.">The logo crab stands on the node that is running, hangs beside it on a rope or flies a helicopter. It shows if it worked or failed, and returns to the top bar when everything is done.</Note>
    {calm && <Note>Your computer asks for less motion, so the crab stays in the top bar.</Note>}
  </Card>);
}

// ---- Agent turn limits (whole app, not per project) -------------------------------------------------------
function TurnLimits() {
  const [lim, setLim] = useState(null); const [text, setText] = useState(''); const [err, setErr] = useState('');
  const call = (opts) => fetch('/api/agent-limits', opts).then((r) => { if (!r.ok) throw new Error(r.status === 404 ? 'Restart the backend to use this setting.' : `HTTP ${r.status}`); return r.json(); })
    .then((j) => { setLim(j); setText(j.turns ? String(j.turns) : ''); setErr(''); }).catch((e) => setErr(e.message));
  useEffect(() => { call(); }, []);
  const save = (patch) => call({ method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(patch) });
  const commit = () => { if (lim && text !== (lim.turns ? String(lim.turns) : '')) save({ turns: text === '' ? null : Number(text) }); };
  return (<Card find="Agent turn limits" i={1}>
    <Switch title="Remove agent turn limits" scope="app" checked={!!lim?.off} disabled={!lim} onChange={(v) => save({ off: v })} />
    <label className="sw-line"><span>Raise the limit to (turns)</span>
      <input type="number" min="1" max="1000" step="1" value={text} disabled={!lim || lim.off} placeholder="each agent's own" onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} /></label>
    <Note more="The limit stops an agent stuck in a loop; a long video may need more. A number here only raises an agent's own limit, never lowers it. Applies from the next agent run.">A turn is one reply from Claude plus the tools it uses. Without a limit, a stuck agent keeps spending until you cancel the run.</Note>
    {err && <div className="err">{err}</div>}
  </Card>);
}

// ---- Agents -------------------------------------------------------------------------------------------
const BLANK = { id: '', name: '', version: '1', description: '', stage: 3, enabled: true, models: [{ id: 'sonnet', label: 'Sonnet' }], defaultModel: 'sonnet', allowedTools: ['Read'], permissionMode: 'default', producesScene: false, systemPrompt: '' };
const MODEL_PRESETS = [{ id: 'haiku', label: 'Haiku' }, { id: 'sonnet', label: 'Sonnet' }, { id: 'opus', label: 'Opus' }];

const AGENT_LOOK = { vda: ['#c084fc', 'palette'], rmd: ['#7c5cff', 'play'], hfa: ['#f43f5e', 'globe'], mnm: ['#3b82f6', 'chart'], td3: ['#14b8a6', 'cube'] };
const agentLook = (a) => { const [c, icon] = AGENT_LOOK[a.id] || ['#e879f9', 'bot']; return { c, icon }; };

function AgentsEditor({ onDirty }) {
  const [list, setList] = useState([]); const [meta, setMeta] = useState({ tools: [], permissionModes: [] });
  const [edit, setEditRaw] = useState(null); const [err, setErr] = useState('');
  const orig = useRef(null); // the agent as it was opened, to tell unsaved edits apart
  const setEdit = (v) => { if (typeof v !== 'function') orig.current = v ? JSON.stringify(v) : null; setEditRaw(v); };
  const dirty = !!edit && JSON.stringify(edit) !== orig.current;
  useEffect(() => { onDirty?.(dirty); }, [dirty]);
  useEffect(() => () => onDirty?.(false), []);
  const load = () => api.agentsFull().then(setList).catch((e) => setErr(e.message));
  useEffect(() => { load(); api.agentsMeta().then(setMeta).catch((e) => setErr(e.message)); }, []);
  const save = async () => {
    setErr('');
    try { await api.saveAgent(edit); toast('Agent saved', `${edit.name} is available everywhere.`); setEdit(null); load(); refreshAgents(); } catch (e) { setErr(e.message); }
  };
  const remove = async (a) => {
    if (!(await ask(a.overridden ? `Reset “${a.name}”?` : `Delete the agent “${a.name}”?`, { text: a.overridden ? 'It goes back to its built-in version. Your changes to it are lost.' : 'This cannot be undone.', ok: a.overridden ? 'Reset' : 'Delete', danger: true }))) return;
    try { await api.deleteAgent(a.id); setEdit(null); load(); refreshAgents(); } catch (e) { setErr(e.message); }
  };
  const toggle = async (a) => { setErr(''); try { await api.saveAgent({ ...a, enabled: !a.enabled }); load(); refreshAgents(); } catch (e) { setErr(e.message); } };
  const set = (patch) => setEdit((e) => ({ ...e, ...patch }));

  // the form replaces the page (CSS hides the other cards); going back returns to where you were
  const root = useRef(null); const back = useRef(0); const pane = () => root.current?.closest('.sw-main');
  const editing = !!edit; const was = useRef(false);
  useLayoutEffect(() => { if (editing === was.current) return; was.current = editing; const p = pane(); if (p) p.scrollTop = editing ? 0 : back.current; }, [editing]);
  const open = (a) => { back.current = pane()?.scrollTop || 0; setErr(''); setEdit({ ...BLANK, ...a, permissionMode: a.permissionMode || 'default' }); };

  if (edit) { const look = agentLook(edit); return (<div className="sw-edit" ref={root} style={{ '--c': look.c }}>
    <div className="sw-edithead"><button className="sw-back" onClick={async () => { if (!dirty || (await ask('Discard your changes to this agent?', DISCARD))) setEdit(null); }}><Icon name="chevron" size={13} /> Agents</button><span className="sw-tile on"><Icon name={look.icon} size={18} /></span><b>{edit.name}</b></div>
    {edit.builtIn && <div className="sw-info">Built-in agent: saving stores your version in your SceneClaw data folder (agents/) and overrides it. You can reset it later.</div>}
    <Card>
      <div className="sw-fields">
        <label className="grow">Name<input value={edit.name} onChange={(e) => set({ name: e.target.value })} /></label>
        <label style={{ width: 120 }}>ID<input value={edit.id} disabled readOnly /></label>
        <label style={{ width: 84 }}>Version<input value={edit.version} onChange={(e) => set({ version: e.target.value })} /></label>
        <label style={{ width: 84 }} title="Pipeline order: lower stages run first; same stage = side by side">Stage<input type="number" min="0" max="99" value={edit.stage} onChange={(e) => set({ stage: +e.target.value })} /></label>
      </div>
      <label className="sw-field">Description<input value={edit.description} onChange={(e) => set({ description: e.target.value })} /></label>
      <Switch title="Enabled" checked={edit.enabled !== false} onChange={(enabled) => set({ enabled })} />
      <div title="Writes src/scenes/<node>.tsx — compile-checked, versioned, used in the video"><Switch title="Produces the scene" checked={!!edit.producesScene} onChange={(producesScene) => set({ producesScene })} /></div>
    </Card>
    <Card i={1}><h4>Models</h4>
      {edit.models.map((m, i) => (<div key={i} className="sw-fields mid">
        <input className="grow" value={m.id} placeholder="model id / alias" aria-label="Model id" onChange={(e) => set({ models: edit.models.map((x, k) => (k === i ? { ...x, id: e.target.value } : x)), ...(edit.defaultModel === m.id ? { defaultModel: e.target.value } : {}) })} />
        <input className="grow" value={m.label} placeholder="label" aria-label="Model label" onChange={(e) => set({ models: edit.models.map((x, k) => (k === i ? { ...x, label: e.target.value } : x)) })} />
        <label className="sw-radio" title="Default"><input type="radio" checked={edit.defaultModel === m.id} onChange={() => set({ defaultModel: m.id })} />Default</label>
        <button className="sw-x small" title="Remove this model" aria-label="Remove this model" disabled={edit.models.length < 2} onClick={() => set({ models: edit.models.filter((_, k) => k !== i) })}><Icon name="x" size={12} /></button>
      </div>))}
      <div className="sw-btns">{MODEL_PRESETS.filter((p) => !edit.models.some((m) => m.id === p.id)).map((p) => <button key={p.id} onClick={() => set({ models: [...edit.models, p] })}><Icon name="plus" size={12} />{p.label}</button>)}
        <button onClick={() => set({ models: [...edit.models, { id: '', label: '' }] })}><Icon name="plus" size={12} />Custom</button></div>
    </Card>
    <Card i={2}><h4>Tools the agent may use</h4>
      <div className="sw-tools">{meta.tools.map((t) => <label key={t} className="sw-tool"><span>{t}</span><input type="checkbox" checked={edit.allowedTools.includes(t)} onChange={(e) => set({ allowedTools: e.target.checked ? [...edit.allowedTools, t] : edit.allowedTools.filter((x) => x !== t) })} /></label>)}</div>
      {edit.allowedTools.includes('Bash') && <div className="sw-info warn">Bash lets the agent run shell commands on your machine.</div>}
      <div className="sw-fields">
        <label className="grow">Permission mode<select value={edit.permissionMode || 'default'} onChange={(e) => set({ permissionMode: e.target.value })}>{meta.permissionModes.map((p) => <option key={p}>{p}</option>)}</select></label>
        <label className="grow" title="Global skills (Files → Global, .md) this agent always receives, without attaching a Skill node. The agent reads the linked reference files on demand.">Always-applied skills (comma-separated)
          <ListInput value={edit.autoSkills || []} placeholder="global/remotion-best-practices.md" onChange={(autoSkills) => set({ autoSkills })} /></label>
      </div>
    </Card>
    <Card i={3}><h4>System prompt</h4><textarea rows={14} aria-label="System prompt" value={edit.systemPrompt} onChange={(e) => set({ systemPrompt: e.target.value })} /></Card>
    {err && <div className="err">{err}</div>}
    <div className="sw-savebar"><span>{dirty ? <><i />Unsaved changes</> : 'No changes'}</span>
      {(!edit.builtIn || edit.overridden) && <button className="danger" onClick={() => remove(edit)}>{edit.overridden ? 'Reset to built-in' : 'Delete'}</button>}<button className="primary" onClick={save}>Save agent</button></div>
  </div>); }

  // the pipeline: one step per stage, the agents of a stage next to each other
  const stages = [...new Set(list.map((a) => a.stage))].sort((x, y) => x - y);
  return (<div className="sw-pipeline" ref={root} data-find="Agents" style={{ '--i': 2 }}>
    <div className="sw-sec"><h3>Agents</h3><Scope of="app" /></div>
    <p className="sw-lead">Agents run in pipeline order by stage. Every enabled agent gets its own panel on each node.</p>
    <div className="sw-pipe">{stages.map((s) => (<div key={s} className="sw-stage"><span className="sw-step" title={`Stage ${s}`}>{s}</span>
      <div className="sw-lane">{list.filter((a) => a.stage === s).map((a) => { const look = agentLook(a); const on = a.enabled !== false; return (<div key={a.id} className={`sw-agent ${on ? '' : 'off'}`} style={{ '--c': look.c }}>
        <span className="sw-tile"><Icon name={look.icon} size={18} /></span>
        <button className="sw-open" title={`Edit ${a.name}`} onClick={() => open(a)}><b>{a.name}</b><small>{a.key}{a.builtIn ? (a.overridden ? ' · built-in (customized)' : ' · built-in') : ' · custom'}{a.producesScene ? ' · scene' : ''}</small></button>
        <input type="checkbox" title="Enabled" aria-label={`${a.name} enabled`} checked={on} onChange={() => toggle(a)} />
      </div>); })}</div></div>))}</div>
    {err && <div className="err">{err}</div>}
  </div>);
}

// A comma-separated list field: keeps the typed text (a trailing comma or space) and only re-reads the list when it changes from outside.
const splitList = (t) => t.split(',').map((x) => x.trim()).filter(Boolean);
function ListInput({ value, onChange, ...rest }) {
  const [text, setText] = useState(value.join(', '));
  const key = value.join('\n');
  useEffect(() => { setText((t) => (splitList(t).join('\n') === key ? t : value.join(', '))); }, [key]);
  return <input {...rest} value={text} onChange={(e) => { setText(e.target.value); onChange(splitList(e.target.value)); }} />;
}

// ---- Hardware acceleration (app-wide: the same in every project) -----------------------------------------------------------------
export function HardwareSettings({ project, updateSettings }) {
  const [prefs, savePref] = useRenderPrefs(); // app-wide, not per project
  const h = { gpuChromium: false, gpuEncode: false, nvencFinal: false, ...(prefs?.hardware || {}) };
  const set = (patch) => savePref('hardware', { ...h, ...patch });
  const [info, setInfo] = useState(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const check = async (refresh) => { setBusy(true); setErr(''); try { const r = await fetch(`/api/hardware${refresh ? '?refresh=1' : ''}`); const j = await r.json().catch(() => ({})); if (!r.ok || !j.gpu) throw new Error(j.error || r.statusText || `HTTP ${r.status}`); setInfo(j); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  const [compat, setCompat] = useState(null); const [prep, setPrep] = useState(false); const [cerr, setCerr] = useState('');
  const loadCompat = () => fetch('/api/hardware/nvenc-compat').then((r) => (r.ok ? r.json() : null)).then((j) => j && setCompat(j)).catch(() => {});
  const prepare = async () => { setPrep(true); setCerr(''); try { const r = await fetch('/api/hardware/nvenc-compat/prepare', { method: 'POST' }); const j = await r.json(); if (!r.ok) throw new Error(j.error || r.statusText); setCompat(j); } catch (e) { setCerr(e.message); } finally { setPrep(false); } };
  useEffect(() => { check(false); loadCompat(); }, []);
  const nv = info?.systemFfmpeg?.test?.state === 'ok';
  const view = chromiumGpuView(info); const nvidia = showNvidia(info); const nvFinal = showNvencFinal(info);
  const Row = ({ ok, label, detail }) => (<div className={`hw-row ${ok === true ? 'ok' : ok === false ? 'no' : ''}`}><span className="hw-dot">{ok === true ? <Icon name="check" /> : ok === false ? <Icon name="x" /> : '–'}</span><span><b>{label}</b>{detail && <small>{detail}</small>}</span></div>);
  return (<div className="form">
    <div className="muted small">Settings for every render, in every project (saved once for the whole app). All options are <b>off by default</b>: the default path (CPU) is the one that always works.</div>

    <div className="grp">
      <div className="grp-t">Chromium — drawing the frames</div>
      <label className="check" title={`Remotion draws every frame in headless Chromium. This renders every frame on the GPU${view ? ` through ${view.name}` : ''} instead of on the CPU.`}><input type="checkbox" checked={!!h.gpuChromium} onChange={(e) => set({ gpuChromium: e.target.checked })} /> Launch headless Chromium with GPU flags{view ? <span className="badge-os">{view.name}</span> : null}</label>
      {h.gpuChromium && view && <div className="fhelp">{view.help} It helps 3D / WebGL, blur, shadows and filters.</div>}
      {view?.warn && <div className="hint">{view.warn}</div>}
    </div>

    {info && !nvidia && <div className="grp"><div className="grp-t">ffmpeg — encoding the video</div><div className="fhelp">NVENC is NVIDIA-only and is not available on macOS, so there are no GPU encoding options here.</div></div>}
    {(!info || nvidia) && <div className="grp">
      <div className="grp-t">ffmpeg — encoding the video</div>
      <label className={`check ${!nv ? 'off' : ''}`} title="Node previews are cut out of the full render with your system ffmpeg. This uses the GPU's NVENC encoder for that step."><input type="checkbox" checked={!!h.gpuEncode && nv} disabled={!nv} onChange={(e) => set({ gpuEncode: e.target.checked })} /> Use GPU (NVENC) to cut node previews{!nv && info ? ' — not available here' : ''}</label>
      {nvFinal && <>
      <label className={`check ${!nv ? 'off' : ''}`} title="Remotion encodes the final MP4 with its own CPU-only ffmpeg. This runs it through a private folder (nvenv_compatibility) holding a copy of your system ffmpeg, and rewrites libx264 to h264_nvenc. If anything fails, the render is retried on the CPU automatically."><input type="checkbox" checked={!!h.nvencFinal && nv} disabled={!nv} onChange={(e) => set({ nvencFinal: e.target.checked })} /> Use GPU (NVENC) for the final MP4 <span className="badge-exp">experimental</span></label>
      {h.nvencFinal && nv && <div className="fhelp">Applies to full renders and per-node renders; “Draft render” always stays on the CPU. On any error the render is retried on the CPU, and the log says so.</div>}
      <div className="hw-compat">
        <div className="hw-compat-t"><span>Compatibility folder</span><button className="mini" disabled={prep || !nv} onClick={prepare}>{prep ? 'Preparing…' : compat?.prepared ? '↻ Rebuild' : 'Prepare now'}</button></div>
        <code className="hw-path">{compat?.dir || '…/nvenv_compatibility'}</code>
        {compat?.ready && <div className="fhelp">Ready · {compat.ffmpegVersion?.replace(/ Copyright.*/, '')} copied from the system · zscale OK · libfdk_aac OK · NVENC test OK{compat.stale ? ' · it is re-checked before the next NVENC render (the system ffmpeg changed, or it was prepared by an older version)' : ''}</div>}
        {compat?.prepared && !compat.ready && <div className="err">Not usable: {compat.error || 'verification failed'}</div>}
        {!compat?.prepared && <div className="fhelp">Not built yet. It is built (about a second, 23 MB) automatically before the first NVENC render, or press Prepare now. It holds Remotion's compositor and a <b>copy</b> of the system ffmpeg/ffprobe, so Remotion never touches /usr/bin.</div>}
        {cerr && <div className="err">{cerr}</div>}
      </div>
      </>}
    </div>}

    <div className="grp">
      <div className="grp-t">GPU support check <button className="mini ghost" disabled={busy} onClick={() => check(true)}>{busy ? 'Checking…' : '↻ Check again'}</button></div>
      {err && <div className="err">{err}</div>}
      {!info && !err && <div className="muted small">Checking…</div>}
      {info && <div className="hw">
        {nvidia && <Row ok={info.gpu.found} label={info.gpu.found ? info.gpu.name : 'No NVIDIA GPU found'} detail={info.gpu.found ? `driver ${info.gpu.driver} · ${info.gpu.usedMB ?? '?'} / ${info.gpu.memoryMB ?? '?'} MiB in use` : info.gpu.detail} />}
        {view && <Row ok={view.row.ok} label={view.row.label} detail={view.row.detail} />}
        {nvidia && <Row ok={nv} label="System ffmpeg · NVENC" detail={info.systemFfmpeg.test.state === 'ok' ? `H.264 ${info.systemFfmpeg.nvenc.h264 ? 'yes' : 'no'} · HEVC ${info.systemFfmpeg.nvenc.hevc ? 'yes' : 'no'} · AV1 ${info.systemFfmpeg.nvenc.av1 ? 'yes' : 'no'} — ${info.systemFfmpeg.test.detail}` : info.systemFfmpeg.test.detail} />}
        {nvidia && <Row ok={info.remotionFfmpeg.nvenc} label="Remotion's bundled ffmpeg" detail={info.remotionFfmpeg.nvenc ? 'has NVENC' : `CPU only (${info.remotionFfmpeg.encoders.join(', ') || 'libx264'}), no NVENC`} />}
        {nvidia && <Row ok={info.remotion.nvencSupport} label={`Remotion ${info.remotion.version || '?'} · hardware encoding`} detail={info.remotion.nvencSupport ? 'this version can use NVENC' : 'this version cannot ask for NVENC by itself (newer releases can). The experimental option above works around it with the compatibility folder.'} />}
      </div>}
      {nvidia && <details className="plain"><summary>How to check ffmpeg yourself</summary>
        <div className="muted small">Does your ffmpeg have a GPU encoder?</div>
        <pre className="hw-cmd">ffmpeg -hide_banner -encoders | grep -E "nvenc|vaapi|qsv"</pre>
        <div className="muted small">Does it really work with your driver? (no error and exit 0 = yes)</div>
        <pre className="hw-cmd">{'ffmpeg -f lavfi -i testsrc=duration=2:size=1280x720 -c:v h264_nvenc -f null -'}</pre>
        <div className="muted small">Remotion uses its own ffmpeg:</div>
        <pre className="hw-cmd">cd core &amp;&amp; npx remotion ffmpeg -hide_banner -encoders | grep -E "nvenc|x264"</pre>
        <div className="muted small">Watch the GPU while rendering: <code>nvidia-smi dmon -s u</code> (the “enc” column is the video encoder).</div>
      </details>}
    </div>
  </div>);
}

// ---- Sound effects (per project): the pack agents use when no Sound Pack node chooses one, and whether agents add sounds at all ----
function SfxSettings({ project, updateSettings }) {
  const sfx = useSfx(); const cur = project.settings?.sfx || {}; const noMount = useNoSfxMount(); const savedTags = useAudioTags(); const [tagVal, setTagVal] = useState(savedTags); useEffect(() => setTagVal(savedTags), [savedTags]);
  const set = (patch) => updateSettings({ sfx: { ...cur, ...patch } });
  const commitTags = () => { if (tagVal !== savedTags) setAudioTags(tagVal); }; // applied when you let go: the preview player is rebuilt, so not on every tick
  const glide = useGlide('.sw-pack.on'); const [playing, setPlaying] = useState(''); const stop = useRef(0); useEffect(() => () => clearTimeout(stop.current), []);
  const listen = (id) => { playPack(id); clearTimeout(stop.current); setPlaying(id); stop.current = setTimeout(() => setPlaying(''), 2200); }; // tap → success → complete takes about two seconds
  const pack = cur.pack || DEFAULT_PACK; const groups = [...new Set((sfx?.packs || []).map((p) => p.providerLabel))];
  return (<>
    {!sfx ? <Card><p className="sw-lead">Loading…</p></Card> : !sfx.available ? <Card find="Sound pack"><p className="sw-lead">No sound library found. Run <code>node core/sfx/bake-sensory-ui.mjs</code> (Sensory UI) or <code>npm install uisfx</code> in core/.</p></Card> : <>
      <Card find="Let the agents add sound effects"><Switch title="Let the agents add sound effects" scope="project" checked={cur.agents !== false} onChange={(agents) => set({ agents })} /></Card>
      <Card find="Sound pack" i={1}><div className="sw-name"><b>Default sound pack</b><Scope of="project" /></div>
        <Note>{packLabel(sfx, pack)}. A Sound Pack node on a node (or on Start) overrides it.</Note>
        <div className="sw-packs" role="radiogroup" aria-label="Default sound pack" ref={glide.box}><span className="sw-glide" ref={glide.mark} />
          {groups.map((g) => (<React.Fragment key={g}><h5>{g}</h5>
            {sfx.packs.filter((p) => p.providerLabel === g).map((p) => { const on = pack === p.id; const live = playing === p.id; return (
              <div key={p.id} className={`sw-pack ${on ? 'on' : ''}`} role="radio" aria-checked={on} aria-label={p.label} tabIndex={0} title={p.bestFor} onClick={() => set({ pack: p.id })} onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); set({ pack: p.id }); } }}>
                <button className={`sw-play ${live ? 'live' : ''}`} title="Listen: tap → success → complete" aria-label={`Listen to ${p.label}`} onClick={(e) => { e.stopPropagation(); listen(p.id); }}>{live ? <span className="sw-eq"><i /><i /><i /><i /></span> : <Icon name="play" size={15} />}</button>
                <span className="sw-ptxt"><b>{p.label}</b><small>{p.description}</small></span>{on && <Icon name="check" size={15} />}</div>); })}</React.Fragment>))}
        </div></Card>
    </>}
    <Card find="Audio tags in the preview" i={2}>
      <div className="sw-switch"><span className="sw-name"><b>Audio tags in the preview</b><Scope of="browser" /></span><span className="sw-num">{tagVal}{tagVal === AUDIO_TAGS_DEFAULT && <small>default</small>}</span></div>
      <input className="sw-range" type="range" aria-label="Audio tags in the preview" min={AUDIO_TAGS_MIN} max={AUDIO_TAGS_MAX} step="1" value={tagVal} style={{ '--p': `${((tagVal - AUDIO_TAGS_MIN) / (AUDIO_TAGS_MAX - AUDIO_TAGS_MIN)) * 100}%` }} onChange={(e) => setTagVal(+e.target.value)} onPointerUp={commitTags} onKeyUp={commitTags} onBlur={commitTags} />
      <Note more={<>The player pre-creates that many silent audio elements. A lower number starts the preview a little lighter. {AUDIO_TAGS_MIN} is Remotion's default, {AUDIO_TAGS_DEFAULT} is this app's. Changing it restarts the preview player.</>}>Live preview only: how many sounds the player can play at the same moment. A scene with many sound effects needs a high number, or the preview drops the scene.</Note>
      {tagVal !== AUDIO_TAGS_DEFAULT && <div className="sw-btns"><button onClick={() => { setTagVal(AUDIO_TAGS_DEFAULT); setAudioTags(AUDIO_TAGS_DEFAULT); }}>Reset to {AUDIO_TAGS_DEFAULT}</button></div>}
    </Card>
    <Card find="Disable SFX mounting" i={3}>
      <Switch title="Disable SFX mounting" scope="browser" checked={noMount} onChange={setNoSfxMount} />
      <Note more={<>Turn it on when the preview drops a scene with “Tried to simultaneously mount 129 &lt;Html5Audio /&gt; tags” (the player allows 128 at once, and a scene with a sound on every word or beat exceeds it), or when the preview stutters on a scene with very many effects. Music, voice and the media's own audio keep playing. The final render and the project are not changed, so the effects are still in the exported video. Turn it off to hear them again.</>}>Live preview only: sound effects are not played or mounted in the preview. The exported video still has them.</Note>
    </Card>
    <div className="sw-info">Frame rate, quality, file size, format, render threads and GPU options live in the <b>Render video</b> dialog (toolbar).</div>
  </>);
}

// ---- Voice (ToolBox → VoiceBox) -------------------------------------------------------------------------
function VoiceSettings({ project, updateSettings }) {
  const mode = project.settings?.voice?.mode === 'claude' ? 'claude' : 'direct';
  const set = (m) => updateSettings({ voice: { ...(project.settings?.voice || {}), mode: m } });
  const [ep, setEp] = useState(null); const [status, setStatus] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { api.voiceboxConfig().then(setEp).catch((e) => setStatus(e.message)); }, []);
  const saveTest = async () => {
    setBusy(true); setStatus('');
    try {
      const saved = await api.saveVoiceboxConfig({ host: ep.host, port: ep.port }); setEp((o) => ({ ...o, ...saved }));
      const r = await api.voiceboxProfiles();
      setStatus(r.ok ? `Connected to ${r.url} · ${r.profiles.length} voice profile${r.profiles.length === 1 ? '' : 's'}` : `Saved, but Voicebox is not reachable at ${r.url}: ${r.error}`);
    } catch (e) { setStatus(e.message); } finally { setBusy(false); }
  };
  const glide = useGlide('.sw-opt.on');
  return (<>
    {ep && (<Card find="Voicebox server">
      <div className="sw-name"><b>Voicebox server</b><Scope of="app" /></div>
      <Note more="In Docker use host.docker.internal for a Voicebox on the host.">Where Voicebox runs. Takes effect on the next call (no restart). Defaults: {ep.defaults.host}:{ep.defaults.port}.</Note>
      <div className="sw-fields"><label className="grow">Host<input value={ep.host} placeholder={ep.defaults.host} onChange={(e) => setEp({ ...ep, host: e.target.value })} /></label>
        <label style={{ width: 120 }}>Port<input type="number" min="1" max="65535" value={ep.port} placeholder={String(ep.defaults.port)} onChange={(e) => setEp({ ...ep, port: e.target.value })} /></label></div>
      <div className="sw-btns"><button className="primary" disabled={busy} onClick={saveTest}>{busy ? 'Testing…' : 'Save & test'}</button>
        <button disabled={busy} onClick={() => setEp({ ...ep, host: ep.defaults.host, port: ep.defaults.port })}>Reset to default</button></div>
      {status && <div className={`sw-status ${status.startsWith('Connected') ? 'ok' : 'bad'}`}>{status}</div>}
    </Card>)}
    {!ep && status && <div className="err">{status}</div>}
    <Card find="How speech is made" i={1}>
      <div className="sw-name"><b>How speech is made</b><Scope of="project" /></div>
      <Note>How “Generate Speech in VoiceBox” talks to Voicebox. The audio is imported into your project files either way.</Note>
      <div className="sw-opts" ref={glide.box}><span className="sw-glide" ref={glide.mark} />
        {[['direct', 'plug', 'Direct (default)', 'The backend calls the Voicebox MCP server itself. Deterministic: your exact text, instant, no model tokens.'],
          ['claude', 'bot', 'Through Claude', 'Runs claude -p with the “voicebox” MCP server registered in Claude (claude mcp add …). The tool calls are visible in the Terminal, but it costs a model turn and Claude could in theory alter the text.']].map(([k, icon, t, d]) => (
          <label key={k} className={`sw-opt ${mode === k ? 'on' : ''}`}><input type="radio" name="voice-mode" checked={mode === k} onChange={() => set(k)} /><span className="sw-tile"><Icon name={icon} size={18} /></span><b>{t}</b><small>{d}</small></label>))}</div>
    </Card>
    <Card find="Import the generated audio" i={2}>
      <div className="sw-name"><b>Import the generated audio into</b><Scope of="project" /></div>
      <select aria-label="Import the generated audio into" value={project.settings?.voice?.importTo === 'assets' ? 'assets' : 'videos'} onChange={(e) => updateSettings({ voice: { ...(project.settings?.voice || {}), importTo: e.target.value } })}>
        <option value="videos">Files → Media (default: usable as a node's source and transcribable)</option><option value="assets">Files → Assets (a file the scenes may use)</option></select>
    </Card>
  </>);
}

// ---- Downloaded skill packs ------------------------------------------------------------------------------
// Only packs downloaded from the catalog are listed/updated here; skills you created ("Save result as skill") are never touched.
function SkillPacks() {
  const [d, setD] = useState(null); const [busy, setBusy] = useState(''); const [err, setErr] = useState('');
  const load = () => api.skillSources().then(setD).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  const run = async (key, fn, done) => { setErr(''); setBusy(key); try { const r = await fn(); setD(r); bumpFiles(); done?.(r); } catch (e) { setErr(e.message); } finally { setBusy(''); } };
  const check = () => run('check', api.checkSkillUpdates, (r) => { const n = (r.results || []).filter((x) => x.updateAvailable).length; const bad = (r.results || []).find((x) => x.error);
    toast(bad ? 'Could not check' : n ? `${n} update${n > 1 ? 's' : ''} available` : 'Skills are up to date', bad ? bad.error : n ? 'Press “Update” on the pack.' : 'Nothing newer upstream.', bad ? 'error' : n ? 'info' : 'ok'); });
  const installed = d?.installed || [];
  const when = (t) => (t ? new Date(t).toLocaleString() : '—');
  return (<div className="sw-list" data-find="Skill packs">
    <Card>
      <div className="sw-switch"><span className="sw-name"><b>Skill packs from GitHub</b><Scope of="app" /></span><span className="sw-btns"><button className="primary" disabled={!!busy || !installed.length} onClick={check}><Icon name="refresh" size={14} className={busy === 'check' ? 'sw-spin' : ''} />{busy === 'check' ? 'Checking…' : 'Check for skills update'}</button></span></div>
      <Note more="You never attach them by hand, so they are hidden from Files and the Skill picker. “Check for skills update” only looks at these packs, never at skills you created.">Applied automatically to the agents that use them (Settings → Agents → <i>Always-applied skills</i>).</Note>
    </Card>
    {err && <div className="err pre">{err}</div>}
    {(d?.catalog || []).map((c, i) => { const s = installed.find((x) => x.id === c.id); return (
      <Card key={c.id} i={i + 1} className={`sw-skill ${s ? 'has' : ''}`}>
        <header><span className="sw-tile"><Icon name="puzzle" size={20} /></span><div><b>{c.title}{s?.updateAvailable && <em>Update available</em>}</b><small>{c.repo}</small></div></header>
        <p className="sw-desc">{c.description}</p>
        {s ? (<>
          <dl><div><dt>Skills</dt><dd>{s.entries.length}{s.version ? ` · v${s.version}` : ''}</dd></div><div><dt>Commit</dt><dd><code>{s.sha.slice(0, 7)}</code>{s.updateAvailable && <> → <code>{s.latestSha.slice(0, 7)}</code></>}</dd></div><div><dt>Updated</dt><dd>{when(s.updatedAt)}</dd></div><div><dt>Last checked</dt><dd>{when(s.checkedAt)}</dd></div></dl>
          {s.checkError && <div className="err">{s.checkError}</div>}
          <details className="sw-more"><summary>{s.entries.length} skill{s.entries.length === 1 ? '' : 's'} in this pack</summary><ul>{s.entries.map((e) => <li key={e}>{e}</li>)}</ul>{s.skipped?.length > 0 && <p className="sw-lead">Skipped (name already used by one of your files): {s.skipped.join(', ')}</p>}</details>
          <div className="sw-btns"><button className={s.updateAvailable ? 'primary' : ''} disabled={!!busy} onClick={() => run(`u-${c.id}`, () => api.installSkillSource(c.id), () => toast('Skills updated', c.title))}>{busy === `u-${c.id}` ? 'Updating…' : s.updateAvailable ? 'Update now' : 'Reinstall'}</button>
            <button className="danger" disabled={!!busy} onClick={async () => (await ask(`Remove ${c.title}?`, { ok: 'Remove', danger: true })) && run(`r-${c.id}`, () => api.removeSkillSource(c.id))}>Remove</button></div>
        </>) : <div className="sw-btns"><button className="primary" disabled={!!busy} onClick={() => run(`i-${c.id}`, () => api.installSkillSource(c.id), () => toast('Skills installed', `${c.title} → global skills`))}><Icon name="download" size={14} />{busy === `i-${c.id}` ? 'Downloading…' : 'Install'}</button></div>}
      </Card>); })}
  </div>);
}

// ---- Remote rendering: let other SceneClaw instances render on THIS computer (their "Remote Rendering" box) ------
function RemoteRendering() {
  const [c, setC] = useState(null); const [err, setErr] = useState(''); const [copied, setCopied] = useState(false);
  const load = () => fetch('/api/remote-render').then((x) => x.json()).then(setC).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  const put = async (accept) => { setErr(''); try { const r = await fetch('/api/remote-render', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ accept }) }); const j = await r.json(); if (!r.ok) throw new Error(j.error); setC(j); } catch (e) { setErr(e.message); } };
  if (!c) return <Card><p className="sw-lead">{err || 'Loading…'}</p></Card>;
  const on = !!c.accept.enabled; const state = !on ? 'off' : c.listening ? 'on' : c.error ? 'bad' : 'wait';
  return (<>
    <Card find="Accept remote renders">
      <div className={`sw-link ${state}`} aria-hidden="true"><span className="sw-tile"><Icon name="monitor" size={22} /></span><i /><span className="sw-tile on"><Icon name="film" size={22} /></span><small>Another SceneClaw</small><small>This computer</small></div>
      <Switch title={`Accept remote renders on port ${c.port}`} scope="app" checked={on} onChange={(enabled) => put({ enabled })} />
      <Note more={<>To use another computer for your own renders, open <b>Render video</b> and tick <b>Remote Rendering</b>.</>}>Lets another SceneClaw send its project here as a ZIP and have <b>this</b> computer render it (its media, assets and render settings come in the ZIP), then take the finished video back.</Note>
      {on && <div className={`sw-status ${state === 'on' ? 'ok' : state === 'bad' ? 'bad' : ''}`}>{c.listening ? <span>Listening on port <b>{c.port}</b> on every network interface of this computer. Give the other SceneClaw this computer's address and the token below.</span> : c.error ? `Not listening: ${c.error}` : 'Starting…'}</div>}
    </Card>
    {on && <Card i={1}>
      <div className="sw-name"><b>Access token</b></div>
      <div className="sw-fields mid"><input className="grow mono" readOnly aria-label="Access token" value={c.accept.token} onFocus={(e) => e.target.select()} />
        <button type="button" onClick={async () => { if (!(await copyText(c.accept.token))) return toast('Could not copy the token', 'Select it and copy it by hand.', 'error'); setCopied(true); setTimeout(() => setCopied(false), 1500); }}><Icon name={copied ? 'check' : 'copy'} size={14} />{copied ? 'Copied' : 'Copy'}</button>
        <button type="button" title="Makes the old token stop working" onClick={() => put({ regenerate: true })}><Icon name="refresh" size={14} />New token</button></div>
      <div className="sw-info warn">A remote project can contain code (its generated scenes run while rendering) and is sent without encryption. Only share the token with computers you trust, and use this on a private network or through a VPN / SSH tunnel, never open to the internet.</div>
    </Card>}
    {err && <div className="err">{err}</div>}
  </>);
}
