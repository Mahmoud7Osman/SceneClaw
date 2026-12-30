// SceneClaw's launcher: it starts SceneClaw in Docker and opens its Home page. Two kinds of windows, kept strictly apart:
//   the launcher (ui/index.html)  may ask for the few actions below; it shows only our own page
//   the editor (http://127.0.0.1) shows projects, web pages and agent output, so it gets no way to reach Docker or this computer
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, net, Notification, powerMonitor, protocol, session, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Docker } from './docker.js';
import { Flow, sizeText } from './flow.js';
import { DOWNLOAD, RELEASES, Updates } from './updates.js';
import { AppUpdate, installedAs } from './appupdate.js';
import { openEditor, protect, runningWork } from './editor.js';
import { ClaudeLogin } from './claude.js';
import { linuxEntry } from './linux-entry.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), ui = path.join(root, 'ui');
const BG = '#0b0808', ICON = path.join(root, 'build/icon.png');
protocol.registerSchemesAsPrivileged([{ scheme: 'launcher', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
app.setName('SceneClaw'); nativeTheme.themeSource = 'dark'; app.setAppUserModelId('com.sceneclaw.studio'); // (the ids keep their old name: with a new one, an update would install a second program beside the first)
// 0.1.0 was called “SceneClaw Studio”, and so was its folder with the settings and the sign-in: who has it keeps using it
const before = path.join(app.getPath('appData'), 'SceneClaw Studio');
if (!app.commandLine.hasSwitch('user-data-dir') && fs.existsSync(before)) app.setPath('userData', before);

if (!app.requestSingleInstanceLock()) app.quit();
else app.whenReady().then(boot).catch((e) => { dialog.showErrorBox('SceneClaw could not start', String(e?.stack || e)); app.exit(1); });

// config/: beside the program in a release (resources/config), so the images can be changed without a new build
function config(name) {
  for (const dir of [process.env.SCENECLAW_CONFIG_DIR, app.isPackaged && path.join(process.resourcesPath, 'config'), path.join(root, 'config')].filter(Boolean)) {
    const f = path.join(dir, name); if (!fs.existsSync(f)) continue;
    try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { throw new Error(`${f} is not valid JSON: ${e.message}`); }
  }
  throw new Error(`${name} is missing`);
}

async function boot() {
  const dir = app.getPath('userData'), file = path.join(dir, 'launcher.json'), logFile = path.join(dir, 'launcher.log');
  const settings = { get: () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; } }, set: (p) => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, JSON.stringify({ ...settings.get(), ...p }, null, 2)); } };
  try { if (fs.statSync(logFile).size > 1e6) fs.renameSync(logFile, `${logFile}.old`); } catch { /* none yet */ }
  const log = (t) => { const l = `${new Date().toISOString()} ${t}`; console.log(l); try { fs.appendFileSync(logFile, `${l}\n`); } catch { /* read-only disk */ } };
  if (process.platform === 'linux') try { // the icon in docks and taskbars
    linuxEntry({ command: process.env.APPIMAGE ? [process.env.APPIMAGE] : app.isPackaged ? [process.execPath] : [process.execPath, root], icon: path.join(root, 'build/icons/512x512.png') });
  } catch (e) { log(`The app entry could not be made: ${e.message}`); }
  const images = config('images.json'), container = config('container.json');
  for (const k of ['cpu-only', 'gpu-enabled']) if (!/^[a-z0-9][\w.\-/:@]*$/.test(images[k] || '')) throw new Error(`images.json: “${k}” is missing or is not an image name`);

  // our own pages, for the launcher's session only: the editor's session does not know this address
  const files = (q) => { const f = path.normalize(path.join(ui, decodeURIComponent(new URL(q.url).pathname))); return f.startsWith(ui + path.sep) ? net.fetch(pathToFileURL(f).toString()) : new Response('', { status: 404 }); };
  session.fromPartition('launcher').protocol.handle('launcher', files);

  let launcher = null, editor = null, quitting = false, url = '';
  const docker = new Docker();
  // ---- the launcher window ----
  const launcherWindow = () => {
    if (launcher && !launcher.isDestroyed()) return launcher;
    launcher = new BrowserWindow({ width: 1080, height: 760, minWidth: 720, minHeight: 560, backgroundColor: BG, show: false, title: 'SceneClaw', icon: ICON, autoHideMenuBar: true,
      webPreferences: { preload: path.join(root, 'src/launcher-preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, partition: 'launcher' } });
    protect(launcher.webContents, () => false); launcher.once('ready-to-show', () => launcher?.show()); launcher.loadURL('launcher://ui/index.html');
    launcher.on('closed', () => { launcher = null; if (!editor && !quitting) { flow.begin(); app.quit(); } }); return launcher;
  };
  const show = (state) => { const w = launcherWindow(); w.webContents.send('state', { ...state, platform: process.platform }); };

  // ---- the editor window ----
  const openHome = async (to, { fresh, reload } = {}) => {
    url = to; if (editor && !editor.isDestroyed()) { if (!editor.webContents.getURL().startsWith(to)) editor.loadURL(to); else if (editor.lost || reload) editor.webContents.reload(); editor.lost = false; }
    else {
      editor = openEditor({ url: to, icon: ICON, bg: BG, preload: path.join(root, 'src/editor-preload.cjs'), bounds: settings.get().bounds, page: `launcher://ui/ask.html`, askPreload: path.join(root, 'src/ask-preload.cjs') });
      editor.on('close', (e) => { if (!editor.isMaximized() && !editor.isFullScreen()) settings.set({ bounds: editor.getBounds() }); if (quitting) return; e.preventDefault(); leave(); });
      editor.on('closed', () => { editor = null; }); editor.on('session-end', () => { quitting = true; });
      try { await editor.opened; } catch (e) { log(`The page did not open: ${e.message}`); }
    }
    editor.show(); editor.focus(); const old = launcher; launcher = null; old?.removeAllListeners('closed'); setTimeout(() => old?.destroy(), 350); // the new window is there before the old one goes
    menu(); if (fresh) login.offer(editor); setTimeout(() => lookQuietly(true), 6000);
  };
  const updates = new Updates({ fetch: (u, o) => net.fetch(u, { ...o, credentials: 'omit' }), log }); // net.fetch: with this computer's proxy settings
  // the desktop app's own updates. SceneClaw's container goes on while the app is replaced
  const kind = installedAs({ packaged: app.isPackaged }); let engine = null; if (kind) try { engine = (await import('electron-updater')).default.autoUpdater; } catch (e) { log(`The updater did not load: ${e.message}`); }
  const self = new AppUpdate({ version: app.getVersion(), made: JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).fingerprint, kind, engine, latest: () => updates.app(), settings, log, changed: () => menu() });
  const swapApp = async () => { if (editor && !await editor.mayClose()) return false; if (editor) editor.lost = true; await self.install(); quitting = true; flow.begin(); app.quit(); return true; };
  const flow = new Flow({ app: self, swapApp, openLink: (u) => shell.openExternal(u), updates, working: () => runningWork(url, editor), docker, images, container, show, openHome, log, vendors: async () => { try { return ((await app.getGPUInfo('basic')).gpuDevice || []).map((d) => d.vendorId); } catch { return []; } } });
  const login = new ClaudeLogin({ docker, name: container.name, ui: 'launcher://ui/claude.html', preload: path.join(root, 'src/claude-preload.cjs'), icon: ICON, bg: BG, log });

  // ---- leaving: stop SceneClaw, or let it go on ----
  let asking = false;
  async function leave() {
    if (asking) return; asking = true;
    try {
      let what = settings.get().onQuit; const busy = await runningWork(url, editor);
      if (!what || (busy && what === 'stop')) {
        const r = await dialog.showMessageBox(editor, { type: busy ? 'warning' : 'question', title: 'SceneClaw', message: busy ? `SceneClaw is working on ${busy === 1 ? 'something' : `${busy} things`}` : 'Stop SceneClaw too?',
          detail: `${busy ? 'Stopping ends this work. ' : ''}If you keep it running, renders, webhooks and web interfaces go on without this window, and it opens faster next time.`,
          buttons: ['Stop SceneClaw', 'Keep it running', 'Cancel'], defaultId: busy ? 1 : 0, cancelId: 2, noLink: true, checkboxLabel: busy ? undefined : 'Always do this', checkboxChecked: false });
        if (r.response === 2) return; what = r.response === 0 ? 'stop' : 'keep'; if (r.checkboxChecked) settings.set({ onQuit: what });
      }
      if (editor && !await editor.mayClose()) return;
      quitting = true; editor?.hide(); flow.begin(); if (what === 'stop') await docker.stop(container.name).catch((e) => log(`Stopping failed: ${e.message}`)); await self.atQuit(); app.quit();
    } finally { asking = false; }
  }
  app.on('before-quit', (e) => { if (!quitting && editor) { e.preventDefault(); leave(); } });
  // the computer shuts down or the user logs out: no questions, Docker looks after the container
  const endNow = () => { quitting = true; flow.begin(); app.quit(); }; for (const sig of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(sig, endNow); powerMonitor.on('shutdown', endNow);
  app.on('window-all-closed', () => { quitting = true; app.quit(); });
  app.on('second-instance', () => { const w = launcher || editor; if (w) { if (w.isMinimized()) w.restore(); w.show(); w.focus(); } });
  app.on('activate', () => (launcher || editor)?.show());

  // ---- what the launcher's page may ask for. Only our own page, only these ----
  const fromUi = (e) => e.senderFrame?.url?.startsWith('launcher://ui/');
  const guard = (fn) => async (e, ...a) => { if (!fromUi(e)) return undefined; try { return await fn(...a); } catch (x) { log(x.stack || String(x)); flow.problem(flow.turn, 'Something went wrong', 'The launcher hit an unexpected error.', [['start', 'Try again', 'main']], { details: String(x.message || x) }); return undefined; } };
  ipcMain.handle('ready', guard(() => ({ ...flow.state, platform: process.platform }))); ipcMain.handle('install', guard((c) => flow.install(c))); ipcMain.handle('act', guard((id) => flow.act(String(id))));
  ipcMain.handle('link', guard((u) => { if (/^https:\/\//.test(u)) shell.openExternal(u); }));
  login.listen(ipcMain, fromUi);

  // ---- updates: asked quietly after opening and once a day. A new one shows as an entry in the menu bar, and once as a message. A new desktop app is
  // downloaded right away: closing the program puts it in place, or the entry in the menu does (always on systems that ask for a password) ----
  let found = null, looked = 0;
  async function lookQuietly(now) {
    if (quitting || settings.get().noUpdateChecks || (!now && Date.now() - looked < 23 * 3600e3)) return; looked = Date.now();
    const [u] = await Promise.all([editor ? flow.look() : null, self.look()]); if (quitting || settings.get().noUpdateChecks) return;
    if (u) found = u.state === 'new' ? u : null; menu(); if (self.found?.stage === 'new') self.download().then(appReady, (e) => log(`The new desktop app was not downloaded: ${e.message}`));
    if (found && settings.get().told !== found.digest && Notification.isSupported()) { settings.set({ told: found.digest }); const n = new Notification({ title: found.version ? `SceneClaw ${found.version} is available` : 'A new SceneClaw version is available', body: 'Click to see it, or open “Update” in the menu bar.', icon: ICON }); n.on('click', guardMenu(() => flow.update())); n.show(); }
  }
  function appReady() {
    const v = self.found?.version; if (!v || found || quitting || settings.get().toldApp === v || !Notification.isSupported()) return; settings.set({ toldApp: v });
    const n = new Notification({ title: `The desktop app ${v} is ready`, body: self.asksPassword ? 'Click to install it, or open “Update” in the menu bar.' : 'You get it the next time you open SceneClaw. Click to restart now.', icon: ICON }); n.on('click', guardMenu(() => flow.updateApp())); n.show();
  }
  setInterval(() => lookQuietly(false), 3600e3); setTimeout(() => { if (!looked) lookQuietly(true); }, 20000); // also when Docker is missing: the new app may be what helps
  const last = self.before(); if (last && !last.ok && last.asked) shell.openExternal(DOWNLOAD);

  // ---- the menu ----
  function menu() {
    const mac = process.platform === 'darwin', on = !!editor, go = (label, click, more = {}) => ({ label, click: guardMenu(click), enabled: on, ...more });
    const mine = [go('Home', () => editor.loadURL(url), { accelerator: 'CmdOrCtrl+Shift+H' }), go('Open in my browser', () => shell.openExternal(url)), { type: 'separator' }, go('Sign in to Claude…', () => login.open(editor)), go('Change setup…', () => flow.change()), go('Check for updates…', () => flow.update()),
      { label: 'Look for updates automatically', type: 'checkbox', checked: !settings.get().noUpdateChecks, click: (i) => { settings.set({ noUpdateChecks: !i.checked }); if (i.checked) lookQuietly(true); else { found = null; self.set(null); } } }, { type: 'separator' },
      go('Restart SceneClaw', restart), { label: 'Show the log', click: () => shell.showItemInFolder(logFile) }, { label: 'Ask what to do when I close the window', enabled: !!settings.get().onQuit, click: () => { settings.set({ onQuit: '' }); menu(); } }, { type: 'separator' }, mac ? { role: 'hide' } : null, { role: 'quit' }].filter(Boolean);
    const a = self.found, news = [found && go(`Update SceneClaw${found.version ? ` to ${found.version}` : ''}…${found.bytes ? ` (${sizeText(found.bytes)})` : ''}`, () => flow.update()), found?.version && { label: 'What is new', click: () => shell.openExternal(`${RELEASES}/tag/v${found.version}`) },
      a && !(found && a.stage !== 'manual') && { manual: { label: `Get the new desktop app (${a.version})`, click: () => shell.openExternal(DOWNLOAD) }, loading: { label: `Downloading the new desktop app (${a.version})…`, enabled: false }, // together with SceneClaw's own update, that entry does both
        new: { label: `Update the desktop app to ${a.version}…`, click: guardMenu(() => flow.updateApp()) }, ready: { label: self.asksPassword ? `Install the new desktop app (${a.version})…` : `Restart to update the desktop app (${a.version})`, click: guardMenu(() => flow.updateApp()) } }[a.stage]].filter(Boolean);
    Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: 'SceneClaw', submenu: mine }, { role: 'editMenu' }, { label: 'View', submenu: [{ role: 'reload' }, { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }, { role: 'toggleDevTools' }] }, { role: 'windowMenu' }, ...(news.length ? [{ label: '● Update', submenu: news }] : [])]));
  }
  const guardMenu = (fn) => async () => { try { await fn(); } catch (e) { log(e.stack); dialog.showErrorBox('SceneClaw', e.message); } };
  async function restart() {
    const busy = await runningWork(url, editor); const r = await dialog.showMessageBox(editor, { type: 'question', message: 'Restart SceneClaw?', detail: busy ? 'It is working on something right now. Restarting ends that.' : 'It takes a few seconds.', buttons: ['Restart', 'Cancel'], cancelId: 1, defaultId: busy ? 1 : 0, noLink: true });
    if (r.response) return; const turn = flow.begin(); flow.since = Date.now(); flow.loading(turn, 'Restarting SceneClaw'); editor.lost = true; await docker.stop(container.name); await flow.start();
  }
  // SceneClaw stopped or Docker was closed while the window was open: say so, and offer to start it again
  let missed = 0; setInterval(async () => {
    if (!editor || launcher || quitting || asking) { missed = 0; return; }
    const ok = await fetch(`${url}api/health`, { signal: AbortSignal.timeout(8000) }).then((r) => r.status < 500, () => false); missed = ok ? 0 : missed + 1; if (missed < 2 || launcher || !editor || quitting) return; missed = 0;
    const c = await docker.inspect(container.name).catch(() => null); if (c?.running || launcher || !editor || quitting) return; editor.lost = true;
    flow.problem(flow.begin(), 'SceneClaw stopped', 'It was stopped outside this window, or Docker was closed. Your projects are safe.', [['start', 'Start it again', 'main']]);
  }, 10000);

  log(`Launcher ${app.getVersion()} on ${process.platform} ${process.arch}${kind ? ` (${kind})` : ''}. Docker: ${docker.file || 'not found'}`); menu(); launcherWindow(); await flow.start();
}
