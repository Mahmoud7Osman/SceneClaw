// Takes the logo from the editor, so there is one source: the living crab (ui/crab.js) and, when they are missing or older, the app icons in build/
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), app = path.join(here, '../frontend');
fs.copyFileSync(path.join(app, 'src/lib/crab.js'), path.join(here, 'ui/crab.js'));
const svg = path.join(app, 'public/logo.svg'), build = path.join(here, 'build'), time = (f) => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };
// icon.png for Windows and Mac; icons/ for Linux, whose icon themes only know these sizes
const wanted = [['icon.png', 1024], ...[16, 24, 32, 48, 64, 128, 256, 512].map((n) => [`icons/${n}x${n}.png`, n])].map(([f, n]) => [path.join(build, f), n]);
const old = wanted.filter(([f]) => time(svg) > time(f));
if (old.length) try {
  fs.mkdirSync(path.join(build, 'icons'), { recursive: true });
  for (const [f, n] of old) execFileSync('inkscape', [svg, '-w', String(n), '-h', String(n), '-o', f], { stdio: 'ignore' }); console.log('Icons made from logo.svg');
} catch {
  if (wanted.some(([f]) => !time(f))) throw new Error('An icon in desktop/build is missing, and Inkscape is needed to make it');
  console.warn('logo.svg is newer than the icons in desktop/build. Install Inkscape to update them.');
}
