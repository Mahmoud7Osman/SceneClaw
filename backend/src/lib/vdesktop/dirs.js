// Where the virtual desktops keep things. Imports nothing of the app, so desktop.js, profile.js and machines.js can all use it.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Sign-ins, your desktop's files and saved machines. Normally outside the data home. The Docker image puts them on the /data volume
// (SCENECLAW_VDESKTOP_DATA), so they survive a new container; agents' file tools are then refused most of that folder (claude.js).
export const localData = () => process.env.SCENECLAW_VDESKTOP_DATA || path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'sceneclaw');
export const deskRoot = () => path.join(localData(), 'desk'); // where desktops that are thrown away, and machines in use, have their folders
export const editorData = (home) => path.join(home, '.config', 'sceneclaw-code'); // the desktop's VS Code: its settings…
export const editorExtensions = (home) => path.join(editorData(home), 'extensions'); // …and its extensions

// where a program is on the PATH (undefined: not installed)
export const onPath = (name) => (process.env.PATH || '').split(':').map((d) => path.join(d, name)).find((f) => { try { fs.accessSync(f, fs.constants.X_OK); return fs.statSync(f).isFile(); } catch { return false; } });

const running = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
// A new throw-away folder for one desktop (its HOME, unless it has a kept one, and its browser profiles). On disk rather than in /tmp, which is often
// held in memory. Those of a backend that is no longer running are removed.
export function newScratch() {
  const root = deskRoot(); fs.mkdirSync(root, { recursive: true, mode: 0o700 });
  for (const name of fs.readdirSync(root)) {
    if (!name.startsWith('clean-')) continue;
    let owner = ''; try { owner = fs.readFileSync(path.join(root, name, 'owner'), 'utf8'); } catch { continue; } // being made
    const [host, pid] = owner.split(':');
    if (host === os.hostname() && !running(Number(pid))) fs.rmSync(path.join(root, name), { recursive: true, force: true });
  }
  const dir = fs.mkdtempSync(path.join(root, 'clean-')); fs.writeFileSync(path.join(dir, 'owner'), `${os.hostname()}:${process.pid}`);
  return dir;
}
