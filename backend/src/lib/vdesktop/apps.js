// Programs of this computer that can be added to a machine's dock (machines.js keeps their ids): found through their desktop entries, which give the
// name, the icon and the command. The ones every desktop has (desktop.js APPS) are not offered again. An added app runs with the desktop's own HOME, so
// it starts with settings of its own, never the person's.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { onPath } from './dirs.js';

const ID = /^[\w][\w.+-]*$/;
export const MAX_ADDED = 8; // more would not fit next to the usual icons
// always there under another name, or part of the desktop itself; a second terminal program would be mistaken for the desktop's own
const NOT_OFFERED = /^(code|codium|vscodium|chromium|chromium-browser|google-chrome.*|qterminal.*|com\.obsproject\.Studio|plank|picom|x11vnc|tvncviewer|browser|terminal|editor|obs|slides|sceneclaw-.*)$/i;
const folders = () => [path.join(os.homedir(), '.local', 'share', 'applications'), '/usr/local/share/applications', '/usr/share/applications'];

// Exec= as a list of arguments: quotes and backslashes undone, the places for files (%U…) left out. null = a form that is not understood
export function execArgs(line) {
  const out = []; let cur = ''; let any = false; let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '\\') { cur += line[++i] ?? ''; any = true; }
    else if (c === '"') { quoted = !quoted; any = true; }
    else if (/\s/.test(c) && !quoted) { if (any) out.push(cur); cur = ''; any = false; }
    else { cur += c; any = true; }
  }
  if (quoted) return null;
  if (any) out.push(cur);
  const args = out.filter((a) => !/^%[a-zA-Z]$/.test(a)).map((a) => a.replace(/%%/g, '%'));
  while (args.at(-1) === '--') args.pop();
  return args;
}
function readEntry(file, id) {
  let text; try { text = fs.readFileSync(file, 'utf8'); } catch { return null; }
  const main = text.split(/^\[(?!Desktop Entry\])/m)[0]; const get = (k) => main.match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1].trim();
  if (get('Type') !== 'Application' || /^true$/i.test(get('NoDisplay') || '') || /^true$/i.test(get('Hidden') || '') || /^true$/i.test(get('Terminal') || '')) return { hidden: true };
  const args = execArgs(get('Exec') || ''); if (!args?.length || !get('Name')) return { hidden: true };
  const prog = args[0] === 'env' ? args.slice(1).find((a) => !/^[A-Za-z_]\w*=/.test(a)) : args[0];
  if (!prog || !(path.isAbsolute(prog) ? fs.existsSync(prog) : onPath(prog))) return { hidden: true };
  if (/^foot(client)?$/.test(path.basename(prog))) return { hidden: true }; // Wayland only: this screen is X11
  const base = path.basename(prog); const generic = /^(sh|bash|wine|python[\d.]*|java|flatpak)$/.test(base);
  return {
    id, label: get('Name'), about: get('Comment') || get('GenericName') || '', icon: get('Icon') || '', entries: [id], extra: true, web: /\bWebBrowser\b/.test(get('Categories') || ''),
    bin: get('StartupWMClass') || (generic ? '' : base), // how its window is recognised (its class); '' = learnt when it opens (desktop.js openApp)
    comm: base, exec: () => args[0], args: () => args.slice(1), loads: 3,
  };
}
let cache = null;
function all() {
  if (cache && Date.now() - cache.at < 15000) return cache.map;
  const map = new Map();
  for (const dir of folders()) { // the first folder that has an entry decides about it, also when it hides it
    let names = []; try { names = fs.readdirSync(dir); } catch { continue; }
    for (const f of names) {
      if (!f.endsWith('.desktop')) continue;
      const id = f.slice(0, -8); if (!ID.test(id) || NOT_OFFERED.test(id) || map.has(id)) continue;
      const app = readEntry(path.join(dir, f), id); if (app) map.set(id, app);
    }
  }
  cache = { at: Date.now(), map }; return map;
}
export const addedApp = (id) => { const a = all().get(String(id)); return a && !a.hidden ? a : null; }; // null: not installed (any more)
export const listApps = () => [...all().values()].filter((a) => !a.hidden).map((a) => ({ id: a.id, name: a.label, about: a.about })).sort((a, b) => a.name.localeCompare(b.name));
export const cleanApps = (ids) => [...new Set((Array.isArray(ids) ? ids : []).map(String).filter((id) => ID.test(id) && !NOT_OFFERED.test(id)))].slice(0, MAX_ADDED);

// the picture of an app, for the node's side panel
const SIZES = ['scalable', '128x128', '96x96', '64x64', '256x256', '48x48', '512x512', '32x32'];
export function iconFile(id) {
  const icon = addedApp(id)?.icon; if (!icon) return null;
  const there = (f) => { try { return fs.statSync(f).isFile() && /\.(png|svg)$/i.test(f) ? f : null; } catch { return null; } };
  if (path.isAbsolute(icon)) return there(icon);
  const name = path.basename(icon).replace(/\.(png|svg|xpm)$/i, '');
  for (const root of [path.join(os.homedir(), '.local/share/icons'), '/usr/local/share/icons', '/usr/share/icons']) for (const size of SIZES) for (const ext of ['svg', 'png']) { const f = there(path.join(root, 'hicolor', size, 'apps', `${name}.${ext}`)); if (f) return f; }
  for (const ext of ['png', 'svg']) { const f = there(`/usr/share/pixmaps/${name}.${ext}`) || there(`/usr/share/icons/Adwaita/scalable/apps/${name}.${ext}`) || there(`/usr/share/icons/breeze/apps/48/${name}.${ext}`); if (f) return f; }
  return null;
}
