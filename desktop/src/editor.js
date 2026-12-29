// The editor's window, and the rules for every page in it: it stays on SceneClaw's own address, other links open in the browser, and it gets only the
// permissions its nodes use.
import { BrowserWindow, dialog, ipcMain, session, shell } from 'electron';

const ALLOWED = new Set(['media', 'fullscreen', 'clipboard-sanitized-write', 'clipboard-read', 'pointerLock', 'notifications']); // Recorder node, video players, copy buttons, Open Desktop, "a run has finished"
const originOf = (u) => { try { return new URL(u); } catch { return null; } };
// 127.0.0.1 and localhost on the same port are the same SceneClaw
export const sameHome = (home, u) => { const a = originOf(home), b = originOf(u); return !!a && !!b && b.protocol === 'http:' && a.port === b.port && ['127.0.0.1', 'localhost'].includes(b.hostname); };
const outside = (u) => { if (/^(https?|mailto):/i.test(u)) shell.openExternal(u); };

// stays(url): may this window go there? Everything else is handed to the browser, or refused
export function protect(contents, stays, child = null) {
  contents.on('will-attach-webview', (e) => e.preventDefault());
  const check = (e) => { const u = e.url; if (stays(u) || (e.isMainFrame === false)) return; e.preventDefault(); outside(u); const w = BrowserWindow.fromWebContents(contents); if (w && /^(about:blank)?$/.test(contents.getURL())) w.close(); };
  contents.on('will-navigate', check); contents.on('will-redirect', check);
  contents.setWindowOpenHandler(({ url }) => { if (child && (url === '' || url === 'about:blank' || stays(url) || (url.startsWith('blob:') && stays(url.slice(5))))) return { action: 'allow', overrideBrowserWindowOptions: child }; outside(url); return { action: 'deny' }; });
  if (child) contents.on('did-create-window', (w) => protect(w.webContents, stays, child));
}

let askOpen = false;
export function openEditor({ url, icon, bg, preload, bounds, page, askPreload }) {
  const ses = session.defaultSession, own = (u) => sameHome(url, u);
  ses.setPermissionRequestHandler((c, what, done, d) => done(ALLOWED.has(what) && own(d.requestingUrl || c.getURL()))); ses.setPermissionCheckHandler((_c, what, origin) => ALLOWED.has(what) && own(origin));
  const web = { preload, contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, backgroundThrottling: true };
  const w = new BrowserWindow({ width: 1440, height: 900, minWidth: 800, minHeight: 560, ...bounds, show: false, backgroundColor: bg, icon, title: 'SceneClaw', webPreferences: web });
  w.on('page-title-updated', (e, title) => { if (/^SceneClaw Studio$/.test(title)) { e.preventDefault(); w.setTitle('SceneClaw'); } }); // the page's own title, made for a browser tab
  protect(w.webContents, own, { backgroundColor: bg, icon, autoHideMenuBar: true, webPreferences: web });
  // unsaved changes: Electron would silently refuse to close or leave
  w.webContents.on('will-prevent-unload', (e) => { const r = dialog.showMessageBoxSync(w, { type: 'question', message: 'Leave without saving?', detail: 'Some changes are not saved yet.', buttons: ['Leave', 'Stay'], defaultId: 1, cancelId: 1, noLink: true }); if (r === 0) e.preventDefault(); else w.stayed?.(); });
  w.mayClose = () => new Promise((yes) => { // asks the page itself; true = nothing unsaved, or the user chose to leave
    w.stayed = () => yes(false); w.webContents.once('did-navigate', () => yes(true)); setTimeout(() => yes(true), 60000); w.webContents.loadURL('about:blank').catch(() => {}); });
  // prompt() does not exist in Electron, and the editor renames things with it: a small window asks instead
  ipcMain.removeAllListeners('prompt'); ipcMain.on('prompt', (e, message, value) => {
    const from = BrowserWindow.fromWebContents(e.sender); if (askOpen || !from || !own(e.senderFrame?.url || '')) { e.returnValue = null; return; } askOpen = true; let answer = null;
    const a = new BrowserWindow({ parent: from, modal: true, width: 460, height: 210, useContentSize: true, resizable: false, minimizable: false, maximizable: false, show: false, backgroundColor: '#161111', icon, title: 'SceneClaw', autoHideMenuBar: true, webPreferences: { preload: askPreload, contextIsolation: true, sandbox: true, partition: 'launcher' } });
    a.setMenu?.(null); protect(a.webContents, () => false); a.webContents.ipc.handle('question', () => [String(message).slice(0, 500), String(value).slice(0, 2000)]); a.webContents.ipc.on('answer', (_e, v) => { answer = typeof v === 'string' ? v : null; a.close(); });
    a.once('ready-to-show', () => a.show()); a.on('closed', () => { askOpen = false; e.returnValue = answer; if (!from.isDestroyed()) from.focus(); }); a.loadURL(page);
  });
  w.opened = w.loadURL(url); return w;
}

// How many things SceneClaw is doing. 0 when it cannot be told (not signed in, no answer)
export async function runningWork(url, editor) {
  if (!url || !editor) return 0; const ses = editor.webContents.session, get = async (p) => { const r = await ses.fetch(url + p, { signal: AbortSignal.timeout(3000), credentials: 'include' }); return r.ok ? r.json() : []; };
  try {
    const all = await get('api/projects'), list = (Array.isArray(all) ? all : all.projects || []).slice(0, 200); let n = 0;
    const worker = async () => { for (let p = list.shift(); p; p = list.shift()) try { const runs = await get(`api/projects/${encodeURIComponent(p.id)}/runs`); n += (Array.isArray(runs) ? runs : []).filter((r) => ['running', 'queued'].includes(r.status)).length; } catch { /* that one is skipped */ } };
    await Promise.race([Promise.all(Array.from({ length: 6 }, worker)), new Promise((r) => { setTimeout(r, 4000); })]); return n;
  } catch { return 0; }
}
