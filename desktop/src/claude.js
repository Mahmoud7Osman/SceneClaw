// Signing in to Claude without a terminal: `claude auth login` runs in the container, its link opens in the browser, and the code the user gets there is
// passed on. The code is never kept or logged; the sign-in itself stays in SceneClaw's data volume.
import { spawn } from 'node:child_process';
import { BrowserWindow, shell } from 'electron';
import { protect } from './editor.js';

const plain = (t) => t.replace(/\x1b\][^\x07\x1b]*(\x07|\x1b\\)|\x1b\[[0-9;?]*[ -/]*[@-~]/g, '');
export const linkIn = (t) => /https:\/\/(?:[a-z0-9-]+\.)*(?:claude\.ai|claude\.com|anthropic\.com)\/[^\s"'<>]+/.exec(plain(t))?.[0] || '';

export class ClaudeLogin {
  constructor(o) { Object.assign(this, o); } // docker, name, ui, preload, icon, bg, log
  async signedIn() { const r = await this.docker.run(['exec', this.name, 'claude', 'auth', 'status'], { timeout: 20000 }); try { return !!JSON.parse(r.out).loggedIn; } catch { return null; } } // null: cannot be told
  async offer(parent) { if (await this.signedIn() === false && parent && !parent.isDestroyed()) this.open(parent); }
  open(parent) {
    if (this.win) return this.win.focus();
    const w = this.win = new BrowserWindow({ parent, width: 520, height: 470, useContentSize: true, resizable: false, minimizable: false, maximizable: false, show: false, backgroundColor: '#161111', icon: this.icon, title: 'Sign in to Claude', autoHideMenuBar: true, webPreferences: { preload: this.preload, contextIsolation: true, sandbox: true, partition: 'launcher' } });
    w.setMenu?.(null); protect(w.webContents, () => false); w.once('ready-to-show', () => w.show()); w.on('closed', () => { this.win = null; this.stop(); }); w.loadURL(this.ui);
    this.signedIn().then((yes) => yes && this.say({ step: 'already' }));
  }
  say(s) { this.last = s; if (this.win) this.win.webContents.send('claude', s); }
  listen(ipc, mine) {
    const on = (name, fn) => ipc.handle(name, (e, v) => (mine(e) && this.win && e.sender === this.win.webContents ? fn(v) : undefined));
    on('claude:ready', () => this.last || { step: 'start' }); on('claude:start', () => this.begin()); on('claude:code', (c) => { const code = String(c).trim(); if (this.child && code) { this.said = ''; this.say({ step: 'checking' }); this.child.stdin.write(`${code}\n`); } });
    on('claude:again', () => { if (this.url) shell.openExternal(this.url); }); on('claude:close', () => this.win?.close());
  }
  stop() { // killing `docker exec` leaves the program in the container running, so that one is ended by its own number
    const { child, pid } = this; this.child = null; this.pid = null; this.last = null; this.url = ''; if (!child) return; child.stdin.end(); child.kill(); if (pid) this.docker.run(['exec', this.name, 'kill', pid]);
  }
  begin() {
    this.stop(); this.say({ step: 'wait' }); this.said = ''; let all = '';
    const child = this.child = spawn(this.docker.file, ['exec', '-i', '-e', 'BROWSER=/bin/true', this.name, 'sh', '-c', 'echo "pid:$$"; exec claude auth login'], { env: { ...process.env, ...this.docker.env() }, windowsHide: true });
    const hear = (b) => {
      const t = plain(b.toString()); all += t; this.said = (this.said || '') + t; if (this.child !== child) return; this.pid ||= /pid:(\d+)/.exec(all)?.[1];
      if (!this.url) { const m = /^(https:\/\/\S+)\s/m.exec(all), u = m && linkIn(m[1]); if (u) { this.url = u; shell.openExternal(u); this.say({ step: 'code' }); } } else if (this.last?.step === 'checking') { const bad = this.said.split('\n').map((l) => l.replace(/^Paste code here if prompted\s*>?/, '').trim()).filter(Boolean).pop(); if (bad && !/success|logged in|signed in/i.test(bad)) this.say({ step: 'code', error: bad.slice(0, 200) }); }
    };
    child.stdin.on('error', () => {}); child.stdout.on('data', hear); child.stderr.on('data', hear); child.on('error', () => this.say({ step: 'start', error: 'Docker did not answer.' }));
    child.on('close', async () => { if (this.child !== child) return; this.child = null; this.url = ''; const yes = await this.signedIn(); this.log(`Claude sign-in: ${yes ? 'done' : 'not signed in'}`); this.say(yes ? { step: 'done' } : { step: 'start', error: this.last?.error || 'The sign-in did not finish. Please try again.' }); });
  }
}
