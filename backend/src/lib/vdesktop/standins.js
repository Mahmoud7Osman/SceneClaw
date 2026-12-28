// Stand-ins: what the narration shows and this fresh machine does not have, made off camera (session.js `prepare`). Only inside the desktop's own Home
// (a folder thrown away after the run), with made-up contents; a file that is already there keeps its contents. Also: which programs are here.
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';

const MAX_ITEMS = 40; const MAX_CONTENT = 100_000;
const within = (dir, file) => file === dir || file.startsWith(dir + path.sep);
const modeOf = (m) => { if (m == null || m === '') return null; const s = String(m).trim(); if (!/^0?[0-7]{3}$/.test(s)) throw new Error(`“${s}” is not a mode like 600 or 755`); return parseInt(s, 8); };
// where a path really leads once links are followed: of the deepest part of it that exists
const realOf = (file) => { for (let p = file; ; p = path.dirname(p)) { try { fs.lstatSync(p); return fs.realpathSync(p); } catch (e) { if (p === path.dirname(p) || fs.existsSync(p)) throw e; try { if (fs.lstatSync(p).isSymbolicLink()) throw new Error('it is a broken link'); } catch (x) { if (x.code !== 'ENOENT' && x.code !== 'ENOTDIR') throw x; } } } };

export function makeStandIns(home, list) {
  const out = { made: [], there: [], missing: [] }; const root = fs.realpathSync(home);
  for (const it of (Array.isArray(list) ? list : []).slice(0, MAX_ITEMS)) {
    const given = String(it?.path || '').trim(); if (!given) continue;
    const file = path.resolve(home, given.replace(/^(~|\$HOME)(\/|$)/, '')); const name = within(home, file) ? `~/${path.relative(home, file)}` : file;
    try {
      if (!within(home, file)) { if (fs.existsSync(file)) out.there.push(name); else out.missing.push(`${name} (outside your Home: it cannot be made)`); continue; }
      const mode = modeOf(it.mode);
      if (!within(root, realOf(file))) throw new Error('it leads outside your Home');
      const is = fs.existsSync(file);
      if (!is && it.folder) fs.mkdirSync(file, { recursive: true });
      else if (!is) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, String(it.content ?? '').slice(0, MAX_CONTENT), { flag: 'wx' }); }
      if (mode != null) fs.chmodSync(file, mode);
      (is ? out.there : out.made).push(mode == null ? name : `${name} (mode ${mode.toString(8).padStart(3, '0')})`);
    } catch (e) { out.missing.push(`${name}: ${e.message}`); }
  }
  return out;
}

// -> the programs of the list that the shell would not find (builtins count as found)
export async function missingCommands(names, env) {
  const list = [...new Set((Array.isArray(names) ? names : []).map((n) => String(n).trim()).filter((n) => /^[\w.+-]{1,60}$/.test(n)))].slice(0, MAX_ITEMS);
  const found = await Promise.all(list.map((n) => new Promise((ok) => execFile('bash', ['-c', 'command -v -- "$0" >/dev/null 2>&1', n], { env, timeout: 10_000 }, (e) => ok(!e)))));
  return list.filter((_, i) => !found[i]);
}
