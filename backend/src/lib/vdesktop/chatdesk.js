// The chat with a Virtual Desktop Agent as its two doors use it: the editor (routes/vdesktop.js) and a Web Interface whose I/O allows it (lib/webapp.js).
// body: text = a message, now = also stop the movement under way · finish = the Finish button · hold / aware = the node's switches: saved on the node,
// and they count for the recording that is running.
import { getProject } from '../storage.js';
import { waitRules } from '../graph.js';
import { mutate } from '../engine.js';
import { say, readChat, finishChat, setRule } from './chat.js';

const RULES = { hold: 'keepWaiting', aware: 'stayAware' };
const fail = (status, message) => Object.assign(new Error(message), { status });
const recorder = (id, node) => { const p = getProject(id); const n = p.nodes.find((x) => x.id === node && x.type === 'vdesktop'); return n && { p, n }; };
export const chatOf = (id, node) => readChat(id, node, () => { const x = recorder(id, node); return x ? waitRules(x.p, x.n) : {}; });
export function writeChat(id, node, body) {
  const b = body || {};
  for (const [key, field] of Object.entries(RULES)) {
    if (typeof b[key] !== 'boolean') continue;
    const x = recorder(id, node); if (!x) throw fail(404, 'That Virtual Desktop Agent is not in this project.');
    if (waitRules(x.p, x.n)[`${key}Locked`]) throw fail(409, 'This switch is set by the workflow.');
    setRule(id, node, key, b[key]);
    mutate(id, (p, touch) => { const n = p.nodes.find((y) => y.id === node); n.data = { ...n.data, [field]: b[key] }; touch(node); });
  }
  if (b.finish === true) finishChat(id, node);
  if (b.text != null) say(id, node, b.text, !!b.now);
  return chatOf(id, node);
}
