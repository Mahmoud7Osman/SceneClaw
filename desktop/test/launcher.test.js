import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import { badPort, describe, meaning, progressOf, runArgs, tagged } from '../src/docker.js';
import { Flow } from '../src/flow.js';
import { dockerHelp, judgeGpu, parseSmi } from '../src/system.js';

const base = { name: 'sceneclaw', image: 'mahmoud9osman/sceneclaw', mounts: ['sceneclaw-data:/data', 'sceneclaw-glb:/glb-pack'] };
test('docker run has no limits unless asked for', () => {
  const plain = runArgs(base); assert.ok(!plain.some((a) => /^--(memory|cpus|cpuset|pids|shm|ulimit|device-|gpus|restart|privileged)/.test(a))); assert.equal(plain.at(-1), 'mahmoud9osman/sceneclaw:latest'); assert.ok(plain.includes('127.0.0.1:9898:9898'));
  const all = runArgs({ ...base, gpu: true, cpus: 4, memoryGb: 8, port: 9908 }).join(' '); for (const x of ['--gpus all', '--cpus 4', '--memory 8g', '127.0.0.1:9908:9908', 'FRONTEND_PORT=9908']) assert.ok(all.includes(x), x);
});
test('secrets are named, never written, in the command', () => { const a = runArgs({ ...base, env: { ANTHROPIC_API_KEY: 'sk-secret' } }); assert.ok(a.includes('ANTHROPIC_API_KEY')); assert.ok(!a.join(' ').includes('sk-secret')); });
test('only the network option opens the port', () => { assert.ok(!runArgs(base).join(' ').includes('0.0.0.0')); const n = runArgs({ ...base, network: true }).join(' '); assert.ok(n.includes('0.0.0.0:9898:9898') && n.includes('SCENECLAW_ALLOW_ALL_ORIGINS=1')); });
test('a container made by hand is understood, and can be made again', () => {
  const c = describe({ Id: '1', Name: '/sceneclaw', Image: 'sha256:a', Config: { Image: 'x/sceneclaw', Env: ['PATH=/bin', 'SCENECLAW_HOME=/data', 'FISH_API_KEY=k=1'] }, State: { Running: true }, HostConfig: { PortBindings: { '9898/tcp': [{ HostIp: '127.0.0.1', HostPort: '7000' }], '9988/tcp': [{ HostIp: '', HostPort: '9988' }] }, RestartPolicy: { Name: 'unless-stopped' }, DeviceRequests: [{ Capabilities: [['gpu']] }], NanoCpus: 2e9, Memory: 4 * 2 ** 30 }, Mounts: [{ Type: 'volume', Name: 'sceneclaw-data', Destination: '/data', RW: true }, { Type: 'bind', Source: '/m', Destination: '/glb-pack', RW: false }] }, ['PATH=/bin', 'SCENECLAW_HOME=/data']);
  assert.deepEqual([c.port, c.gpu, c.cpus, c.memoryGb, c.network, c.restart], [7000, true, 2, 4, false, 'unless-stopped']); assert.deepEqual(c.env, { FISH_API_KEY: 'k=1' }); assert.deepEqual(c.ports, ['9988:9988/tcp']); assert.deepEqual(c.mounts, ['sceneclaw-data:/data', '/m:/glb-pack:ro']);
});
test('what Docker says is understood', () => {
  for (const [why, text] of Object.entries({ denied: 'permission denied while trying to connect to the Docker daemon socket at unix:///var/run/docker.sock', stopped: 'error during connect: Get "http://%2F%2F.%2Fpipe%2FdockerDesktopLinuxEngine/v1.51/info": open //./pipe/dockerDesktopLinuxEngine: The system cannot find the file specified.', port: 'Bind for 127.0.0.1:9898 failed: port is already allocated',
    gpu: 'could not select device driver "" with capabilities: [[gpu]]', unpublished: 'errors:\ndenied: requested access to the resource is denied\nunauthorized: authentication required', platform: 'no matching manifest for linux/arm64/v8 in the manifest list entries', disk: 'write /x: no space left on device', offline: 'dial tcp: lookup registry-1.docker.io: no such host', limit: 'toomanyrequests: You have reached your pull rate limit' })) assert.equal(meaning(text), why, text);
});
test('names and ports', () => { assert.equal(tagged('a/b'), 'a/b:latest'); assert.equal(tagged('a/b:1'), 'a/b:1'); assert.equal(tagged('host:5000/a'), 'host:5000/a:latest'); for (const p of [80, 9899, 9988, 70000, NaN]) assert.ok(badPort(p)); assert.ok(!badPort(9898)); });
test('the download never goes backwards', () => {
  const b = progressOf({ aaaaaaaaaaaa: 100, bbbbbbbbbbbb: 300 }), seen = []; const say = (id, status, current, total) => { b.line({ id, status, progressDetail: total ? { current, total } : {} }); seen.push(b.now().part); };
  say('aaaaaaaaaaaa', 'Pulling fs layer'); say('aaaaaaaaaaaa', 'Downloading', 50, 100); say('bbbbbbbbbbbb', 'Downloading', 30, 300); say('aaaaaaaaaaaa', 'Download complete'); say('bbbbbbbbbbbb', 'Downloading', 300, 300); say('aaaaaaaaaaaa', 'Extracting', 50, 100); say('aaaaaaaaaaaa', 'Pull complete'); say('bbbbbbbbbbbb', 'Pull complete');
  assert.deepEqual(seen, [...seen].sort((x, y) => x - y)); assert.ok(Math.abs(seen.at(-1) - 1) < 1e-9);
});
test('the graphics card', () => {
  const card = parseSmi('NVIDIA GeForce RTX 3060 Ti, 620.85.02, 8192\n'); assert.deepEqual(card, { name: 'NVIDIA GeForce RTX 3060 Ti', driver: '620.85.02', memoryGb: 8 }); assert.equal(parseSmi('NVIDIA-SMI has failed'), null); const is = (o) => judgeGpu(o).state;
  assert.equal(is({ platform: 'linux', card, docker: { nvidia: true } }), 'ready'); assert.equal(is({ platform: 'linux', card, docker: { nvidia: false } }), 'no-toolkit'); assert.equal(is({ platform: 'linux', card, docker: { nvidia: true, desktop: true } }), 'no-toolkit'); assert.equal(is({ platform: 'linux', present: true }), 'no-driver'); assert.equal(is({ platform: 'linux' }), 'none'); assert.equal(is({ platform: 'darwin', card }), 'none');
  assert.equal(is({ platform: 'win32', card, docker: { kernel: '6.6.87.2-microsoft-standard-WSL2' } }), 'ready'); assert.equal(is({ platform: 'win32', card, docker: { kernel: '6.10.14-linuxkit' } }), 'no-toolkit'); assert.equal(is({ platform: 'win32', card: { ...card, driver: '551.23' } }), 'old-driver');
});
test('the Docker page names what is missing', () => {
  const st = (o) => dockerHelp({ platform: 'win32', problem: 'missing', ...o }).steps.map((s) => s.state).join(' ');
  assert.equal(st({ facts: { build: 26100, virtualization: true, wsl: '2.6.1', home: 'C:\\x' } }), 'ok ok ok ok todo'); assert.equal(st({ facts: { build: 19041, virtualization: false, wsl: '2.0.9' } }), 'todo todo todo todo todo'); assert.equal(st({}), 'unknown unknown todo todo todo');
  for (const platform of ['win32', 'darwin', 'linux']) for (const problem of ['missing', 'stopped', 'denied', 'windows-containers']) { const h = dockerHelp({ platform, problem }); assert.ok(h.title && h.steps.length, `${platform} ${problem}`); }
});
test('images.json has both images', () => { const i = JSON.parse(fs.readFileSync(new URL('../config/images.json', import.meta.url))); assert.ok(i['gpu-enabled'] && i['cpu-only']); });

// ---- the flow, with a pretend Docker ----
function pretend({ containers = {}, images = {}, published = {}, fail = {} } = {}) {
  const log = []; const d = {
    log, containers, check: async () => ({ ok: true, info: { arch: 'amd64', memory: 0 } }), inspect: async (n) => containers[n] || null, imageId: async (i) => images[i] || '', published: async (i) => ({ state: published[i] || 'no', archs: ['amd64'], sizes: {}, bytes: 5 }),
    pull: async (i) => { log.push(`pull ${i}`); if (fail.pull) throw fail.pull; images[i] = `id-${i}`; return 'api'; }, create: async (o) => { log.push(`run ${o.image} gpu=${o.gpu} port=${o.port}`); containers[o.name] = { name: o.name, image: o.image, imageId: `id-${o.image}`, running: !fail.create, isSceneClaw: true, launcher: 'x', port: o.port, gpu: o.gpu, mounts: o.mounts, env: o.env }; if (fail.create) throw fail.create; },
    start: async (n) => { log.push(`start ${n}`); if (fail.start) throw fail.start; containers[n].running = true; }, stop: async (n) => { log.push(`stop ${n}`); containers[n].running = false; }, rename: async (a, b) => { log.push(`rename ${a} ${b}`); containers[b] = { ...containers[a], name: b }; delete containers[a]; }, remove: async (n) => { log.push(`rm ${n}`); delete containers[n]; }, has: async () => !fail.login, run: async () => ({ ok: true }), logs: async () => 'last words',
  };
  const pages = [], opened = [], flow = new Flow({ docker: d, images: { 'cpu-only': 'cpu', 'gpu-enabled': 'gpu' }, container: { name: 'sceneclaw', port: 9898, dataVolume: 'd', glbVolume: 'g' }, show: (s) => pages.push(s), openHome: async (u) => opened.push(u), minimum: 0, gpuFinder: async () => ({ state: 'ready', text: 'card' }) });
  flow.ready = async (turn, port, name) => { if (fail.ready) { flow.problem(turn, 'It stopped', 'x'); return false; } return !!containers[name]; }; return { flow, d, pages, opened, last: () => pages.at(-1) };
}
const old = (more) => ({ name: 'sceneclaw', image: 'cpu', imageId: 'id-old', running: true, isSceneClaw: true, port: 9898, gpu: false, mounts: ['mine:/data'], env: { KEY: '1' }, ...more }), err = (why) => Object.assign(new Error(why), { why });
test('an existing SceneClaw starts at once, without a setup page or a download', async () => { const t = pretend({ containers: { sceneclaw: old({ running: false }) } }); await t.flow.start(); assert.deepEqual(t.d.log, ['start sceneclaw']); assert.deepEqual(t.opened, ['http://127.0.0.1:9898/']); assert.ok(t.pages.every((p) => p.view === 'loading')); });
test('nothing installed: the setup page, with the graphics card chosen', async () => { const t = pretend({ published: { cpu: 'yes' } }); await t.flow.start(); assert.equal(t.last().view, 'setup'); assert.equal(t.last().choice.mode, 'gpu'); assert.ok(t.last().gpuImageMissing); assert.deepEqual(t.d.log, []); });
test('GPU: its own image when it is published, else the standard one with the card', async () => {
  let t = pretend({ published: { cpu: 'yes', gpu: 'yes' } }); await t.flow.start(); assert.equal(await t.flow.install({ mode: 'gpu', port: 38981 }), ''); assert.deepEqual(t.d.log, ['pull gpu', 'run gpu gpu=true port=38981']);
  t = pretend({ published: { cpu: 'yes' } }); await t.flow.start(); await t.flow.install({ mode: 'gpu', port: 38981 }); assert.deepEqual(t.d.log, ['pull cpu', 'run cpu gpu=true port=38981']); assert.equal(t.opened.length, 1);
});
test('a change keeps the data and settings, and removes the old container only when the new one works', async () => {
  const t = pretend({ containers: { sceneclaw: old() }, published: { cpu: 'yes', gpu: 'yes' } }); await t.flow.change(); assert.ok(t.last().changing); await t.flow.install({ mode: 'gpu', port: 38981 });
  assert.deepEqual(t.d.log, ['pull gpu', 'stop sceneclaw', 'rename sceneclaw sceneclaw-previous', 'run gpu gpu=true port=38981', 'rm sceneclaw-previous']); assert.deepEqual([t.d.containers.sceneclaw.mounts, t.d.containers.sceneclaw.env], [['mine:/data'], { KEY: '1' }]);
});
for (const what of ['create', 'ready']) test(`a change that fails (${what}) brings the old container back`, async () => { const t = pretend({ containers: { sceneclaw: old() }, published: { cpu: 'yes', gpu: 'yes' }, fail: { [what]: err('gpu') } }); await t.flow.change(); await t.flow.install({ mode: 'gpu', port: 38981 }); assert.equal(t.d.containers.sceneclaw.imageId, 'id-old'); assert.ok(!t.d.containers['sceneclaw-previous']); assert.equal(t.last().view, 'problem'); assert.equal(t.opened.length, 0); });
test('closed in the middle of a change: the old container returns', async () => { const t = pretend({ containers: { 'sceneclaw-previous': old({ name: 'sceneclaw-previous', running: false }) } }); await t.flow.start(); assert.deepEqual(t.d.log, ['rename sceneclaw-previous sceneclaw', 'start sceneclaw']); assert.equal(t.opened.length, 1); });
test('the card is gone: go on without it', async () => { const t = pretend({ containers: { sceneclaw: old({ running: false, gpu: true }) }, published: { cpu: 'yes' }, fail: { start: err('gpu') } }); await t.flow.start(); assert.equal(t.last().buttons[0][0], 'no-gpu'); await t.flow.act('no-gpu'); assert.ok(t.d.log.includes('run cpu gpu=false port=9898')); assert.equal(t.opened.length, 1); });
test('no internet, but the image is here: it is used', async () => { const t = pretend({ published: { cpu: 'yes' }, images: { cpu: 'x' }, fail: { pull: err('offline') } }); await t.flow.start(); await t.flow.install({ mode: 'cpu', port: 38981 }); assert.equal(t.opened.length, 1); });
test('sharing on the network needs a password, and a version that has a login', async () => {
  const t = pretend({ published: { cpu: 'yes' }, fail: { login: true } }); await t.flow.start(); assert.match(await t.flow.install({ mode: 'cpu', port: 38981, network: true, password: 'short' }), /8 characters/); assert.deepEqual(t.d.log, []);
  await t.flow.install({ mode: 'cpu', port: 38981, network: true, password: 'long enough' }); assert.match(t.last().title, /cannot be shared/); assert.ok(!t.d.log.some((l) => l.startsWith('run')));
});
test('another program’s container is left alone', async () => { const t = pretend({ containers: { sceneclaw: old({ isSceneClaw: false }) } }); await t.flow.start(); assert.equal(t.last().view, 'problem'); assert.deepEqual(t.d.log, []); });
test('no update: says so and touches nothing', async () => { const t = pretend({ containers: { sceneclaw: old({ imageId: 'id-cpu' }) }, published: { cpu: 'yes' } }); await t.flow.update(); assert.match(t.last().title, /newest/); assert.deepEqual(t.d.log, ['pull cpu']); });

// ---- updates ----
const { newerVersion, place, plainVersion, Updates } = await import('../src/updates.js');
test('where an image is asked for, and which version is newer', () => {
  assert.deepEqual(place('a/b'), { host: 'registry-1.docker.io', name: 'a/b', tag: 'latest' }); assert.deepEqual(place('ghcr.io/a/b:1.2'), { host: 'ghcr.io', name: 'a/b', tag: '1.2' }); assert.deepEqual(place('localhost:5000/b'), { host: 'localhost:5000', name: 'b', tag: 'latest' }); assert.equal(place('node').name, 'library/node'); assert.equal(place('a/b@sha256:1'), null);
  for (const [x, y, yes] of [['0.1.10', '0.1.9', true], ['v1.0.0', '1.0.0', false], ['1.0.0', '1.0.0-beta.1', true], ['1.0.0-beta.1', '1.0.0', false], ['', '1.0.0', false], ['edge', '1.0.0', false]]) assert.equal(newerVersion(x, y), yes, `${x} > ${y}`); assert.equal(plainVersion('edge'), ''); assert.equal(plainVersion('v1.2.0'), '1.2.0');
});
// a registry like Docker Hub: a visitor needs a pass, an index leads to one image per processor
function registry({ tags = {}, version = '1.2.0' } = {}) {
  const calls = [], body = (o, more) => new Response(JSON.stringify(o), { status: 200, headers: more });
  const get = async (url, o = {}) => {
    const u = new URL(url); calls.push(`${o.method || 'GET'} ${u.pathname}`); if (u.host === 'auth.test') return body({ token: 'pass' });
    if (o.headers?.Authorization !== 'Bearer pass') return new Response('', { status: 401, headers: { 'www-authenticate': 'Bearer realm="https://auth.test/token",service="hub"' } });
    const m = /^\/v2\/(.+)\/(manifests|blobs)\/(.+)$/.exec(u.pathname); if (m[3] === 'latest') return tags[m[1]] ? new Response(null, { status: 200, headers: { 'docker-content-digest': tags[m[1]] } }) : new Response('', { status: 404 });
    if (m[3] === 'cfg') return body({ rootfs: { diff_ids: ['a', 'b', 'c'] }, config: { Labels: { 'org.opencontainers.image.version': version } } }); if (m[3] === 'amd') return body({ config: { digest: 'cfg' }, layers: [{ size: 1000 }, { size: 20 }, { size: 3 }] });
    return body({ manifests: [{ digest: 'proof', platform: { os: 'unknown', architecture: 'unknown' } }, { digest: 'arm', platform: { os: 'linux', architecture: 'arm64' } }, { digest: 'amd', platform: { os: 'linux', architecture: 'amd64' } }] });
  };
  return { calls, updates: new Updates({ fetch: get }) };
}
const mine = (more) => ({ imageAbout: async () => ({ digests: ['old'], layers: ['a', 'x'], version: '1.1.0', ...more }) }), box = { image: 'me/app:latest', imageId: 'i' };
test('nothing new: one small question, nothing is read', async () => { const r = registry({ tags: { 'me/app': 'old' } }); assert.equal((await r.updates.look({ docker: mine(), container: box, images: ['me/app'] })).state, 'same'); assert.deepEqual(r.calls, ['HEAD /v2/me/app/manifests/latest', 'GET /token', 'HEAD /v2/me/app/manifests/latest']); });
test('something new: its version, and the size of only the missing parts', async () => { const r = registry({ tags: { 'me/app': 'new' } }); assert.deepEqual(await r.updates.look({ docker: mine(), container: box, images: ['me/app'] }), { state: 'new', image: 'me/app', digest: 'new', have: '1.1.0', version: '1.2.0', bytes: 23 }); });
test('the graphics card image counts once it is published', async () => { const go = (tags) => registry({ tags }).updates.look({ docker: mine(), container: box, images: ['me/gpu', 'me/app'] }); assert.equal((await go({ 'me/app': 'old' })).state, 'same'); assert.equal((await go({ 'me/app': 'old', 'me/gpu': 'g' })).image, 'me/gpu'); });
test('an image of your own, or another tag, is never offered an update', async () => {
  const r = registry({ tags: { 'me/app': 'new' } }), look = (container, docker = mine()) => r.updates.look({ docker, container, images: ['me/app'] }).then((x) => x.state);
  assert.equal(await look({ image: 'me/app:edge' }), 'unknown'); assert.equal(await look({ image: 'sceneclaw-studio' }), 'unknown'); assert.equal(await look(box, mine({ digests: [] })), 'unknown'); assert.deepEqual(r.calls, []);
});
const offer = (state, more = {}) => ({ look: async () => { if (state === 'fail') throw new Error('offline'); return { state, version: '1.2.0', have: '1.1.0', bytes: 34e7, digest: 'n', image: 'cpu', ...more }; } });
test('an update is shown first, and downloaded only when asked for', async () => {
  const t = pretend({ containers: { sceneclaw: old() }, published: { cpu: 'yes' } }); t.flow.updates = offer('new'); await t.flow.update(); assert.match(t.last().title, /1\.2\.0 is available/); assert.match(t.last().text, /You have 1\.1\.0.*340 MB/); assert.match(t.last().link[1], /tag\/v1\.2\.0$/); assert.deepEqual(t.d.log, []);
  await t.flow.act('get'); assert.deepEqual(t.d.log, ['pull cpu', 'stop sceneclaw', 'rename sceneclaw sceneclaw-previous', 'run cpu gpu=false port=9898', 'rm sceneclaw-previous']); assert.deepEqual(t.d.containers.sceneclaw.mounts, ['mine:/data']); assert.equal(t.opened.length, 1);
});
test('an update waits while SceneClaw is working', async () => {
  const t = pretend({ containers: { sceneclaw: old() }, published: { cpu: 'yes' } }); t.flow.updates = offer('new'); t.flow.working = async () => 2; await t.flow.update(); await t.flow.act('get'); assert.match(t.last().text, /working on 2 things/); assert.deepEqual(t.d.log, ['pull cpu']);
  await t.flow.act('start'); assert.equal(t.opened.length, 1); assert.equal(t.d.containers.sceneclaw.imageId, 'id-old'); await t.flow.act('replace'); assert.equal(t.d.containers.sceneclaw.imageId, 'id-cpu');
});
test('an update that does not start brings the old version back', async () => { const t = pretend({ containers: { sceneclaw: old() }, published: { cpu: 'yes' }, fail: { ready: true } }); t.flow.updates = offer('new'); await t.flow.update(); await t.flow.act('get'); assert.equal(t.d.containers.sceneclaw.imageId, 'id-old'); assert.match(t.last().title, /old setup is back/); });
test('the newest version downloads nothing; without an answer it is quiet', async () => {
  const t = pretend({ containers: { sceneclaw: old() }, published: { cpu: 'yes' } }); t.flow.updates = offer('same'); await t.flow.update(); assert.match(t.last().title, /newest/); assert.deepEqual(t.d.log, []); const n = t.pages.length;
  for (const s of ['fail', 'unknown']) { t.flow.updates = offer(s); assert.equal(await t.flow.look(), null); } assert.equal(t.pages.length, n);
});

// only runs on Linux, like the code it checks: that splits a list of folders at every ":", which a Windows path (C:\...) has too
test('Linux: a dock finds the icon, an installed entry wins, and an entry of the user stays', { skip: process.platform !== 'linux' }, async () => {
  const { linuxEntry } = await import('../src/linux-entry.js'), { mkdtempSync, readFileSync, writeFileSync, existsSync, mkdirSync, rmSync } = await import('node:fs'), { tmpdir } = await import('node:os'), { join } = await import('node:path');
  const t = mkdtempSync(join(tmpdir(), 'sc-entry-')), env = { XDG_DATA_HOME: join(t, 'own'), XDG_DATA_DIRS: join(t, 'sys') }, file = join(t, 'own/applications/sceneclaw.desktop'), icon = join(import.meta.dirname, '../build/icons/512x512.png');
  const go = (...command) => linuxEntry({ command, icon, env }); mkdirSync(join(t, 'sys/applications'), { recursive: true });
  assert.equal(go('/a b/100% $x.AppImage'), 'added'); const s = readFileSync(file, 'utf8');
  assert.match(s, /^Exec="\/a b\/100%% \\\\\$x\.AppImage"$/m); assert.match(s, /^TryExec=\/a b\/100% \$x\.AppImage$/m); assert.ok(existsSync(/^Icon=(.*)$/m.exec(s)[1]));
  assert.equal(go('/a b/100% $x.AppImage'), 'there'); assert.equal(go('/moved.AppImage'), 'added');
  writeFileSync(join(t, 'sys/applications/sceneclaw.desktop'), ''); assert.equal(go('/x'), 'installed'); assert.ok(!existsSync(file));
  writeFileSync(file, 'mine'); assert.equal(go('/x'), 'yours'); assert.equal(readFileSync(file, 'utf8'), 'mine'); rmSync(t, { recursive: true });
});
