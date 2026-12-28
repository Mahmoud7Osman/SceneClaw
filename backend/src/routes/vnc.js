// The virtual desktop in the browser, on the editor's own port: /vnc/?project=<id> starts or finds the screen (lib/vdesktop/viewer.js) and hands
// over to noVNC (static files of the machine, under /vnc/app/), whose WebSocket /vnc/ws/<token> is passed on to that screen's VNC server.
// /vnc/watch?project=<id>&node=<id> is the view-only picture of a recorder's screen (the Preview Screen shows it in a frame).
// With &chat=1 (“Watch large”) the chat with the agent (lib/vdesktop/chat.js) is beside it, on the left: /vnc/chat.js, which the editor uses too.
// The same local-only guard as the API applies (index.js), to the upgrade too; the token and the VNC password are made per desktop.
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import express from 'express';
import { getProject } from '../lib/storage.js';
import { openView, watchView, connectView, novncDir } from '../lib/vdesktop/viewer.js';

const CHAT = new URL('../lib/vdesktop/chat-client.js', import.meta.url);
const PAGE = `<!doctype html><meta charset="utf-8"><title>Virtual desktop</title><meta name="viewport" content="width=device-width, initial-scale=1">
<body style="font:15px system-ui,sans-serif;background:#14161d;color:#e6e8ef;display:grid;place-items:center;height:100vh;margin:0">
<p id="m">Opening the desktop…</p>
<script type="module">
const say = (t) => { document.getElementById('m').textContent = t; };
const query = new URLSearchParams(location.search); const project = query.get('project'); const node = query.get('node'); const machine = query.get('machine');
try {
  if (!project) throw new Error('No project given: press “Open Desktop” on a Virtual Desktop Agent.');
  const r = await fetch('/vnc/api/open', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project, node, machine }) });
  const d = await r.json(); if (!r.ok) throw new Error(d.error || r.statusText);
  // after the #: it stays in the browser. A screen that is recording opens "view only" (noVNC's settings switch it).
  location.replace('/vnc/app/vnc.html#' + new URLSearchParams({ autoconnect: 'true', resize: 'scale', show_dot: 'true', view_only: String(d.live), path: 'vnc/ws/' + d.token, password: d.password }).toString().replaceAll('%2F', '/'));
} catch (e) { say(e.message); }
</script>`;

// Watching only. noVNC without its “cursor” encodings makes the server draw the mouse pointer into the picture: a viewer that moves no mouse of its
// own would otherwise show none.
const WATCH = `<!doctype html><meta charset="utf-8"><title>The agent's screen (view only)</title><meta name="viewport" content="width=device-width, initial-scale=1">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}#view{position:relative;height:100%;min-width:0;overflow:hidden}#screen{width:100%;height:100%}#wait{position:absolute;inset:0;display:grid;place-items:center;padding:0 16px;text-align:center;font:13px system-ui,sans-serif;color:#8b90a0}#wait[hidden]{display:none}img{width:100%;height:100%;object-fit:contain}
/* the editor's toggle switch (frontend/src/styles.css) */
:root { --toggle-on:#8336f5; --toggle-off:#d9d9d9; --toggle-w:34px; --toggle-h:20px; }
html input[type=checkbox] {
  appearance:none; -webkit-appearance:none; flex:none; display:inline-block; position:relative; vertical-align:middle; cursor:pointer;
  width:var(--toggle-w); min-width:var(--toggle-w); height:var(--toggle-h); min-height:var(--toggle-h); margin:1px 0 0; padding:0; border:0; border-radius:999px;
  background-color:var(--toggle-off); background-repeat:no-repeat; background-size:var(--toggle-h) var(--toggle-h); background-position:0 center;
  background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='20'%3E%3Ccircle cx='10' cy='10' r='8' fill='white'/%3E%3C/svg%3E");
  box-shadow:0 1px 3px #0003; transition:background-color .18s ease, background-position .18s ease, box-shadow .18s ease;
}
html input[type=checkbox]:checked { background-color:var(--toggle-on); background-position:100% center; background-size:var(--toggle-h) var(--toggle-h); border:0; background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='20'%3E%3Ccircle cx='10' cy='10' r='8' fill='white'/%3E%3C/svg%3E"); }
html input[type=checkbox]:hover:not(:disabled) { border:0; box-shadow:0 1px 4px #0005; }
html input[type=checkbox]:focus-visible { outline:none; box-shadow:0 0 0 3px #8336f566; }
html input[type=checkbox]:disabled { opacity:.45; cursor:not-allowed; }
.talk{display:grid;grid-template-columns:minmax(280px,360px) minmax(0,1fr);grid-template-rows:minmax(0,1fr)}.talk desk-chat{border-right:1px solid #ffffff14}
@media(max-width:760px){.talk{height:100vh;grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr)}.talk #view{order:-1;height:auto;aspect-ratio:16/9}.talk desk-chat{border-right:0}}</style>
<div id="view"><div id="screen"></div><div id="wait">The desktop is starting…</div></div>
<script type="module">
let RFB; // loaded when it is needed: without noVNC on the machine the screen comes as pictures
async function novnc() {
  if (RFB) return; const m = (await import('/vnc/app/core/rfb.js')).default; const send = m.messages.clientEncodings;
  m.messages.clientEncodings = (sock, list) => send(sock, list.filter((e) => e !== -239 && e !== 0x574d5664)); // Cursor, VMware cursor
  RFB = m;
}
const query = new URLSearchParams(location.search); const project = query.get('project'); const node = query.get('node');
const screen = document.getElementById('screen'); const wait = document.getElementById('wait');
const again = () => setTimeout(connect, 1500);
async function connect() {
  try {
    const d = await (await fetch('/vnc/api/watch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project, node }) })).json();
    if (d.token) {
      await novnc();
      const rfb = new RFB(screen, (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/vnc/ws/' + d.token, { credentials: { password: d.password }, shared: true });
      rfb.viewOnly = true; rfb.scaleViewport = true; rfb.focusOnClick = false; rfb.background = '#000';
      rfb.addEventListener('connect', () => { wait.hidden = true; });
      rfb.addEventListener('disconnect', () => { wait.hidden = false; screen.textContent = ''; again(); });
      return;
    }
    if (d.mjpeg) {
      const img = new Image(); img.alt = ''; img.onload = () => { wait.hidden = true; }; img.onerror = () => { screen.textContent = ''; wait.hidden = false; again(); };
      img.src = '/api/projects/' + encodeURIComponent(project) + '/vdesktop/live/' + encodeURIComponent(node) + '?t=' + Date.now(); screen.replaceChildren(img);
      return;
    }
  } catch { /* the backend is not there for a moment */ }
  again();
}
connect();
</script>
<script type="module">
const query = new URLSearchParams(location.search);
if (query.get('chat')) {
  document.body.className = 'talk'; document.title = 'Watch and talk to the agent';
  const chat = document.createElement('desk-chat'); for (const [k, v] of [['size', 'large'], ['project', query.get('project')], ['node', query.get('node')]]) chat.setAttribute(k, v);
  chat.addEventListener('chat', (e) => { document.getElementById('wait').textContent = e.detail.open ? 'The desktop is starting…' : 'Not recording. The agent’s screen appears here while it records.'; });
  document.body.prepend(chat); import('/vnc/chat.js');
}
</script>`;

// Two things TurboVNC offers that x11vnc did not, switched off in the page served here:
//   - resizing the screen from the viewer: it would ruin a recording of it
//   - keys sent by where they sit on the keyboard (the “QEMU extended key event”): symbols then depend on the screen's US layout, so they are sent by
//     what they are, and the person's own layout is kept
const AS_BEFORE = `<script type="module">import RFB from './core/rfb.js';
RFB.messages.setDesktopSize = () => {};
const send = RFB.messages.clientEncodings; RFB.messages.clientEncodings = (sock, list) => send(sock, list.filter((e) => e !== -258));
</script>`;

export const mount = '/vnc';
export default function vnc() {
  const r = express.Router(); const files = {};
  r.get('/', (q, res) => (q.originalUrl.split('?')[0].endsWith('/') ? res.type('html').set('Cache-Control', 'no-store').send(PAGE) : res.redirect(308, `/vnc/${q.originalUrl.slice(q.baseUrl.length).replace(/^\//, '')}`)));
  r.post('/api/open', express.json(), async (q, res) => {
    try { const id = String(q.body?.project || ''); getProject(id); res.json(await openView(id, { nodeId: q.body?.node ? String(q.body.node) : undefined, machine: q.body?.machine })); }
    catch (e) { res.status(e.status || 400).json({ error: e.message }); }
  });
  r.post('/api/watch', express.json(), (q, res) => {
    try { const id = String(q.body?.project || ''); getProject(id); res.json(watchView(id, String(q.body?.node || ''))); }
    catch (e) { res.status(e.status || 400).json({ error: e.message }); }
  });
  r.get('/chat.js', (q, res) => res.type('text/javascript').set('Cache-Control', 'no-cache').send(fs.readFileSync(CHAT, 'utf8')));
  r.get('/watch', (q, res) => res.type('html').set('Cache-Control', 'no-store').send(WATCH));
  r.get('/app/vnc.html', (q, res, next) => {
    const dir = novncDir(); if (!dir) return next();
    try { res.type('html').set('Cache-Control', 'no-cache').send(fs.readFileSync(path.join(dir, 'vnc.html'), 'utf8').replace('</head>', `${AS_BEFORE}\n</head>`)); }
    catch { next(); }
  });
  r.use('/app', (q, res, next) => {
    const dir = novncDir(); if (!dir) return res.status(404).type('text').send('noVNC is not installed on the machine running the backend.');
    return (files[dir] ||= express.static(dir, { dotfiles: 'deny' }))(q, res, next);
  });
  return r;
}

// WebSocket: the VNC server speaks it itself, so the handshake is passed on (only the headers it needs) and the two sockets are joined.
// noVNC up to 1.5 takes the page's `path` from the root, 1.6 from the folder of vnc.html: both addresses are answered.
export function upgrade(req, socket, head) {
  const token = /^\/vnc\/(?:app\/vnc\/)?ws\/([0-9a-f]{48})$/.exec(req.url || '')?.[1];
  const view = token && connectView(token);
  if (!view) return void socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
  const vncSide = net.connect(view.port, '127.0.0.1', () => {
    const pass = ['host', 'origin', 'sec-websocket-key', 'sec-websocket-version', 'sec-websocket-protocol'].filter((h) => req.headers[h] && !/[\r\n]/.test(req.headers[h]));
    vncSide.write(`GET /websockify HTTP/1.1\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n${pass.map((h) => `${h}: ${req.headers[h]}\r\n`).join('')}\r\n`);
    if (head?.length) vncSide.write(head);
    socket.pipe(vncSide); vncSide.pipe(socket);
  });
  let over = false; const end = () => { if (over) return; over = true; socket.destroy(); vncSide.destroy(); view.done(); };
  for (const s of [socket, vncSide]) { s.on('error', end); s.on('close', end); }
}
