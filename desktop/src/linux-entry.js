// Linux docks and taskbars do not ask a window for its icon: they look for an installed app entry with the window's name (sceneclaw.desktop).
// The deb and rpm install one. An AppImage or `npm start` installs nothing, so the launcher adds an entry for this user, and takes it away again
// once an installed one exists. An entry the user made is never touched.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ID = 'sceneclaw', MARK = 'X-SceneClaw-Launcher=true';
const text = (v) => v.replace(/\\/g, '\\\\').replace(/[\r\n]/g, ' ');                       // a plain value
const word = (v) => text(`"${v.replace(/(["`$\\])/g, '\\$1')}"`).replace(/%/g, '%%');       // one word of the command line

export function linuxEntry({ command, icon, env = process.env }) {
  const own = path.isAbsolute(env.XDG_DATA_HOME || '') ? env.XDG_DATA_HOME : path.join(env.HOME || os.homedir(), '.local/share');
  const file = path.join(own, `applications/${ID}.desktop`), png = path.join(own, `icons/hicolor/512x512/apps/${ID}.png`);
  let now = null; try { now = fs.readFileSync(file, 'utf8'); } catch { /* none yet */ }
  if (now !== null && !now.includes(MARK)) return 'yours';
  if ((env.XDG_DATA_DIRS || '/usr/local/share:/usr/share').split(':').some((d) => d && path.resolve(d) !== path.resolve(own) && fs.existsSync(path.join(d, `applications/${ID}.desktop`)))) {
    if (now !== null) { fs.rmSync(file, { force: true }); fs.rmSync(png, { force: true }); } return 'installed';
  }
  const entry = ['[Desktop Entry]', 'Type=Application', 'Name=SceneClaw Studio', 'Comment=Make videos with AI agents on a canvas of nodes', `Exec=${command.map(word).join(' ')}`,
    `TryExec=${text(command[0])}`, `Icon=${text(png)}`, 'Terminal=false', 'Categories=AudioVideo;', `StartupWMClass=${ID}`, MARK, ''].join('\n'); // TryExec: the entry hides when the program is deleted
  const image = fs.readFileSync(icon); let same = false; try { same = fs.readFileSync(png).equals(image); } catch { /* none yet */ }
  if (!same) { fs.mkdirSync(path.dirname(png), { recursive: true }); fs.writeFileSync(png, image); }
  if (now === entry) return 'there'; fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, entry); return 'added';
}
