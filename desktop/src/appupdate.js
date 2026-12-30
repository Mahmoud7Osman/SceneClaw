// The desktop app updates itself on Windows and Linux. electron-updater asks GitHub, downloads and checks the file (sha512); this file decides when, and
// puts it in place. A Mac only installs updates of a signed app, so there, and whenever something fails, the download page opens instead (`manual`).
//   appimage  the new file replaces the old one in a single step, so there is always a working program
//   deb, rpm  the system's package manager, after the system asked for the password
//   nsis      the Windows setup, without its questions
// It knows nothing about Electron's windows, so it can be tested alone.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { newerVersion } from './updates.js';

// How this copy was installed. '': it cannot replace itself (a Mac, `npm start`, an unpacked folder)
export function installedAs({ platform = process.platform, env = process.env, packaged = true, resources = process.resourcesPath } = {}) {
  if (!packaged) return ''; const has = (f) => fs.existsSync(path.join(resources, f)); if (!has('app-update.yml')) return '';
  if (platform === 'win32') return 'nsis'; if (platform !== 'linux') return ''; if (path.isAbsolute(env.APPIMAGE || '')) return 'appimage';
  let kind = ''; try { kind = fs.readFileSync(path.join(resources, 'package-type'), 'utf8').trim(); } catch { /* an unpacked folder */ } return ['deb', 'rpm'].includes(kind) ? kind : '';
}

const DIRS = ['/usr/bin', '/bin', '/usr/sbin', '/sbin', '/usr/local/bin'];
export const tool = (name) => DIRS.map((d) => path.join(d, name)).find((f) => fs.existsSync(f)) || '';
// The command that installs a package. The file was checked after its download; the packages themselves are not signed yet
export function packageCommand(kind, file, find = tool) {
  const [apt, zypper, dnf, yum] = ['apt-get', 'zypper', 'dnf', 'yum'].map(find);
  if (kind === 'deb') return apt ? [apt, 'install', '-y', '-o', 'DPkg::Lock::Timeout=120', file] : null; // waits when the system is updating itself
  if (zypper) return [zypper, '--non-interactive', '--no-refresh', 'install', '--allow-unsigned-rpm', file];
  if (dnf) return [dnf, 'install', '-y', '--nogpgcheck', '--setopt=metadata_expire=-1', file]; // -1: the package lists that are here already are good enough
  return yum ? [yum, 'install', '-y', '--nogpgcheck', file] : null;
}
const run = (cmd, args) => new Promise((done) => {
  let said = ''; const add = (b) => { said = (said + b).slice(-4000); }, p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], cwd: '/' });
  p.stdout.on('data', add); p.stderr.on('data', add); p.on('error', (e) => done({ code: -1, said: e.message })); p.on('close', (code) => done({ code, said }));
});
const failure = (text, more) => Object.assign(new Error(text), more);

export async function installPackage(kind, file, { find = tool, go = run } = {}) {
  const command = packageCommand(kind, file, find), ask = find('pkexec'); if (!command) throw failure('No package manager was found.'); if (!ask) throw failure('This system has no window that asks for the password (pkexec).');
  const r = await go(ask, ['--disable-internal-agent', ...command]); if (r.code === 0) return;
  // 126: the window was closed. 127: a wrong password, or nothing on this desktop can ask for one
  throw failure(r.said.trim() || `${path.basename(command[0])} ended with ${r.code}`, { cancelled: r.code === 126 || (r.code === 127 && /not authorized/i.test(r.said)) });
}
// Copied beside the old file first, so a full disk or a power cut never leaves half a program. The name stays, or links to it would break
export function replaceFile(file, target) {
  const at = fs.realpathSync(target), next = path.join(path.dirname(at), `.${path.basename(at)}.new`);
  try { fs.copyFileSync(file, next); fs.chmodSync(next, (fs.statSync(at).mode & 0o777) | 0o100); const f = fs.openSync(next, 'r+'); try { fs.fsyncSync(f); } finally { fs.closeSync(f); } fs.renameSync(next, at); } catch (e) { fs.rmSync(next, { force: true }); throw e; }
}
// Starts the program again once this one is gone: before that, the new one would find "SceneClaw is already open" and leave
export function startAfter(command, args = [], { pid = process.pid, env = process.env } = {}) {
  const clean = { ...env }; for (const k of ['APPIMAGE', 'APPDIR', 'ARGV0', 'OWD']) delete clean[k]; // of the old AppImage
  spawn('/bin/sh', ['-c', 'n=0; while kill -0 "$0" 2>/dev/null && [ $n -lt 300 ]; do sleep 0.1; n=$((n+1)); done; exec "$@"', String(pid), command, ...args], { detached: true, stdio: 'ignore', cwd: os.homedir(), env: clean }).unref();
}
const writable = (dir) => { const f = path.join(dir, `.sceneclaw-${process.pid}`); try { fs.writeFileSync(f, ''); fs.rmSync(f); return true; } catch { return false; } };

export class AppUpdate {
  // engine: electron-updater's autoUpdater. made: what this app was built from (scripts/fingerprint.js). latest(): the newest version, for who cannot update
  // here. settings: { get(), set(patch) }. changed(): the menu has to be drawn again
  constructor({ version, made = '', kind = '', engine = null, latest, settings, log = () => {}, changed = () => {}, program = process.execPath, args = process.argv.slice(1), env = process.env, tools = {} }) {
    Object.assign(this, { version, made, kind: engine ? kind : '', engine, latest, settings, log, changed, program, args, env, tools: { installPackage, replaceFile, startAfter, writable, ...tools } });
    this.found = null; this.file = ''; this.part = 0; this.watchers = new Set(); // found: { version, bytes, stage: 'new' | 'loading' | 'ready' | 'manual' }
    if (!this.kind) return; Object.assign(engine, { autoDownload: false, autoInstallOnAppQuit: false, allowPrerelease: false, allowDowngrade: false, disableWebInstaller: true, logger: { info: (t) => log(`Updater: ${t}`), warn: (t) => log(`Updater: ${t}`), error: (t) => log(`Updater: ${String(t).slice(0, 600)}`) } });
    engine.getOrCreateStagingUserId = async () => '00000000-0000-0000-0000-000000000000'; // by default it makes a number for this computer and sends it with every question
    engine.on('error', () => {}); engine.on('download-progress', (p) => { this.part = Math.min(1, (p.percent || 0) / 100); for (const w of this.watchers) w({ part: this.part, down: p.transferred || 0, total: p.total || 0, begun: true }); });
  }
  get asksPassword() { return ['deb', 'rpm'].includes(this.kind); }
  set(found) { this.found = found; this.changed(); return found; }

  // After a start: did the last update work? Returns { version, ok, asked } once, or null. asked: the user pressed Update and is waiting for it
  before() {
    const was = this.settings.get().updating; if (!was) return null; this.settings.set({ updating: null }); const ok = !newerVersion(was.version, this.version);
    if (!ok) { this.log(`The update to ${was.version} did not arrive`); this.settings.set({ stuck: was.version }); } else this.settings.set({ stuck: '' }); return { ...was, ok };
  }
  // Is there a newer desktop app? null: no, or it cannot be told
  async look() {
    if (['loading', 'ready'].includes(this.found?.stage)) return this.found;
    const byHand = async () => { try { const v = await this.latest(); return this.set(newerVersion(v, this.version) ? { version: v, bytes: 0, stage: 'manual' } : null); } catch (e) { this.log(`Looking for a new desktop app: ${e.message}`); return this.found; } };
    if (!this.kind) return byHand(); let r; try { r = await this.engine.checkForUpdates(); } catch (e) { return byHand(); } // for example a release without the files for this
    const i = r?.updateInfo; if (!r?.isUpdateAvailable) return this.set(null);
    if (this.made && i.vendor === this.made) { this.log(`${i.version} has the same desktop app`); return this.set(null); } // only the Docker image is new
    const ext = { appimage: 'AppImage', nsis: 'exe' }[this.kind] || this.kind, f = (i.files || []).find((x) => String(x.url).endsWith(`.${ext}`)); if (!f || this.settings.get().stuck === i.version) return this.set({ version: i.version, bytes: 0, stage: 'manual' });
    return this.set({ version: i.version, bytes: f.size || 0, stage: 'new' });
  }
  // Downloads it. Asked twice, both wait for the same download
  download(onProgress) {
    if (onProgress) this.watchers.add(onProgress); const over = () => this.watchers.delete(onProgress);
    if (!this.loading) {
      if (this.found?.stage === 'ready') return Promise.resolve().finally(over); this.part = 0; this.set({ ...this.found, stage: 'loading' });
      this.loading = this.engine.downloadUpdate().then((files) => { this.file = files[0]; if (this.found) this.set({ ...this.found, stage: 'ready' }); }, (e) => { if (this.found) this.set({ ...this.found, stage: 'manual' }); throw e; }).finally(() => { this.loading = null; });
    }
    return this.loading.finally(over);
  }
  // Puts it in place and arranges that the new one starts. The caller closes this program afterwards. Throws when it did not work, with `cancelled` when
  // the user closed the password window
  async install({ asked = true, again = true } = {}) {
    if (this.found?.stage !== 'ready') throw failure('Nothing was downloaded.'); const { version } = this.found;
    try {
      this.settings.set({ updating: { version, asked } }); this.log(`Installing the desktop app ${version} (${this.kind})`);
      if (this.kind === 'nsis') { if (!this.engine.install(!again, again)) throw failure('The setup did not start.'); return; } // it waits until this program is closed. When SceneClaw opens again after it, its progress bar shows (build/installer.nsh)
      if (this.kind === 'appimage') this.tools.replaceFile(this.file, this.env.APPIMAGE); else await this.tools.installPackage(this.kind, this.file);
      if (again) this.tools.startAfter(this.kind === 'appimage' ? this.env.APPIMAGE : this.program, this.args, { env: this.env });
    } catch (e) { this.settings.set({ updating: null }); this.log(`The update to ${version} failed: ${e.message}`); if (!e.cancelled) this.set({ ...this.found, stage: 'manual' }); throw e; }
  }
  // The program is closing anyway: a downloaded update goes in now, when nothing has to be asked for it
  async atQuit() {
    if (this.found?.stage !== 'ready' || this.asksPassword || this.settings.get().noUpdateChecks) return false;
    if (this.kind === 'nsis' && !this.tools.writable(path.dirname(this.program))) return false; // installed for everyone: Windows would ask for permission
    try { await this.install({ asked: false, again: false }); return true; } catch { return false; }
  }
}
