import React, { useEffect, useState } from 'react';
import Icon from '../Icon.jsx';
import EffortSelect from '../EffortSelect.jsx';
import { Triggers } from './FishSections.jsx';
import { api } from '../../lib/api.js';
import { attachmentsOf, plannerDraft, OPT_PREFIX } from '../../lib/graph.js';

// Action Planner Agent: the first step of a record-first screencast.
//   left    Draft (a text Variable; optional) · Enable Slides (off by default) · Model · Effort
//   bottom  Prompt / Context / Skill: what to show
//   right   plan (a text Variable, for the Virtual Desktop Agent) · with Enable Slides, a slide brief (a text Variable, for the Slide Generation Agent)
const wired = (project, node, key) => project.edges.some((e) => e.target === node.id && e.targetHandle === `${OPT_PREFIX}${key}`);

export default function PlannerSection({ project, node, update, runs, startRun, openRun }) {
  const d = node.data || {}; const [info, setInfo] = useState(null); const [err, setErr] = useState('');
  useEffect(() => { api.toolbox().then((l) => setInfo(l.find((t) => t.id === 'planner'))).catch(() => {}); }, []);
  const models = info?.models || [{ id: 'haiku', label: 'Haiku (fast)' }, { id: 'sonnet', label: 'Sonnet' }, { id: 'opus', label: 'Opus' }];
  const model = models.some((x) => x.id === d.model) ? d.model : info?.defaultModel || 'sonnet';
  const mine = (runs || []).filter((r) => r.node === node.id && r.kind === 'planner'); const live = mine.some((r) => r.status === 'running'); const last = mine[0];
  const told = attachmentsOf(project.nodes, project.edges, node.id).some((n) => (n.type === 'prompt' || n.type === 'context') && String(n.data?.text || '').trim());
  const draft = plannerDraft(project.nodes, project.edges, node);
  const slides = d.enableSlides === true || d.enableSlides === 'true'; const briefWired = project.edges.some((e) => e.source === node.id && e.sourceHandle === 'slides');
  const go = async () => { setErr(''); try { await startRun(node.id, { kind: 'planner', node: node.id, model, effort: d.effort || undefined }); } catch (e) { setErr(e.message); } };
  return (<>
    <div className="field"><label>Name</label>
      <input value={d.title ?? ''} maxLength={60} placeholder="Action Planner Agent" onChange={(e) => update({ title: e.target.value })} onBlur={(e) => { if (!e.target.value.trim()) update({ title: 'Action Planner Agent' }); }} title="Shown on the node in the canvas" /></div>
    <div className="muted small">Researches the topic, checks every claim, and writes the <b>actions</b> to perform{slides ? ', plus a brief for the slides' : ''}. The screen is recorded first; the voiceover is written afterwards from what really happened.</div>
    <div className={draft || told ? 'whx-info' : 'whx-warn'}>{draft ? <>Plans from the draft{told ? ', following the attached instructions' : ''}.</> : told ? <>Plans from the attached nodes.</> : <>Nothing to plan from: wire a draft, or attach a Prompt saying what to show.</>}</div>
    {wired(project, node, 'draft') && <div className="field"><label><span>Draft (from the wired Variable)</span></label>
      <textarea rows={6} value={draft} readOnly placeholder="The wired Variable is empty: planned without a draft" /></div>}
    <label className="check" title="On: ideas are first explained on slides, and a slide brief is output for the Slide Generation Agent. Off: everything happens on the desktop, and the planner is told nothing about slides."><input type="checkbox" checked={slides} disabled={wired(project, node, 'enableSlides')} onChange={(e) => update({ enableSlides: e.target.checked })} /> Enable slides</label>
    {!slides && briefWired && <div className="whx-warn">Slides are off, so no new slide brief is written, but <b>slides</b> is still wired: the Variable keeps its old brief. Turn slides on, or remove the slide steps from the workflow and wire this node’s <b>On Finish</b> to the Virtual Desktop Agent.</div>}
    <div className="row">
      <select value={model} disabled={wired(project, node, 'model')} onChange={(e) => update({ model: e.target.value })} title="Claude model that researches and plans">{models.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select>
      <EffortSelect value={d.effort} disabled={wired(project, node, 'effort')} onChange={(v) => update({ effort: v })} />
      <button className="primary grow" disabled={live || !(draft || told)} onClick={go}>{live ? 'Researching and planning…' : <><Icon name="pen" /> Plan</>}</button>
    </div>
    {err && <div className="err">{err}</div>}
    {last?.status === 'failed' && <div className="whx-bad">{last.error || 'The last run failed.'}</div>}
    {last && <div className="chips"><a className="chip-run" onClick={() => openRun(last.id)}>Action plan · {last.status}</a></div>}
    <div className="field"><label><span>Action plan</span></label><textarea rows={12} readOnly value={d.result || ''} placeholder="Not planned yet." /></div>
    <div className="muted small">Wire the <b>plan</b> Variable to the Virtual Desktop Agent’s <b>action plan</b>{slides && <>, and the <b>slides</b> Variable to the Slide Generation Agent’s <b>task</b></>}.</div>
    <Triggers project={project} node={node} />
  </>);
}
