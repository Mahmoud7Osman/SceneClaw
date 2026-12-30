// SceneClaw Arena, the small game behind the logo of every Web Interface page: its files, at /webapp/_arena/ (behind the same login as the pages).
// The page opens it in a frame only when somebody asked for it and removes the frame at the end, which frees all of it; "no-store" keeps it out of the browser's cache as well.
// The game is fixed code. Its policy (connect-src 'none') does not let it ask for anything itself: the project's canvas (arenacity.js) and what the towers show are handed
// over by the page around it, which only has what it may show itself.
import fs from 'node:fs';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import express from 'express';

const gzip = promisify(zlib.gzip), at = (p) => new URL(p, import.meta.url), THREE = (f) => at(`../../../core/node_modules/three/build/${f}`); // three.js comes with core (the ThreeD Video Node uses it, too)
const FILES = { 'crab.js': at('../../../frontend/src/lib/crab.js'), 'three.module.js': THREE('three.module.js'), 'three.core.js': THREE('three.core.js') }; // crab.js: the logo's shapes, the one the editor uses
for (const f of ['main', 'city', 'shows', 'world', 'crabs', 'things', 'light', 'nodes', 'keys', 'sound', 'guns']) FILES[`${f}.js`] = at(`./arena/${f}.js`);
const CSP = "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'";

export function arenaRoutes() {
  const r = express.Router({ strict: true });
  r.get('/', (q, res) => send(q, res, at('./arena/index.html'), 'text/html'));
  r.get('/:file', (q, res) => { const f = Object.hasOwn(FILES, q.params.file) && FILES[q.params.file]; return f ? send(q, res, f, 'text/javascript') : res.sendStatus(404); });
  return r;
}
async function send(q, res, file, type) {
  try {
    let body = await fs.promises.readFile(file); res.set({ 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store', 'Content-Security-Policy': CSP, 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', Vary: 'Accept-Encoding' });
    if (/\bgzip\b/.test(q.headers['accept-encoding'] || '')) { body = await gzip(body, { level: 5 }); res.set('Content-Encoding', 'gzip'); } res.send(body);
  } catch { res.sendStatus(404); }
}
