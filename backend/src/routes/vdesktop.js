// The Virtual Desktop Agent's signed-in browser (lib/vdesktop/profile.js): open it so the person can sign in, or forget it. It opens on this computer's
// screen when there is one, otherwise (a container, a server) on your own virtual desktop, seen through the viewer (routes/vnc.js).
import express from 'express';
import { getProject } from '../lib/storage.js';
import { hasProfile, profileInUse, openSignIn, forgetProfile, hasScreen } from '../lib/vdesktop/profile.js';
import { chatOf, writeChat } from '../lib/vdesktop/chatdesk.js';
import { viewStatus, openView, closeFor, streamLive } from '../lib/vdesktop/viewer.js';

export const mount = '/api/projects/:id/vdesktop';
export default function vdesktop() {
  const r = express.Router({ mergeParams: true });
  const handle = (fn) => async (q, res) => {
    try { getProject(q.params.id); const extra = await fn(q); res.json({ saved: hasProfile(q.params.id), open: profileInUse(q.params.id), desktop: viewStatus(q.params.id, q.query.node, q.query.machine), ...extra }); }
    catch (e) { res.status(e.status || 400).json({ error: e.message }); }
  };
  // the agent's screen while it records, for a Preview Screen node. View only by construction: a picture has no way to send a click or a key.
  r.get('/live/:node', (q, res) => {
    try { getProject(q.params.id); } catch (e) { return res.status(404).json({ error: e.message }); }
    streamLive(q.params.id, q.params.node, res);
  });
  // The chat with the agent while it records (lib/vdesktop/chatdesk.js)
  const chat = (fn) => (q, res) => { try { res.json(fn(q.params.id, q.params.node, q.body)); } catch (e) { res.status(e.status || 400).json({ error: e.message }); } };
  r.get('/chat/:node', chat(chatOf));
  r.post('/chat/:node', express.json(), chat(writeChat));
  r.get('/profile', handle(() => {}));
  r.post('/signin', express.json(), handle(async (q) => {
    if (hasScreen()) return void openSignIn(q.params.id, q.body?.url);
    await openView(q.params.id, { url: q.body?.url }); return { view: `/vnc/?project=${encodeURIComponent(q.params.id)}` };
  }));
  r.post('/desktop/close', handle((q) => closeFor(q.params.id, q.query.node, q.query.machine)));
  r.delete('/profile', handle((q) => forgetProfile(q.params.id)));
  return r;
}
