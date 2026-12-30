// What SceneClaw Arena (arena.js) builds its city from: the canvas of the project its Web Interface belongs to. Names, places, wires and which nodes are working,
// never what is written in a node: texts, files, pictures and the chat reach the game only through the page's own outputs, with the page's own limits.
import crypto from 'node:crypto';
import { isMain, isTool, isAttachment, nodeTitle, webIO } from './graph.js';
import { resolveOutputs } from './weboutputs.js';
import { nodeRuns } from './progressgraph.js';

const MOST = 400, ENGINES = ['manim', 'three', 'hyperframes'], cut = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s), num = (v, d) => (Number.isFinite(+v) ? +v : d);
const PLAIN = { finish: 'On Finish', fail: 'On Fail', true: 'True', false: 'False', next: 'Next', do: 'Do', evaluate: 'Evaluate', give: 'Give', value: 'Value', view: 'View', live: 'Live', trigger: 'Trigger', input: 'Input', output: 'Output', preview: 'Preview', render: 'Render' };
const portName = (h) => { const s = String(h || ''); if (/^(out|show):/.test(s) || !s) return ''; if (PLAIN[s]) return PLAIN[s]; const t = s.replace(/^(opt|in|out|trigger|ck-preview|ck-render)[:-]/, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[:_-]+/g, ' ').trim().toLowerCase(); return /\d{4,}|^[a-z0-9]{12,}$/.test(t) ? '' : t && cut(t[0].toUpperCase() + t.slice(1), 18); };

export function cityOf(project, web) {
  const kept = project.nodes.filter((n) => isMain(n) || isTool(n) || isAttachment(n)).sort((a, b) => isAttachment(a) - isAttachment(b)).slice(0, MOST), ids = new Set(kept.map((n) => n.id)), ports = new Map(kept.map((n) => [n.id, new Set()])), ins = new Map(kept.map((n) => [n.id, new Set()]));
  const io = webIO(web.data).outputs, wires = [], seen = new Set();
  for (const e of project.edges || []) {
    if (!ids.has(e.source) || !ids.has(e.target) || e.source === e.target) continue;
    for (const [id, h] of [[e.target, e.targetHandle], [e.source, e.sourceHandle]]) { const n = portName(h) || (String(h || '').startsWith('show:') && id === web.id ? cut(String(io.find((o) => o.id === h.slice(5))?.name || ''), 18) : ''); if (n) { ports.get(id).add(n); if (id === e.target) ins.get(id).add(n); } }
    const k = `${e.source}|${e.target}`; if (!seen.has(k)) { seen.add(k); wires.push([e.source, e.target]); }
  }
  const nodes = kept.map((n) => ({ id: n.id, type: n.type === 'video' && ENGINES.includes(n.data?.engine) ? n.data.engine : n.type, title: cut(String(n.type === 'webapp' ? n.data?.appName || nodeTitle(n) : nodeTitle(n)).trim() || n.type, 60), x: num(n.position?.x, 0), y: num(n.position?.y, 0), sub: isAttachment(n), ports: [...ports.get(n.id)].slice(0, 4), ins: [...ins.get(n.id)].slice(0, 6) }));
  // which tower carries which output of this page: the node that is wired to it, and for an agent's screen the agent as well
  const shows = resolveOutputs(project, web, { values: false }).filter((o) => o.kind !== 'none').map((o) => { const e = project.edges.find((x) => x.target === web.id && x.targetHandle === `show:${o.id}`); return { out: o.id, node: e?.source, agent: o.from }; });
  const body = { name: String(project.name || ''), nodes, wires, shows }; return { ok: true, ...body, stamp: crypto.createHash('sha1').update(JSON.stringify(body)).digest('hex').slice(0, 12), ...workOf(project) };
}
export const workOf = (project) => ({ work: nodeRuns(project.id, project.nodes.find((n) => n.type === 'start')?.id) }); // { node: 'running' | 'failed' | 'stopped' | 'done' }
