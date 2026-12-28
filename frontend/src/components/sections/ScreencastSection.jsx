import React, { useEffect, useState } from 'react';
import Icon from '../Icon.jsx';
import EffortSelect from '../EffortSelect.jsx';
import { Triggers } from './FishSections.jsx';
import { api } from '../../lib/api.js';
import { attachmentsOf, wiredText, OPT_PREFIX } from '../../lib/graph.js';

// Screencast Scripting Agent: a draft script and/or instructions -> a fact-checked voiceover that can be performed on screen.
//   left    Recorded actions (record first: then the script is written from the recording and no draft is used) · Script (a text Variable, or typed here) · Model · Effort
//   bottom  Prompt / Context / Transcript / Skill: what to show and say
//   right   script (a text Variable, for the voice) · links & code (the cue sheet: what the voice leaves out, for the Virtual Desktop Agent)
const wired = (project, node, key) => project.edges.some((e) => e.target === node.id && e.targetHandle === `${OPT_PREFIX}${key}`);
const targets = (project, node, handle = 'output') => project.edges.filter((e) => e.source === node.id && e.sourceHandle === handle).map((e) => project.nodes.find((n) => n.id === e.target)).filter(Boolean);

export default function ScreencastSection({ project, node, update, runs, startRun, openRun }) {
  const d = node.data || {}; const [info, setInfo] = useState(null); const [err, setErr] = useState('');
  useEffect(() => { api.toolbox().then((l) => setInfo(l.find((t) => t.id === 'screencast'))).catch(() => {}); }, []);
  const models = info?.models || [{ id: 'haiku', label: 'Haiku (fast)' }, { id: 'sonnet', label: 'Sonnet' }, { id: 'opus', label: 'Opus' }];
  const model = models.some((x) => x.id === d.model) ? d.model : info?.defaultModel || 'sonnet';
  const mine = (runs || []).filter((r) => r.node === node.id && r.kind === 'screencast'); const live = mine.some((r) => r.status === 'running'); const last = mine[0];
  const told = attachmentsOf(project.nodes, project.edges, node.id).some((n) => (n.type === 'prompt' || n.type === 'context') && String(n.data?.text || '').trim());
  const filmed = wired(project, node, 'done'); const log = wiredText(project.nodes, project.edges, node, 'done');
  const draft = !filmed && !!d.script?.trim(); const out = targets(project, node); const cueVars = targets(project, node, 'cues');
  const go = async () => { setErr(''); try { await startRun(node.id, { kind: 'screencast', node: node.id, model, effort: d.effort || undefined }); } catch (e) { setErr(e.message); } };
  return (<>
    <div className="field"><label>Name</label>
      <input value={d.title ?? ''} maxLength={60} placeholder="Screencast Scripting Agent" onChange={(e) => update({ title: e.target.value })} onBlur={(e) => { if (!e.target.value.trim()) update({ title: 'Screencast Scripting Agent' }); }} title="Shown on the node in the canvas" /></div>
    <div className="muted small">{filmed ? <>Writes the voiceover of a screen that is <b>already recorded</b>, the way a person tells it: from what was done, what came of it, the official sources, and your Prompt. No draft script is used.</> : <>Writes a voiceover that can be <b>performed on screen</b>: each step says what is opened, clicked or typed. Every claim is <b>checked online</b> (it searches and reads the pages) before it goes in; what it cannot confirm is left out.</>}</div>
    {filmed ? <div className={log ? 'whx-info' : 'whx-warn'}>{log ? <>Writes from the recording{told ? ', following the attached instructions' : ''}. <b>Screen plan</b> gives the timed actions for Action Sync.</> : <>There is no recording yet: run the Virtual Desktop Agent first.</>}</div>
      : <div className={draft || told ? 'whx-info' : 'whx-warn'}>{draft ? <>Checks the draft script{told ? ', following the attached instructions' : ''}.</> : told ? <>Writes from the attached nodes.</> : <>Nothing to write from: wire or type a draft script, or attach a Prompt saying what to show.</>}</div>}
    {!filmed && <div className="field"><label><span>Draft script{wired(project, node, 'script') ? ' (from the wired Variable)' : ''}</span></label>
      <textarea rows={6} value={d.script || ''} readOnly={wired(project, node, 'script')} placeholder="Optional: a script of yours to verify and make recordable" onChange={(e) => update({ script: e.target.value })} /></div>}
    {filmed && <div className="field"><label><span>Recorded actions (from the wired Variable)</span></label><textarea rows={6} value={log} readOnly placeholder="Not recorded yet." /></div>}
    <div className="row">
      <select value={model} disabled={wired(project, node, 'model')} onChange={(e) => update({ model: e.target.value })} title="Claude model that checks and writes">{models.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select>
      <EffortSelect value={d.effort} disabled={wired(project, node, 'effort')} onChange={(v) => update({ effort: v })} />
      <button className="primary grow" disabled={live || !(filmed ? log : draft || told)} onClick={go}>{live ? 'Checking and writing…' : <><Icon name="pen" /> Write</>}</button>
    </div>
    {err && <div className="err">{err}</div>}
    {last?.status === 'failed' && <div className="whx-bad">{last.error || 'The last run failed.'}</div>}
    {last && <div className="chips"><a className="chip-run" onClick={() => openRun(last.id)}>Screencast script · {last.status}</a></div>}
    {d.claims ? <div className="whx-info">{d.claims} claims checked: {d.changed} corrected, {d.removed} removed.</div> : null}
    <div className="field"><label><span>Checked script</span></label><textarea rows={8} readOnly value={d.result || ''} placeholder="Not written yet." /></div>
    {d.sheet && <div className="field"><label><span>Screen plan (not read out)</span></label><textarea rows={8} readOnly value={d.sheet} /></div>}
    {d.sheet && <div className="muted small">{cueVars.length ? <>Goes into: {cueVars.map((n) => n.data?.title || 'Variable').join(', ')}.</> : <>Nothing is wired to <b>screen plan</b>.</>} Wire that Variable to the Virtual Desktop Agent’s <b>screen plan</b>, so it follows it.</div>}
    {d.report && <div className="field"><label><span>Fact check, with sources</span></label><textarea rows={8} readOnly value={d.report} /></div>}
    <div className="muted small">{out.length ? <>Script goes into: {out.map((n) => n.data?.title || 'Variable').join(', ')}.</> : <>Nothing is wired to <b>script</b>: a Variable is made for it.</>} Voice it, then wire the speech’s word-level transcript to the Virtual Desktop Agent’s <b>transcript</b> input.</div>
    <Triggers project={project} node={node} />
  </>);
}
