import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import net from 'node:net';
import { badPort, describe, meaning, portFree, progressOf, runArgs, tagged } from '../src/docker.js';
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
test('layers that are here already do not count as a download', () => {
  const b = progressOf({ aaaaaaaaaaaa: 2e9, bbbbbbbbbbbb: 4e6 }); b.line({ id: 'aaaaaaaaaaaa', status: 'Pulling fs layer' }); b.line({ id: 'bbbbbbbbbbbb', status: 'Pulling fs layer' }); b.line({ id: 'aaaaaaaaaaaa', status: 'Already exists' });
  b.line({ id: 'bbbbbbbbbbbb', status: 'Downloading', progressDetail: { current: 1e6, total: 4e6 } }); assert.deepEqual([b.now().down, b.now().total], [1e6, 4e6]); b.line({ id: 'cccccccccccc', status: 'Already exists' }); assert.equal(b.now().total, 4e6);
  b.line({ id: 'bbbbbbbbbbbb', status: 'Pull complete' }); assert.equal(b.now().part, 1); const none = progressOf({}); none.line({ id: 'aaaaaaaaaaaa', status: 'Already exists' }); assert.deepEqual([none.now().part, none.now().total], [1, 0]);
});
test('the graphics card', () => {
  const card = parseSmi('NVIDIA GeForce RTX 3060 Ti, 620.85.02, 8192\n'); assert.deepEqual(card, { name: 'NVIDIA GeForce RTX 3060 Ti', driver: '620.85.02', memoryGb: 8 }); assert.equal(parseSmi('NVIDIA-SMI has failed'), null); const is = (o) => judgeGpu(o).state;
  assert.equal(is({ platform: 'linux', card, docker: { nvidia: true } }), 'ready'); assert.equal(is({ platform: 'linux', card, docker: { nvidia: false } }), 'no-toolkit'); assert.equal(is({ platform: 'linux', card, docker: { nvidia: true, desktop: true } }), 'no-toolkit'); assert.equal(is({ platform: 'linux', present: true }), 'no-driver'); assert.equal(is({ platform: 'linux' }), 'none'); assert.equal(is({ platform: 'darwin', card }), 'none');
  assert.equal(is({ platform: 'win32', card, docker: { kernel: '6.6.87.2-microsoft-standard-WSL2' } }), 'ready'); assert.equal(is({ platform: 'win32', card, docker: { kernel: '6.10.14-linuxkit' } }), 'no-toolkit'); assert.equal(is({ platform: 'win32', card: { ...card, driver: '551.23' } }), 'old-driver');
});
test('the Docker page names what is missing', () => {
  const st = (o) => dockerHelp({ platform: 'win32', problem: 'missing', ...o }).steps.map((s) => s.state).join(' ');
  assert.equal(st({ facts: { build: 26100, virtualization: true, wsl: '2.6.1', home: 'C:\\x' } }), 'ok ok ok ok todo'); assert.equal(st({ facts: { build: 19041, virtualization: false, wsl: '2.0.9' } }), 'todo todo todo todo todo'); assert.equal(st({}), 'unknown unknown todo todo todo');
  const inside = dockerHelp({ platform: 'win32', problem: 'missing', facts: { build: 26200, guest: true } }).steps[1]; assert.equal(inside.state, 'unknown'); assert.match(inside.text, /nested/); assert.equal(inside.link, undefined);
  for (const platform of ['win32', 'darwin', 'linux']) for (const problem of ['missing', 'stopped', 'denied', 'windows-containers']) { const h = dockerHelp({ platform, problem }); assert.ok(h.title && h.steps.length, `${platform} ${problem}`); }
});
test('a port that is used is not offered, also the Windows way', async () => {
  const s = net.createServer((c) => c.destroy()); await new Promise((r) => s.listen(0, '127.0.0.1', r)); const { port } = s.address(); for (const w of [true, false]) assert.equal(await portFree(port, w), false); await new Promise((r) => s.close(r)); for (const w of [true, false]) assert.equal(await portFree(port, w), true);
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
    if (m[3] === 'cfg') return body({ rootfs: { diff_ids: ['a', 'b', 'c'] }, config: { Labels: { 'org.opencontainers.image.version': version } } }); if (m[3] === 'amd') return body({ config: { digest: 'cfg' }, layers: ['a', 'b', 'c'].map((x, i) => ({ digest: `sha256:${x.repeat(64)}`, size: [1000, 20, 3][i] })) });
    return body({ manifests: [{ digest: 'proof', platform: { os: 'unknown', architecture: 'unknown' } }, { digest: 'arm', platform: { os: 'linux', architecture: 'arm64' } }, { digest: 'amd', platform: { os: 'linux', architecture: 'amd64' } }] });
  };
  return { calls, updates: new Updates({ fetch: get }) };
}
const mine = (more) => ({ imageAbout: async () => ({ digests: ['old'], layers: ['a', 'x'], version: '1.1.0', ...more }) }), box = { image: 'me/app:latest', imageId: 'i' };
test('nothing new: one small question, nothing is read', async () => { const r = registry({ tags: { 'me/app': 'old' } }); assert.equal((await r.updates.look({ docker: mine(), container: box, images: ['me/app'] })).state, 'same'); assert.deepEqual(r.calls, ['HEAD /v2/me/app/manifests/latest', 'GET /token', 'HEAD /v2/me/app/manifests/latest']); });
test('something new: its version, and the size of only the missing parts', async () => { const r = registry({ tags: { 'me/app': 'new' } }); assert.deepEqual(await r.updates.look({ docker: mine(), container: box, images: ['me/app'] }), { state: 'new', image: 'me/app', digest: 'new', have: '1.1.0', version: '1.2.0', bytes: 23, downloaded: false }); });
test('already downloaded: nothing more to download', async () => {
  const r = registry({ tags: { 'me/app': 'new' } }), docker = { imageAbout: async (i) => (i === 'i' ? { digests: ['old'], layers: ['a', 'x'], version: '1.1.0' } : { digests: ['new'], layers: ['a', 'b', 'c'], version: '1.2.0' }) };
  const u = await r.updates.look({ docker, container: box, images: ['me/app'] }); assert.deepEqual([u.state, u.bytes, u.downloaded], ['new', 0, true]);
});
test('a download counts only the layers that no image here has', async () => {
  const ask = (docker) => registry({ tags: { 'me/app': 'new' } }).updates.missing({ docker, image: 'me/app', have: ['i'] }); assert.deepEqual(await ask(mine()), { bytes: 23, sizes: { bbbbbbbbbbbb: 20, cccccccccccc: 3 } });
  assert.equal((await ask({ imageAbout: async () => null })).bytes, 1023); assert.deepEqual(await ask(mine({ layers: ['a', 'b', 'c'] })), { bytes: 0, sizes: {} });
});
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
test('"Restart" after a download uses what was downloaded: it does not check or download again', async () => {
  const go = async (updates, press) => { const t = pretend({ containers: { sceneclaw: old() }, published: { cpu: 'yes' } }); t.flow.updates = updates; t.flow.working = async () => (press ? 1 : 0); await t.flow.update(); if (press) await t.flow.act(press); const n = t.pages.length; await t.flow.act('replace'); assert.deepEqual(t.d.log.filter((l) => l.startsWith('pull')), ['pull cpu']); assert.equal(t.d.containers.sceneclaw.imageId, 'id-cpu'); assert.ok(!t.pages.slice(n).some((p) => p.view === 'download' || /Checking/.test(p.text))); assert.equal(t.opened.length, 1); };
  await go(null); await go(offer('new'), 'get');
});
test('downloaded yesterday: today it only restarts', async () => {
  const t = pretend({ containers: { sceneclaw: old() }, published: { cpu: 'yes' }, images: { cpu: 'id-cpu' } }); t.d.imageAbout = async () => ({ digests: ['n'], layers: [], arch: 'amd64' }); t.flow.updates = offer('new', { downloaded: true, bytes: 0 }); await t.flow.update(); assert.match(t.last().text, /already downloaded/); await t.flow.act('get'); assert.ok(!t.d.log.some((l) => l.startsWith('pull'))); assert.equal(t.d.containers.sceneclaw.imageId, 'id-cpu');
});
test('an update says so, a first install does not', async () => {
  let t = pretend({ containers: { sceneclaw: old() }, published: { cpu: 'yes' } }); t.flow.updates = { ...offer('new'), missing: async ({ have }) => { assert.deepEqual(have, ['id-old']); return { bytes: 4e6, sizes: { aaaaaaaaaaaa: 4e6 } }; } }; await t.flow.update(); await t.flow.act('get'); let p = t.pages.find((x) => x.view === 'download'); assert.deepEqual([p.update, p.total], [true, 4e6]);
  t = pretend({ published: { cpu: 'yes' } }); await t.flow.start(); await t.flow.install({ mode: 'cpu', port: 38981 }); p = t.pages.find((x) => x.view === 'download'); assert.deepEqual([p.update, p.total], [false, 5]); assert.ok(!t.pages.some((x) => /Docker Hub/.test(x.text)));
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

// ---- the desktop app's own updates ----
const { AppUpdate, installedAs, installPackage, packageCommand, replaceFile, startAfter } = await import('../src/appupdate.js');
const { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync, statSync, chmodSync, symlinkSync, readdirSync } = fs, { tmpdir } = await import('node:os'), { join } = await import('node:path'), { EventEmitter } = await import('node:events');
const posix = { skip: process.platform === 'win32' }, folder = () => mkdtempSync(join(tmpdir(), 'sc-upd-'));
// a pretend electron-updater. info: what the release says; fail: which step does not work
function engine({ version = '0.2.0', vendor = 'app-new', files = ['a.AppImage', 'a.deb', 'a.rpm', 'a.exe'], newer = true, fail = '' } = {}) {
  const e = new EventEmitter(); return Object.assign(e, { log: [], async checkForUpdates() { e.log.push('look'); if (fail === 'look') throw new Error('no latest.yml'); return { isUpdateAvailable: newer, updateInfo: { version, vendor, files: files.map((url) => ({ url, size: 9e7 })) } }; },
    async downloadUpdate() { e.log.push('download'); await new Promise((r) => { setTimeout(r, 5); }); if (fail === 'download') { e.emit('error', new Error('x')); throw new Error('sha512 checksum mismatch'); } e.emit('download-progress', { percent: 50, transferred: 45e6, total: 9e7 }); return ['/dl/new']; }, install(silent, again) { e.log.push(`install silent=${silent} again=${again}`); return fail !== 'install'; } });
}
function self(kind, o = {}, more = {}) {
  let saved = { ...more.saved }; const did = [], g = engine(o), settings = { get: () => saved, set: (p) => { saved = { ...saved, ...p }; } };
  const a = new AppUpdate({ version: '0.1.0', made: 'app-old', kind, engine: g, latest: async () => more.latest ?? '0.2.0', settings, program: '/opt/SceneClaw/sceneclaw', args: ['--x'], env: { APPIMAGE: '/home/me/SC.AppImage' },
    tools: { installPackage: async (k, f) => { did.push(`${k} ${f}`); if (more.package) throw more.package; }, replaceFile: (f, t) => { did.push(`${f} -> ${t}`); if (more.replace) throw more.replace; }, startAfter: (p, args) => did.push(`start ${p} ${args}`), writable: () => more.writable ?? true, ...more.tools } });
  return { a, g, did, saved: () => saved };
}
test('how the app was installed', () => {
  const t = folder(), is = (platform, env = {}, packaged = true) => installedAs({ platform, env, packaged, resources: t }); assert.equal(is('win32'), ''); writeFileSync(join(t, 'app-update.yml'), 'x');
  assert.equal(is('win32'), 'nsis'); assert.equal(is('darwin'), ''); assert.equal(is('linux'), ''); assert.equal(is('win32', {}, false), ''); for (const k of ['deb', 'rpm']) { writeFileSync(join(t, 'package-type'), k); assert.equal(is('linux'), k); } if (process.platform !== 'win32') assert.equal(is('linux', { APPIMAGE: '/a.AppImage' }), 'appimage'); rmSync(t, { recursive: true });
});
test('the package manager gets the file as one word, without a shell', () => {
  const only = (...have) => (n) => (have.includes(n) ? `/usr/bin/${n}` : ''), f = "/home/a b/$(x)';.rpm"; assert.equal(packageCommand('rpm', f, only('dnf', 'yum')).at(-1), f); assert.equal(packageCommand('rpm', f, only('dnf', 'yum'))[0], '/usr/bin/dnf'); assert.equal(packageCommand('rpm', f, only('zypper', 'dnf'))[0], '/usr/bin/zypper'); assert.equal(packageCommand('deb', f, only('apt-get')).at(-1), f); assert.equal(packageCommand('deb', f, only('dnf')), null);
});
test('the password window: closed is not the same as failed', async () => {
  const find = (n) => (['dnf', 'pkexec'].includes(n) ? `/usr/bin/${n}` : ''), go = (code, said = '') => installPackage('rpm', '/f.rpm', { find, go: async (c, a) => { assert.equal(c, '/usr/bin/pkexec'); assert.equal(a[1], '/usr/bin/dnf'); return { code, said }; } });
  await go(0); await assert.rejects(go(126, 'Request dismissed'), (e) => e.cancelled === true); await assert.rejects(go(127, 'Error executing command as another user: Not authorized'), (e) => e.cancelled === true); await assert.rejects(go(127, 'No authentication agent found.'), (e) => !e.cancelled && /agent/.test(e.message)); await assert.rejects(go(1, 'nothing provides libx'), (e) => !e.cancelled && /libx/.test(e.message));
  await assert.rejects(installPackage('rpm', '/f', { find: (n) => (n === 'dnf' ? '/d' : ''), go: async () => ({ code: 0 }) }), /pkexec/);
});
test('an AppImage is replaced in one step, keeps its name, and stays when that fails', posix, () => {
  const t = folder(), now = join(t, 'SC 0.1.AppImage'), link = join(t, 'link'), next = join(t, 'dl'); writeFileSync(now, 'old'); chmodSync(now, 0o750); symlinkSync(now, link); writeFileSync(next, 'new'); replaceFile(next, link);
  assert.equal(readFileSync(now, 'utf8'), 'new'); assert.equal(statSync(now).mode & 0o777, 0o750); assert.ok(fs.lstatSync(link).isSymbolicLink()); assert.throws(() => replaceFile(join(t, 'missing'), now)); assert.equal(readFileSync(now, 'utf8'), 'new'); assert.deepEqual(readdirSync(t).sort(), ['SC 0.1.AppImage', 'dl', 'link']); rmSync(t, { recursive: true });
});
test('the new program starts only after the old one is gone', posix, async () => {
  const t = folder(), out = join(t, 'o'), { spawn } = await import('node:child_process'), old = spawn('sleep', ['1']); startAfter('/bin/sh', ['-c', 'echo "$1 [$APPIMAGE]" > "$0"', out, "a b'$x"], { pid: old.pid, env: { PATH: process.env.PATH, APPIMAGE: '/old' } });
  await new Promise((r) => { setTimeout(r, 500); }); assert.ok(!existsSync(out)); for (let i = 0; i < 40 && !(existsSync(out) && readFileSync(out, 'utf8')); i++) await new Promise((r) => { setTimeout(r, 100); }); assert.equal(readFileSync(out, 'utf8'), "a b'$x []\n"); rmSync(t, { recursive: true });
});
test('a new desktop app: found, downloaded once, installed, started', async () => {
  const { a, g, did, saved } = self('appimage'), seen = []; assert.deepEqual(await a.look(), { version: '0.2.0', bytes: 9e7, stage: 'new' }); await Promise.all([a.download(), a.download((p) => seen.push(p.down))]); assert.deepEqual(g.log, ['look', 'download']); assert.deepEqual(seen, [45e6]); assert.equal(a.found.stage, 'ready');
  await a.look(); assert.equal(g.log.length, 2); await a.install(); assert.deepEqual(did, ['/dl/new -> /home/me/SC.AppImage', 'start /home/me/SC.AppImage --x']); assert.deepEqual(saved().updating, { version: '0.2.0', asked: true }); assert.ok(!g.autoDownload && !g.autoInstallOnAppQuit && !g.allowPrerelease); assert.match(await g.getOrCreateStagingUserId(), /^[0-]+$/);
});
test('a release with the same desktop app offers nothing', async () => { assert.equal(await self('deb', { vendor: 'app-old' }).a.look(), null); assert.equal(await self('deb', { newer: false }).a.look(), null); });
test('who cannot update here gets the download page', async () => {
  assert.equal((await self('').a.look()).stage, 'manual'); assert.equal((await self('nsis', { fail: 'look' }).a.look()).stage, 'manual'); assert.equal(await self('nsis', { fail: 'look' }, { latest: '0.1.0' }).a.look(), null); assert.equal((await self('rpm', { files: ['a.deb'] }).a.look()).stage, 'manual');
  const d = self('nsis', { fail: 'download' }); await d.a.look(); await assert.rejects(d.a.download(), /checksum/); assert.equal(d.a.found.stage, 'manual');
  const r = self('appimage', {}, { replace: new Error('EACCES') }); await r.a.look(); await r.a.download(); await assert.rejects(r.a.install()); assert.equal(r.a.found.stage, 'manual'); assert.equal(r.saved().updating, null); assert.equal(r.did.length, 1);
});
test('a closed password window keeps the download', async () => { const c = self('rpm', {}, { package: Object.assign(new Error('x'), { cancelled: true }) }); await c.a.look(); await c.a.download(); await assert.rejects(c.a.install()); assert.equal(c.a.found.stage, 'ready'); assert.deepEqual(c.did, ['rpm /dl/new']); });
test('closing the program installs what is ready, and never asks for anything', async () => {
  const quit = async (kind, more) => { const x = self(kind, {}, more); await x.a.look(); if (!more?.early) await x.a.download(); return [await x.a.atQuit(), ...x.did, ...x.g.log.slice(2)]; };
  assert.deepEqual(await quit('appimage'), [true, '/dl/new -> /home/me/SC.AppImage']); assert.deepEqual(await quit('nsis'), [true, 'install silent=true again=false']); for (const [k, m] of [['deb'], ['rpm'], ['nsis', { writable: false }], ['appimage', { early: true }], ['appimage', { saved: { noUpdateChecks: true } }]]) assert.deepEqual(await quit(k, m), [false]);
});
test('after a start: an update that did not arrive is not tried again and again', async () => {
  const was = { updating: { version: '0.2.0', asked: true } }, x = self('nsis', {}, { saved: was }); assert.deepEqual(x.a.before(), { version: '0.2.0', asked: true, ok: false }); assert.equal(x.a.before(), null); assert.equal((await x.a.look()).stage, 'manual'); assert.equal((await self('nsis', { version: '0.3.0' }, { saved: x.saved() }).a.look()).stage, 'new');
  const y = self('nsis', {}, { saved: { updating: { version: '0.1.0', asked: true } } }); assert.equal(y.a.before().ok, true);
});
// the pages around it. a: { found, fail, ... }
function withApp({ stage = 'new', docker = 'same', fail = {}, containers = { sceneclaw: old() } } = {}) {
  const t = pretend({ containers, published: { cpu: 'yes' } }), links = []; let swaps = 0; t.flow.updates = offer(docker); t.flow.openLink = (u) => links.push(u);
  const app = { version: '0.1.0', asksPassword: true, found: stage && { version: '0.2.0', bytes: 9e7, stage }, look: async () => app.found, download: async () => { if (fail.download) throw fail.download; app.found = { ...app.found, stage: 'ready' }; } }; t.flow.app = app;
  t.flow.swapApp = async () => { t.d.log.push('swap'); swaps += 1; if (fail.swap) throw fail.swap; return !fail.stay; }; return { ...t, app, links, swaps: () => swaps };
}
test('“Check for updates” knows the desktop app too', async () => {
  let t = withApp(); await t.flow.update(); assert.match(t.last().title, /desktop app 0\.2\.0/); assert.match(t.last().text, /at most 90 MB.*password/); await t.flow.act('app'); assert.deepEqual(t.d.log, ['swap']); assert.equal(t.opened.length, 0);
  t = withApp({ stage: '' }); await t.flow.update(); assert.match(t.last().title, /newest/); t = withApp({ stage: 'manual' }); await t.flow.update(); assert.equal(t.last().buttons[0][0], 'site'); await t.flow.act('site'); assert.deepEqual(t.links, ['https://sceneclaw.org/#download']); assert.equal(t.opened.length, 1); assert.deepEqual(t.d.log, []);
});
test('one button updates both: SceneClaw first, then the app', async () => {
  let t = withApp({ docker: 'new' }); await t.flow.update(); assert.match(t.last().text, /desktop app is updated too/); await t.flow.act('get'); assert.equal(t.d.log.at(-1), 'swap'); assert.equal(t.d.containers.sceneclaw.imageId, 'id-cpu'); assert.equal(t.opened.length, 0);
  t = withApp({ docker: 'new', fail: { download: new Error('offline') } }); await t.flow.update(); await t.flow.act('get'); assert.equal(t.d.containers.sceneclaw.imageId, 'id-cpu'); assert.equal(t.swaps(), 0); assert.equal(t.links.length, 1); assert.match(t.last().title, /could not update itself/);
  t = withApp({ docker: 'new' }); await t.flow.update(); await t.flow.act('start'); await t.flow.change(); await t.flow.install({ mode: 'cpu', port: 38981 }); assert.equal(t.swaps(), 0); // "Later", then something else
});
test('the app’s update fails: the download page. The password window was closed: ask again. Unsaved changes: stay', async () => {
  let t = withApp({ fail: { swap: new Error('disk full') } }); await t.flow.act('app'); assert.deepEqual(t.links, ['https://sceneclaw.org/#download']); assert.equal(t.last().details, 'disk full'); t = withApp({ fail: { swap: Object.assign(new Error('x'), { cancelled: true }) } }); await t.flow.act('app'); assert.deepEqual(t.links, []); assert.equal(t.last().buttons[0][0], 'app');
  t = withApp({ fail: { stay: true } }); await t.flow.act('app'); assert.equal(t.opened.length, 1); assert.deepEqual(t.links, []);
});
