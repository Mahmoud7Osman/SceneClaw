import React, { useEffect, useState } from 'react';
import Icon from '../Icon.jsx';
import EffortSelect from '../EffortSelect.jsx';
import { api, mediaUrl } from '../../lib/api.js';
import { OPT_PREFIX } from '../../lib/graph.js';

// The Slide Generation Agent.
//   left    Task (a text Variable, or typed here) · Model · Effort
//   bottom  Prompt node(s) = general instructions; also Context, Skill and Assets (pictures for the slides)
//   right   the finished deck, one file, in an Assets node
const wired = (project, node, key) => project.edges.some((e) => e.target === node.id && e.targetHandle === `${OPT_PREFIX}${key}`);
export default function SlideGenSection({ project, node, update, runs, startRun, openRun }) {
  const d = node.data || {}; const [info, setInfo] = useState(null); const [err, setErr] = useState('');
  useEffect(() => { api.toolbox().then((l) => setInfo(l.find((t) => t.id === 'slidegen'))).catch(() => {}); }, []);
  const models = info?.models || [{ id: 'haiku', label: 'Haiku (fast)' }, { id: 'sonnet', label: 'Sonnet' }, { id: 'opus', label: 'Opus' }];
  const model = models.some((x) => x.id === d.model) ? d.model : info?.defaultModel || 'sonnet';
  const mine = (runs || []).filter((r) => r.node === node.id && r.kind === 'slidegen'); const live = mine.some((r) => r.status === 'running'); const last = mine[0];
  const taskWired = wired(project, node, 'task'); const task = d.task || '';
  const prompted = project.edges.some((e) => e.target === node.id && !e.targetHandle && ['prompt', 'context'].includes(project.nodes.find((n) => n.id === e.source)?.type));
  const go = async () => { setErr(''); try { await startRun(node.id, { kind: 'slidegen', node: node.id, model, effort: d.effort || undefined }); } catch (e) { setErr(e.message); } };
  return (<>
    <div className="field"><label>Name</label>
      <input value={d.title ?? ''} maxLength={60} placeholder="Slide Generation Agent" onChange={(e) => update({ title: e.target.value })} onBlur={(e) => { if (!e.target.value.trim()) update({ title: 'Slide Generation Agent' }); }} title="Shown on the node in the canvas" /></div>
    <div className="muted small"><b>Task</b> (left) is what this deck is about. A <b>Prompt</b> node below is for general instructions (look, length, audience). Attach <b>Assets</b> for pictures to put on slides.</div>
    <div className="field"><label><span>Task</span></label>
      <textarea rows={4} value={task} readOnly={taskWired} placeholder={taskWired ? 'Comes from the Variable wired to its Task input.' : 'What the slides should explain (or wire a text Variable to Task)…'} onChange={(e) => update({ task: e.target.value })} /></div>
    <div className="row">
      <select value={model} disabled={wired(project, node, 'model')} onChange={(e) => update({ model: e.target.value })} title="Model">{models.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select>
      <EffortSelect value={d.effort} disabled={wired(project, node, 'effort')} onChange={(v) => update({ effort: v })} />
      <button className="primary grow" disabled={live || (!task.trim() && !prompted)} onClick={go}>{live ? 'Working…' : <><Icon name="grid" /> {d.deck ? 'Revise / remake the deck' : 'Make the deck'}</>}</button>
    </div>
    {d.deck && <div className="whx-info">{d.deckTitle || 'Deck'} · {d.slides} slides · <a href={`${mediaUrl(project.id, d.deck)}?v=${encodeURIComponent(d.version || '')}`} target="_blank" rel="noreferrer">open it</a> <span className="muted">({d.deck})</span></div>}
    <div className="muted small">To change it, edit the Task or the Prompt and run again: the agent revises the deck it made. To look through it here, wire the Assets node's <b>give</b> port to a <b>Preview Screen</b>.</div>
    {err && <div className="err">{err}</div>}
    {last && <div className="chips"><a className="chip-run" onClick={() => openRun(last.id)}>Slides · {last.status}</a></div>}
  </>);
}
