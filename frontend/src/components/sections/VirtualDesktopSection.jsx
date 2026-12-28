import React, { useEffect, useState } from 'react';
import Icon from '../Icon.jsx';
import EffortSelect from '../EffortSelect.jsx';
import { Triggers } from './FishSections.jsx';
import DockApps from './DockApps.jsx';
import DeskChat from '../DeskChat.jsx';
import { api, mediaUrl } from '../../lib/api.js';
import { bumpFiles } from '../../lib/hooks.js';
import { attachmentsOf, OPT_PREFIX, isDeckFile, isDriven, waitRules, wiredText } from '../../lib/graph.js';

// The Virtual Desktop Agent: works a browser on a private virtual screen, records it and notes when each action happened. With the narration's
// word-level Transcript wired in, it does what the narration says, word for word; with an action plan wired, it performs that; otherwise you
// tell it what to do in the chat (its Prompt's task, if any, comes first). It makes no sound.
//   left    transcript (the narration) · Media name · Model · Effort
//   bottom  Prompt node = what to do on screen / extra instructions (+ Context / Assets / Skill)
//   right   recording (a Media node) · actions (a text Variable: what was done, and when in the video)
const wired = (project, node, key) => project.edges.some((e) => e.target === node.id && e.targetHandle === `${OPT_PREFIX}${key}`);
const targets = (project, node, handle) => project.edges.filter((e) => e.source === node.id && e.sourceHandle === handle).map((e) => project.nodes.find((n) => n.id === e.target)).filter(Boolean);

// how the prompt will look. Written like name@name:PWD$ it is coloured (the backend's rule: vdesktop/desktop.js COLOUR_PROMPT)
function PromptPreview({ value }) {
  const text = String(value || ''); const who = text.trim().match(/^([\w.-]+@[\w.-]+):PWD\$$/)?.[1];
  if (!text.trim()) return <div className="muted small">Empty: the shell’s usual prompt. Write it like <b>name@name:PWD$</b> to have it coloured.</div>;
  return (<>
    <div className="ps1-preview">{who ? <><span className="ps1-who">{who}</span>:<span className="ps1-dir">~/project</span>$ </> : <>{text} </>}<span className="ps1-cursor" /></div>
    {!who && <div className="muted small">Shown as written, without colours. For colours it must be exactly <b>name@name:PWD$</b> (letters, digits, <code>. _ -</code> in the names).</div>}
  </>);
}

// Machines (backend vdesktop/machines.js): saved desktops a recording starts from. A backend that has none yet (not restarted since) shows nothing.
function MachinePicker({ machines, reload, value, pick, locked, fromWire, open }) {
  const [adding, setAdding] = useState(null); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const chosen = machines.find((m) => m.id === value);
  const act = async (fn) => { setErr(''); setBusy(true); try { await fn(); await reload(); bumpFiles(); /* a choice Variable's list of machines */ } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  const create = () => act(async () => { const r = await api.machineCreate(adding); if (!fromWire) pick(r.machine.id); setAdding(null); });
  const rename = () => { const name = prompt('New name of the machine', chosen.name); if (name?.trim()) act(() => api.machineRename(chosen.id, name)); };
  const remove = () => { if (confirm(`Delete the machine “${chosen.name}”, with everything installed and signed in on it?`)) act(async () => { await api.machineDelete(chosen.id); if (!fromWire) pick(''); }); };
  return (<>
    <div className="field"><label><span>Machine{fromWire ? ' (from the wired Variable)' : ''}</span></label>
      <div className="row">
        <select className="grow" value={value} disabled={locked || fromWire} onChange={(e) => pick(e.target.value)} title="The desktop each recording starts from">
          <option value="">Clean: nothing installed or signed in</option>
          {machines.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          {value && !chosen && <option value={value}>(a machine that is not here)</option>}
        </select>
        <button className="mini" disabled={locked} onClick={() => { setErr(''); setAdding({ name: '', from: 'blank' }); }}><Icon name="plus" /> New</button>
      </div></div>
    {adding && (<>
      <div className="field"><label>Name of the new machine</label>
        <input autoFocus value={adding.name} maxLength={60} placeholder="e.g. Claude Code set up" onChange={(e) => setAdding({ ...adding, name: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter' && adding.name.trim() && !busy) create(); }} /></div>
      <div className="field"><label>Start from</label>
        <select value={adding.from} onChange={(e) => setAdding({ ...adding, from: e.target.value })}>
          <option value="blank">An empty desktop</option>
          <option value="computer">This computer’s VS Code and git settings</option>
          {machines.map((m) => <option key={m.id} value={m.id}>A copy of “{m.name}”</option>)}
        </select></div>
      {adding.from === 'computer' && <span className="fhelp">Copies your VS Code settings, shortcuts, snippets and extensions, and your git settings. Not VS Code’s sign-ins. What is in them can show up in a video.</span>}
      <div className="row"><button className="primary grow" disabled={!adding.name.trim() || busy} onClick={create}>{busy ? 'Creating…' : 'Create'}</button><button className="ghost mini" disabled={busy} onClick={() => setAdding(null)}>Cancel</button></div>
    </>)}
    {chosen && !adding && <div className="row">
      <button className="ghost mini" disabled={locked || busy} onClick={rename}><Icon name="edit" /> Rename</button>
      <button className="ghost mini" disabled={locked || busy} onClick={remove}><Icon name="trash" /> Delete</button></div>}
    {chosen && !adding && <DockApps key={chosen.id} machine={chosen} reload={reload} locked={locked} open={open} />}
    <span className="fhelp">{chosen ? <>Set it up with <b>Open Desktop</b>: install what you need and sign in, then press <b>Save & close</b>. Each recording starts from a copy, which is thrown away.</> : 'Every recording starts empty. Make a machine to keep extensions, settings and sign-ins, and to add apps to the dock.'}</span>
    {err && <div className="err">{err}</div>}
  </>);
}

export default function VirtualDesktopSection({ project, node, update, runs, startRun, openRun }) {
  const d = node.data || {}; const [info, setInfo] = useState(null); const [err, setErr] = useState('');
  const [profile, setProfile] = useState(null); const [url, setUrl] = useState('');
  const [machines, setMachines] = useState(null); const machine = d.machine || ''; const [saving, setSaving] = useState(false);
  const check = () => api.vdesktopProfile(project.id, node.id, machine).then(setProfile).catch(() => setProfile(null));
  const reloadMachines = () => api.machines().then((r) => setMachines(r.machines)).catch(() => setMachines(null));
  useEffect(() => { reloadMachines(); }, [node.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { api.toolbox().then((l) => setInfo(l.find((t) => t.id === 'vdesktop'))).catch(() => {}); }, []);
  useEffect(() => { check(); const t = setInterval(check, 4000); return () => clearInterval(t); }, [project.id, node.id, machine]); // eslint-disable-line react-hooks/exhaustive-deps
  const models = info?.models || [{ id: 'haiku', label: 'Haiku (fast)' }, { id: 'sonnet', label: 'Sonnet' }, { id: 'opus', label: 'Opus' }];
  const model = models.some((x) => x.id === d.model) ? d.model : info?.defaultModel || 'sonnet';
  const mine = (runs || []).filter((r) => r.node === node.id && r.kind === 'vdesktop'); const live = mine.some((r) => r.status === 'running'); const last = mine[0];
  const atts = attachmentsOf(project.nodes, project.edges, node.id);
  const told = atts.some((n) => (n.type === 'prompt' || n.type === 'context') && String(n.data?.text || '').trim());
  const feed = project.edges.find((e) => e.target === node.id && e.targetHandle === 'in:transcript' && e.sourceHandle === 'give');
  const narration = feed && project.nodes.find((n) => n.id === feed.source && n.type === 'transcript');
  const driven = isDriven(project.edges, node); const rules = waitRules(project.edges, node); const planText = wiredText(project.nodes, project.edges, node, 'plan');
  const ready = narration ? !!narration.data?.file : driven || !!planText;
  const media = targets(project, node, 'output'); const vars = targets(project, node, 'actions');
  const act = async (fn) => { setErr(''); try { await fn(); await check(); } catch (e) { setErr(e.message); } };
  const desktop = profile?.desktop; const viewer = `/vnc/?${new URLSearchParams({ project: project.id, node: node.id, ...(machines && { machine }) })}`;
  const slideWire = project.edges.find((e) => e.target === node.id && e.targetHandle === 'in:slides' && e.sourceHandle === 'give');
  const deck = slideWire && (project.nodes.find((n) => n.id === slideWire.source && n.type === 'assets')?.data?.files || []).find(isDeckFile);
  const wall = project.edges.find((e) => e.target === node.id && e.targetHandle === 'in:wallpaper' && e.sourceHandle === 'give');
  const picture = wall && (project.nodes.find((n) => n.id === wall.source && n.type === 'assets')?.data?.files || []).find((f) => /\.(png|jpe?g|gif|webp|bmp)$/i.test(f));
  // without a screen of its own (a container), the backend opens the sign-in page on your virtual desktop: show it. The tab is opened on the click
  // itself, or the browser would block it as a pop-up.
  const signIn = () => {
    const tab = window.open('', '_blank');
    act(async () => { try { const r = await api.vdesktopSignIn(project.id, url.trim()); if (r.view && tab) tab.location = r.view; else tab?.close(); } catch (e) { tab?.close(); throw e; } });
  };
  const go = () => act(() => startRun(node.id, { kind: 'vdesktop', node: node.id, model, effort: d.effort || undefined }));
  return (<>
    <div className="field"><label>Name</label>
      <input value={d.title ?? ''} maxLength={60} placeholder="Virtual Desktop Agent" onChange={(e) => update({ title: e.target.value })} onBlur={(e) => { if (!e.target.value.trim()) update({ title: 'Virtual Desktop Agent' }); }} title="Shown on the node in the canvas" /></div>
    <div className="muted small">Claude works in a browser on a <b>private virtual screen</b> (your own screen, mouse and browser are not touched), records it, cuts out its thinking time and notes when each action happened. It can search and read the web, and read and write files in its own folder on that screen (nowhere else). Wire the narration’s word-level Transcript to <b>transcript</b> and it does <b>what is said, word for word</b>. The video has <b>no sound</b>: <b>Action Sync</b> lines it up with the speech.</div>
    <div className={ready ? 'whx-info' : 'whx-warn'}>{narration ? (ready ? <>Follows the narration in <b>{narration.data.file}</b>{told ? ' and the attached instructions' : ''}.</> : <>The Transcript on “transcript” has no file yet: make the speech first.</>) : driven ? <>You drive it: press <b>Record</b>, then tell it in the chat what to do{told ? '. It does the task of the attached node first' : ''}. Press <b>Finish</b> in the chat to end the recording.</> : ready ? <>Performs the wired action plan.</> : <>The Variable wired to “action plan” is empty: run the Action Planner first, or remove that wire to drive the agent from the chat.</>}</div>
    {!live && <>
      <label className="check" title={driven ? 'Always on: no action plan is wired, so you drive the agent from the chat' : 'On: when its work is done the agent waits for what you write in the chat, until you press Finish. Off: it finishes by itself.'}><input type="checkbox" checked={rules.hold} disabled={!!rules.holdLocked} onChange={(e) => update({ keepWaiting: e.target.checked })} /> Keep the agent waiting for me{driven ? ' (always on without an action planner)' : ''}</label>
      {rules.hold && <label className="check" title="On: while it waits for you, it is sent a screenshot when the screen changes. Off: it is sent nothing until you write."><input type="checkbox" checked={rules.aware} disabled={!!rules.awareLocked} onChange={(e) => update({ stayAware: e.target.checked })} /> Keep agent aware during inactivity (costs more tokens)</label>}
    </>}
    {live && <a className="btnlink" href={`/vnc/watch?${new URLSearchParams({ project: project.id, node: node.id, chat: 1 })}`} target="_blank" rel="noreferrer"><Icon name="monitor" /> Watch large, with the chat</a>}
    <DeskChat projectId={project.id} node={node.id} live={live} />
    {slideWire && <div className={deck ? 'whx-info' : 'whx-warn'}>{deck ? <>Presents <b>{deck.split('/').pop()}</b> while it explains.</> : <>The Assets node on “slides” holds no slide deck yet.</>}</div>}
    <div className="grp">
      <div className="grp-t">The desktop</div>
      {machines && <MachinePicker machines={machines} reload={reloadMachines} value={machine} pick={(id) => update({ machine: id })} locked={live || saving} fromWire={wired(project, node, 'machine')} open={!!desktop?.open} />}
      <div className={wall && !picture ? 'whx-warn' : 'muted small'}>{picture ? <>Wallpaper: <b>{picture.split('/').pop()}</b>. The recorder’s windows leave a margin around them, so it shows.</> : wall ? <>The Assets node on “wallpaper” holds no picture (png, jpg, gif, webp or bmp).</> : <>Wallpaper: wire an <b>Assets</b> node holding a picture to <b>wallpaper</b>.</>}</div>
      <div className="field"><label><span>Terminal prompt{wired(project, node, 'ps1') ? ' (from the wired Variable)' : ''}</span></label>
        <input value={d.ps1 || ''} maxLength={120} readOnly={wired(project, node, 'ps1')} placeholder="name@name:PWD$" spellCheck={false} onChange={(e) => update({ ps1: e.target.value })}
          title="The prompt of the terminals in the recording (the Terminal app and VS Code’s). Written like name@name:PWD$ it is coloured; anything else is shown as written" /></div>
      <PromptPreview value={d.ps1} />
      {desktop?.feh === false && <div className="whx-warn">No wallpaper can be drawn (the background stays black or plain): install <b>feh</b> on the machine running the backend, then press Open Desktop again.</div>}
      {desktop?.missing.length
        ? <span className="fhelp">To see and use the virtual desktop here, install {desktop.missing.join(', ')} on the machine running the backend.</span>
        : <>
          <div className="row">
            <a className="btnlink grow" href={viewer} target="_blank" rel="noreferrer"><Icon name="globe" /> Open Desktop</a>
            {(desktop?.open || saving) && <button className="ghost mini" disabled={saving} title={machine ? 'Saves what you installed and signed in to on the machine, and shuts its desktop down' : 'Shuts your desktop down, with the programs open on it'} onClick={() => { setSaving(true); act(() => api.vdesktopClose(project.id, node.id, machine)).finally(() => setSaving(false)); }}><Icon name={machine ? 'check' : 'x'} /> {saving ? (machine ? 'Saving…' : 'Closing…') : machine ? 'Save & close' : 'Close desktop'}</button>}
          </div>
          <span className="fhelp">{desktop?.live || live ? 'It is recording: you see that screen, view only (noVNC’s settings can switch that; what you then do is filmed).' : machine ? 'The machine’s desktop, in a new tab. What you install and sign in to there is saved when it closes (Save & close, or two hours with nobody looking).' : <>Your own virtual desktop, in a new tab: a browser with this project’s sign-ins{desktop?.apps?.length ? <>, {desktop.apps.map((a) => ({ terminal: 'a terminal', obs: 'OBS' }[a] || a)).join(' and ')}</> : ''} (from the dock, or a right click on the background).</>}</span>
        </>}
    </div>
    <div className="grp">
      <div className="grp-t">Sites that need a login</div>
      {machine ? <span className="fhelp">Sign-ins come with the machine: open its desktop, sign in there in the browser, then Save & close.</span> : <>
      <label className="row small" title="The recording browser opens the profile you signed in with, instead of an empty one"><input type="checkbox" checked={!!d.signedIn} onChange={(e) => update({ signedIn: e.target.checked })} /> Record in a signed-in browser</label>
      {d.signedIn && <>
        <div className="row">
          <input className="grow" value={url} placeholder="https://… (the site's sign-in page)" onChange={(e) => setUrl(e.target.value)} />
          <button className="mini" disabled={!url.trim() || live} onClick={signIn}><Icon name="globe" /> Sign in</button></div>
        <div className={profile?.saved && !profile.open ? 'whx-info' : 'whx-warn'}>{profile?.open ? 'The browser is open: sign in there, then close the whole window.' : profile?.saved ? 'A browser profile is saved for this project. If a recording still meets a login form, press Sign in again.' : 'Not signed in yet: press Sign in.'}</div>
        {profile?.saved && !profile.open && <button className="ghost mini" onClick={() => act(() => api.vdesktopForget(project.id))}><Icon name="trash" /> Forget this sign-in</button>}
        <span className="fhelp">You type the password yourself, in a normal window (without a screen on the backend’s machine: on the virtual desktop, in a new tab): Claude never sees it. The sign-in is kept on that machine, outside the project.</span>
      </>}
      </>}
    </div>
    {wired(project, node, 'plan') && <div className="field"><label><span>Action plan (record first) (from the wired Variable)</span></label>
      <textarea rows={8} value={planText} readOnly title="From an Action Planner Agent. With no narration Transcript wired, the recorder performs this plan and reports what it did and saw; the voiceover is written afterwards" /></div>}
    <div className="field"><label><span>Screen plan{wired(project, node, 'cues') ? ' (from the wired Variable)' : ''}</span></label>
      <textarea rows={d.cues ? 8 : 2} value={d.cues || ''} readOnly={wired(project, node, 'cues')} placeholder="Optional: what is on screen during each phrase. Wire the Screencast Scripting Agent’s “screen plan”" onChange={(e) => update({ cues: e.target.value })}
        title={'A shot says what happens from the words “say” to the words “until”. Each link is opened and each code block typed exactly as written here:\n\n### shot\nsay: "first words"\nuntil: "last words"\ndo: scroll to the table\n\n### link · Claude docs\nsay: \"words of the narration\"\nhttps://…\n\n### code · cart.py\nsay: \"words of the narration\"\n```\nthe code\n```'} /></div>
    <div className="field"><label>Name of the video</label>
      <input value={d.mediaName || ''} maxLength={120} readOnly={wired(project, node, 'mediaName')} placeholder="Empty = the title the agent gives it" onChange={(e) => update({ mediaName: e.target.value })} title="Saved in Files → Media. An existing file is never overwritten: a number is added" /></div>
    <div className="row">
      <select value={model} disabled={wired(project, node, 'model')} onChange={(e) => update({ model: e.target.value })} title="Claude model that works the desktop">{models.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select>
      <EffortSelect value={d.effort} disabled={wired(project, node, 'effort')} onChange={(v) => update({ effort: v })} />
      <button className="primary grow" disabled={live || !ready} onClick={go}>{live ? 'Recording…' : <><Icon name="record" /> Record</>}</button>
    </div>
    {err && <div className="err">{err}</div>}
    {last?.status === 'failed' && <div className="whx-bad">{last.error || 'The last run failed.'}</div>}
    {last && <div className="chips"><a className="chip-run" onClick={() => openRun(last.id)}>Virtual desktop · {last.status}</a></div>}
    {d.video && <video className="video" controls preload="metadata" src={mediaUrl(project.id, d.video)} />}
    <div className="field"><label><span>Actions in the last recording</span></label><textarea rows={8} readOnly value={d.result || ''} placeholder="Not recorded yet." /></div>
    <div className="muted small">{media.length ? <>Recording goes into: {media.map((n) => n.data?.title || n.data?.file || 'Media').join(', ')}.</> : <>Nothing is wired to <b>recording</b>: a Media node is made for it.</>} {vars.length ? <>Actions go into: {vars.map((n) => n.data?.title || 'Variable').join(', ')}.</> : <>Nothing is wired to <b>actions</b>: a Variable is made for them.</>}</div>
    <Triggers project={project} node={node} />
  </>);
}
