// Looking at and using a virtual desktop from the browser (noVNC under /vnc/, routes/vnc.js; a Preview Screen only looks: watchView). Two kinds of screen:
//   - a recording that is running: watch the agent, or take over (what you do there is filmed)
//   - your own desktop, one per project, started when first opened and kept until closed or left unused: a browser with the project's signed-in
//     profile (so a login done here is what the recorder uses), a terminal and OBS from the right-click menu. With a machine chosen on the node it is
//     that machine's desktop (machines.js): what you set up there is saved when it closes.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { VirtualDesktop, missingTools, onPath, installedApps, chromiumBin, turboVnc } from './desktop.js';
import { wallpaperOf } from './look.js';
import { getProject, projectDir } from '../storage.js';
import { refPath } from '../graph.js';
import { prepareProfile, prepareBrowser, profilePid, localData } from './profile.js';
import { takeMachine, getMachine } from './machines.js';

const IDLE_MS = 2 * 3600e3; // nobody looking for this long: your desktop is closed
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const recording = new Map(); // project -> the desktop of the running recording
const mine = new Map(); // project (or machine) -> your desktop
const starting = new Map(); // the same -> promise, so two clicks start one desktop
const views = new Map(); // token in the viewer's address -> desktop
const screens = new Map(); // project/node -> that recorder node's desktop while it records (a Preview Screen watches it)
export const liveDesktop = (projectId, nodeId) => screens.get(`${projectId}/${nodeId}`) || null;

export const novncDir = () => [process.env.SCENECLAW_NOVNC_DIR, '/usr/share/novnc', '/usr/share/webapps/novnc'].filter(Boolean).find((d) => fs.existsSync(path.join(d, 'vnc.html')));
export const missingForViewer = () => [...missingTools(), ...(turboVnc() || onPath('x11vnc') ? [] : ['TurboVNC (or x11vnc)']), ...(novncDir() ? [] : ['novnc'])];

const forget = (desktop) => { if (desktop.viewToken) views.delete(desktop.viewToken); };
export function watchRecording(projectId, desktop, nodeId) {
  const key = `${projectId}/${nodeId}`; recording.set(projectId, desktop); screens.set(key, desktop);
  return () => { if (recording.get(projectId) === desktop) recording.delete(projectId); if (screens.get(key) === desktop) screens.delete(key); forget(desktop); };
}

// Your desktops are kept by project, or by machine when the recorder node has one chosen (that desktop is where the machine is set up)
// (`said` = the machine the editor names with its request: the project on disk may be a moment behind what is picked there)
const chosen = (projectId, nodeId, said) => (said != null ? String(said) : getProject(projectId).nodes.find((n) => n.id === nodeId && n.type === 'vdesktop')?.data?.machine) || null;
const keyOf = (projectId, machineId) => (machineId ? `machine:${machineId}` : projectId);
const closing = new Map(); // key -> promise: a desktop saving and shutting down

function unused(key, desktop) { // (re)starts the idle clock while no viewer is connected
  clearTimeout(desktop.idle);
  if (mine.get(key) === desktop && !desktop.viewers) desktop.idle = setTimeout(() => closeDesktop(key).catch((e) => console.error(`Closing a desktop: ${e.message}`)), IDLE_MS).unref();
}

// the wallpaper of the recorder node the viewer was opened from (else of the project's first one)
function wallpaperFor(projectId, nodeId) {
  const project = getProject(projectId); const recorders = project.nodes.filter((n) => n.type === 'vdesktop');
  const node = recorders.find((n) => n.id === nodeId) || recorders[0]; const ref = node && wallpaperOf(project, node)?.ref;
  const file = ref && refPath(projectDir(projectId), ref);
  return file && fs.existsSync(file) ? file : null;
}

async function ownDesktop(projectId, wallpaper, machineId) {
  const key = keyOf(projectId, machineId);
  await closing.get(key);
  const have = mine.get(key);
  if (have?.alive) {
    have.wallpaper = wallpaper; await have.setWallpaper(wallpaper); // drawn again on every open: a picture swapped under the same name, or feh installed since
    return have;
  }
  if (have) await closeDesktop(key);
  if (!starting.has(key)) {
    starting.set(key, (async () => {
      const machine = machineId ? await takeMachine(machineId, 'setup') : null;
      let desktop;
      try {
        desktop = new VirtualDesktop({ own: true, home: machine ? machine.home : path.join(localData(), 'desktop-home'), wallpaper, added: machineId ? getMachine(machineId).apps : [], profile: machine ? prepareBrowser(machine.browser) : prepareProfile(projectId) });
        desktop.machine = machine; await desktop.start();
      } catch (e) { await desktop?.close(); await machine?.done(); throw e; }
      mine.set(key, desktop); unused(key, desktop);
      return desktop;
    })().finally(() => starting.delete(key)));
  }
  return starting.get(key);
}

// -> what the viewer connects with. A running recording is shown if there is one; `url` (sign-in) always means your own desktop.
export async function openView(projectId, { url, nodeId, machine } = {}) {
  const missing = missingForViewer();
  if (missing.length) throw new Error(`The desktop viewer needs ${missing.join(', ')} on the machine running the backend.`);
  const live = recording.get(projectId);
  const desktop = !url && live?.alive ? live : await ownDesktop(projectId, wallpaperFor(projectId, nodeId), url ? null : chosen(projectId, nodeId, machine)); // signing in is for the project's browser
  if (url) {
    if (!/^https?:\/\//i.test(String(url))) throw new Error('Give the address of the sign-in page (https://…).');
    const pid = profilePid(projectId);
    if (pid && !isOurs(desktop, pid)) throw new Error('The signed-in browser is in use (a recording): sign in when it has finished.');
    const profile = prepareProfile(projectId);
    if (pid) desktop.launch(chromiumBin(), [...desktop.browserArgs(profile, true), String(url)], { stdio: 'ignore' }); // already open there: a new tab in it
    else await desktop.openBrowser(String(url), { profile });
  }
  await desktop.vnc();
  return { token: tokenFor(desktop), password: desktop.vncPassword, live: desktop === live };
}
// the token in the viewer's address: it says which screen; the VNC password says what may be done there
function tokenFor(desktop) {
  if (!desktop.viewToken) desktop.viewToken = crypto.randomBytes(24).toString('hex');
  views.set(desktop.viewToken, desktop);
  return desktop.viewToken;
}
// The same screen as a stream of pictures (MJPEG): for a Preview Screen without TurboVNC and for the Web Interface page. View only by construction: a
// picture has no way to send a click or a key.
export function streamLive(projectId, nodeId, res) {
  const desktop = liveDesktop(projectId, nodeId); if (!desktop?.alive) return res.status(404).json({ error: 'It is not recording' });
  if (desktop.watchers >= 4) return res.status(429).json({ error: 'Too many are watching this desktop' });
  const c = desktop.watchStream(); desktop.watchers = (desktop.watchers || 0) + 1; c.on('exit', () => { desktop.watchers--; });
  res.writeHead(200, { 'Content-Type': 'multipart/x-mixed-replace;boundary=ffmpeg', 'Cache-Control': 'no-store', Connection: 'close' });
  c.stdout.pipe(res); res.on('close', () => c.kill('SIGKILL'));
}
// A Preview Screen watching a recorder node: view only. With TurboVNC it gets the screen's view-only password, so the server itself refuses its
// input; an Xvfb screen is shown as ffmpeg's pictures instead (routes/vdesktop.js).
export function watchView(projectId, nodeId) {
  const desktop = liveDesktop(projectId, nodeId);
  if (!desktop?.alive) return { waiting: true };
  if (!desktop.viewPassword) return { mjpeg: true };
  return novncDir() ? { token: tokenFor(desktop), password: desktop.viewPassword } : { mjpeg: true };
}

export async function closeDesktop(key) {
  if (closing.has(key)) return closing.get(key);
  const desktop = mine.get(key); if (!desktop) return;
  const shut = (async () => {
    if (!desktop.machine) await releaseProfile(key); // the browser saves its sign-ins before the screen goes
    mine.delete(key); clearTimeout(desktop.idle); forget(desktop);
    try { await desktop.close(); } finally { await desktop.machine?.done(); } // a machine being set up is saved
  })().finally(() => closing.delete(key));
  closing.set(key, shut); return shut;
}
export const closeFor = (projectId, nodeId, machine) => closeDesktop(keyOf(projectId, chosen(projectId, nodeId, machine)));
// before a recording (or deleting) takes a machine: its desktop, if left open with nobody looking, is saved and closed
export async function releaseMachine(machineId) {
  const key = keyOf(null, machineId);
  await starting.get(key)?.catch(() => {});
  const desktop = mine.get(key); if (!desktop) return closing.get(key);
  if (desktop.viewers) throw Object.assign(new Error('This machine is open on your desktop: press “Save & close” on the node (or close that tab), then try again.'), { status: 409 });
  await closeDesktop(key);
}

// apps were added to a machine's dock (or taken off): its desktop shows them at once if you have it open
export async function dockChanged(machineId) {
  const key = keyOf(null, machineId); await starting.get(key)?.catch(() => {});
  const desktop = mine.get(key); if (desktop?.alive && !closing.has(key)) await (desktop.changing = (desktop.changing || Promise.resolve()).catch(() => {}).then(() => desktop.changeApps(getMachine(machineId).apps)));
}

// the browser on your desktop that holds the project's signed-in profile
const isOurs = (desktop, pid) => desktop.own && (desktop.browser?.pid === pid || (desktop.browserPids && fs.existsSync(desktop.browserPids) && fs.readFileSync(desktop.browserPids, 'utf8').split('\n').includes(String(pid))));
// before a recording takes the signed-in profile: ask that browser to close (it saves its cookies); your desktop and terminal stay open
export async function releaseProfile(projectId) {
  const desktop = mine.get(projectId); const pid = profilePid(projectId);
  if (!desktop || !pid || !isOurs(desktop, pid)) return false;
  try { process.kill(pid, 'SIGTERM'); } catch { return false; }
  for (let i = 0; i < 40 && profilePid(projectId); i++) await sleep(250);
  return true;
}

export const viewStatus = (projectId, nodeId, machine) => ({ missing: missingForViewer(), live: !!recording.get(projectId)?.alive, open: !!mine.get(keyOf(projectId, chosen(projectId, nodeId, machine)))?.alive, apps: installedApps(), feh: !!onPath('feh') });

// a viewer connects with `token` -> the VNC port, and a function to call when it has gone
export function connectView(token) {
  const desktop = views.get(token);
  if (!desktop?.alive || !desktop.vncPort) return null;
  const key = [...mine].find(([, d]) => d === desktop)?.[0];
  desktop.viewers = (desktop.viewers || 0) + 1; clearTimeout(desktop.idle);
  return { port: desktop.vncPort, done: () => { desktop.viewers--; if (key) unused(key, desktop); } };
}
