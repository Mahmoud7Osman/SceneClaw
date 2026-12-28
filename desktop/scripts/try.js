// Starts the finished program once and checks that its first page opens (./build.sh --try). It uses its own settings folder and a container name
// that does not exist, so it never touches a real SceneClaw, and it installs nothing.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), out = path.join(here, 'release'), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function program() {
  if (process.platform === 'win32') return path.join(out, 'win-unpacked/SceneClaw.exe');
  if (process.platform === 'linux') return path.join(out, 'linux-unpacked/sceneclaw');
  const app = path.join(out, process.arch === 'arm64' ? 'mac-arm64' : 'mac', 'SceneClaw Studio.app/Contents/MacOS');
  return path.join(app, fs.readdirSync(app)[0]);
}
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sceneclaw-try-')), config = path.join(tmp, 'config'), data = path.join(tmp, 'data'), name = `sceneclaw-try-${process.pid}`;
fs.mkdirSync(config); fs.copyFileSync(path.join(here, 'config/images.json'), path.join(config, 'images.json'));
fs.writeFileSync(path.join(config, 'container.json'), JSON.stringify({ name, port: 9898, dataVolume: `${name}-data`, glbVolume: `${name}-glb` }));

let cmd = program(), args = [`--user-data-dir=${data}`, '--remote-debugging-port=0'];
if (process.platform === 'linux') {
  if (process.env.CI) args.push('--no-sandbox'); // build machines do not allow Chromium's sandbox
  if (spawnSync('sh', ['-c', 'command -v xvfb-run']).status === 0) { args = ['-a', cmd, ...args]; cmd = 'xvfb-run'; } // on a screen nobody sees
}
// XDG_DATA_HOME: adds nothing to this user's app menu
const group = process.platform !== 'win32', env = { ...process.env, SCENECLAW_CONFIG_DIR: config, XDG_DATA_HOME: path.join(tmp, 'share') }; let said = '', ended = null;
const child = spawn(cmd, args, { env, detached: group, stdio: ['ignore', 'pipe', 'pipe'] });
child.stdout.on('data', (d) => { said += d; }); child.stderr.on('data', (d) => { said += d; });
child.on('error', (e) => { ended = e.message; }); child.on('exit', (code, signal) => { ended = `it closed by itself (${signal || code})`; });

async function pageText() {
  const port = fs.readFileSync(path.join(data, 'DevToolsActivePort'), 'utf8').split('\n')[0];
  const page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((p) => p.url.startsWith('launcher:')); if (!page) return '';
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  try {
    return await new Promise((yes, no) => {
      ws.onerror = () => no(new Error('no answer')); setTimeout(() => no(new Error('no answer')), 3000).unref();
      ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: 'document.body.innerText', returnByValue: true } }));
      ws.onmessage = (m) => yes(JSON.parse(m.data).result?.result?.value || '');
    });
  } finally { ws.close(); }
}
function stop() {
  if (ended) return;
  if (group) { try { process.kill(-child.pid, 'SIGTERM'); } catch { /* already gone */ } } else spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F']);
}
let text = ''; const until = Date.now() + 60_000;
// The two pages a computer without this container can show: the setup question, or the guide to Docker
while (!ended && Date.now() < until && !/Welcome to SceneClaw|needs Docker|Docker/.test(text)) { await sleep(300); text = await pageText().catch(() => text); }
const good = /Welcome to SceneClaw|Docker/.test(text); stop(); await sleep(1500);
try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 400 }); } catch { /* Windows may still hold a file */ }
if (good) { console.log(`The program opens: "${text.trim().split('\n').filter(Boolean).slice(0, 2).join(' / ')}"`); process.exit(0); }
console.error(`The program did not open its first page: ${ended || 'nothing after 60 seconds'}\n${text}\n${said.slice(-3000)}`); process.exit(1);
