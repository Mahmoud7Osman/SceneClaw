// What the launcher does, step by step. It knows Docker and the pages it shows, but nothing about Electron, so it can be tested alone.
//   SceneClaw exists     → start it → open Home
//   it does not          → setup page → download → docker run → open Home
//   Docker is not ready  → the page with the steps to fix it; it goes on by itself once Docker answers
// Changing the setup or updating replaces the container: the old one is kept under another name until the new one works. Projects live in volumes, which
// nothing here can delete.
import { badPort, freePort, nextPort } from './docker.js';
import { computer, findGpu, fix, helpFor, MIN_DRIVER } from './system.js';
import { RELEASES } from './updates.js';

const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const LOGIN_FILE = '/app/backend/src/lib/auth.js'; // an image without it has no login, so it must not be opened to other devices
export const setupCommand = ['node', '/app/backend/src/password.js'];
const known = (e) => e.why || 'other';
export const sizeText = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(b / 1e6))} MB`);

const KEPT = 'Your projects, settings and sign-ins are kept. Programs you installed with apt-get inside the container have to be installed again.';

export class Flow {
  // show(state): draws a page. openHome(url): the editor. images / container: config/*.json. settings: { get(), set(patch) }
  // updates: updates.js. working(): how many things SceneClaw is doing right now
  constructor({ updates = null, working = async () => 0, docker, images, container, show, openHome, log = () => {}, vendors = () => [], minimum = 1100, gpuFinder = findGpu }) {
    Object.assign(this, { updates, working, docker, images, box: container, show, openHome, log, vendors, minimum, gpuFinder }); this.turn = 0; this.busy = null; this.state = {}; this.port = 0;
  }
  get name() { return this.box.name; } get old() { return `${this.box.name}-previous`; }
  // every action gets a turn; an older one that is still waiting for something then stops at its next step
  begin() { this.busy?.abort(); this.busy = new AbortController(); return ++this.turn; }
  gone(turn) { return turn !== this.turn; }
  page(turn, state) { if (!this.gone(turn)) { this.state = state; this.show(state); } }
  loading(turn, text, more = {}) { this.page(turn, { view: 'loading', text, ...more }); }
  problem(turn, title, text, buttons = [], more = {}) { this.log(`${title}: ${more.details || text}`); this.page(turn, { view: 'problem', title, text, buttons, ...more }); }

  async start() {
    const turn = this.begin(); this.since = Date.now(); this.loading(turn, 'Looking for Docker');
    if (!await this.needDocker(turn)) return; const c = await this.find(turn); if (this.gone(turn) || c === undefined) return;
    if (c) return this.startExisting(turn, c); await this.setupPage(turn);
  }
  // waits on the help page until Docker is ready. false: another action took over
  async needDocker(turn) {
    let shown = '';
    for (;;) {
      const d = await this.docker.check(); if (this.gone(turn)) return false; if (d.ok) { this.info = d.info; return true; }
      const help = await helpFor(d.problem), key = JSON.stringify(help); if (this.gone(turn)) return false; if (key !== shown) { if (!shown) this.log(`Docker: ${d.problem} ${d.text}`); this.page(turn, { view: 'docker', ...help, details: d.text }); shown = key; }
      await wait(3000); if (this.gone(turn)) return false;
    }
  }
  async find(turn) {
    try {
      const c = await this.docker.inspect(this.name), old = await this.docker.inspect(this.old);
      if (c && !c.isSceneClaw) { this.problem(turn, `Another container is named “${this.name}”`, `It was made from “${c.image}”, which is not SceneClaw. Rename or remove it, then try again.`, [['start', 'Try again', 'main']]); return undefined; }
      if (!c && old) { await this.docker.rename(this.old, this.name); return await this.docker.inspect(this.name); } // the launcher was closed in the middle of a change
      return c;
    } catch (e) { this.problem(turn, 'Docker gave an error', 'SceneClaw could not look for its container.', [['start', 'Try again', 'main']], { details: e.message }); return undefined; }
  }

  // ---- it exists: start it at once ----
  async startExisting(turn, c) {
    this.current = c; this.loading(turn, c.running && !c.paused ? 'Opening SceneClaw' : 'Starting SceneClaw');
    if (!c.port) return this.problem(turn, 'SceneClaw has no open port', 'This container was made without a port for the editor. Set it up again to add one. Your projects are kept.', [['setup', 'Set up again', 'main']]);
    if (c.paused) return this.problem(turn, 'SceneClaw is paused', `Continue it with:  docker unpause ${c.name}`, [['start', 'Try again', 'main']]);
    if (!c.running) try { await this.docker.start(c.name); } catch (e) { return this.gone(turn) ? null : this.startFailed(turn, e, c); }
    if (await this.ready(turn, c.port, c.name)) await this.home(turn, c.port);
  }
  async startFailed(turn, e, c) {
    const why = known(e), more = { details: e.message };
    if (why === 'port') { const free = await nextPort(c.port + 10); return this.problem(turn, `Port ${c.port} is in use`, 'Another program on this computer uses it. SceneClaw can move to a free one; your projects are kept.', [...(free ? [[`port:${free}`, `Use port ${free}`, 'main']] : []), ['start', 'Try again']], more); }
    if (why === 'gpu') return this.problem(turn, 'Your graphics card is not available', 'Docker could not reach it. This happens after a driver update or removal. SceneClaw also works without it, only slower.', [['no-gpu', 'Continue without it', 'main'], ['start', 'Try again']], more);
    return this.problem(turn, 'SceneClaw did not start', 'Docker gave the reason below.', [['start', 'Try again', 'main'], ['setup', 'Set up again']], more);
  }
  // waits until the page and the backend behind it answer
  async ready(turn, port, name) {
    const slow = this.info?.arch === 'arm64' ? 420 : 180, t0 = Date.now(); let refused = 0;
    const ask = async (p) => { try { const r = await fetch(`http://127.0.0.1:${port}${p}`, { signal: AbortSignal.timeout(4000), redirect: 'manual' }); await r.arrayBuffer().catch(() => {}); return r.status; } catch { return 0; } };
    while (Date.now() - t0 < slow * 1000) {
      const [page, api] = await Promise.all([ask('/'), ask('/api/health')]); if (this.gone(turn)) return false;
      if (page === 200 && [200, 401, 404].includes(api)) return true; // 404: an image from before /api/health existed
      if (page === 200 && api === 403 && ++refused > 3) { this.problem(turn, 'SceneClaw does not recognise this computer', 'It is running, but it takes this computer for another device and refuses it. Please report this with the details below.', [['start', 'Try again', 'main']], { details: `GET /api/health on port ${port} answered 403. Docker: ${this.info?.system} ${this.info?.version}` }); return false; }
      const c = await this.docker.inspect(name).catch(() => null); if (this.gone(turn)) return false;
      if (c && !c.running) { this.problem(turn, 'SceneClaw stopped while starting', 'Its last messages are below.', [['start', 'Try again', 'main'], ['setup', 'Set up again']], { details: await this.docker.logs(name) || c.error }); return false; }
      const s = (Date.now() - t0) / 1000; if (s > 25) this.loading(turn, s > 70 ? 'Still starting. This computer needs a bit longer' : 'Almost there');
      await wait(700);
    }
    this.problem(turn, 'SceneClaw does not answer', 'It is running, but its page did not open in time.', [['start', 'Try again', 'main']], { details: await this.docker.logs(name) }); return false;
  }
  async home(turn, port, more = {}) {
    const rest = this.minimum - (Date.now() - (this.since || 0)); if (rest > 0) await wait(rest); if (this.gone(turn)) return; // no flash of a loading screen when it was running already
    this.port = port; this.page(turn, { view: 'loading', text: 'Ready', done: true }); await this.openHome(`http://127.0.0.1:${port}/`, more);
  }

  // ---- the setup page: a new install, or "Change setup" ----
  async setupPage(turn, changing = null) {
    this.loading(turn, 'Checking your graphics card');
    const arch = this.info.arch, [gpu, cpuImage, gpuImage, port] = await Promise.all([this.gpuFinder(this.info, await this.vendors()), this.docker.published(this.images['cpu-only'], arch), this.docker.published(this.images['gpu-enabled'], arch), changing ? changing.port || nextPort(this.box.port) : nextPort(this.box.port)]);
    if (this.gone(turn)) return; const ready = gpu.state === 'ready', bytes = { gpu: (gpuImage.state === 'yes' ? gpuImage : cpuImage).bytes, cpu: cpuImage.bytes };
    this.seen = { at: Date.now(), [this.images['cpu-only']]: cpuImage, [this.images['gpu-enabled']]: gpuImage };
    this.page(turn, { view: 'setup', changing: !!changing, computer: computer(this.info), port, gpu: { ...gpu, minDriver: MIN_DRIVER }, bytes, gpuImageMissing: gpuImage.state === 'no', offline: cpuImage.state === 'unknown', emulated: arch === 'arm64' && cpuImage.state === 'yes' && !cpuImage.archs.includes('arm64'),
      choice: changing ? { mode: changing.gpu && ready ? 'gpu' : 'cpu', cpus: changing.cpus, memoryGb: changing.memoryGb, network: changing.network } : { mode: ready ? 'gpu' : 'cpu', cpus: 0, memoryGb: 0, network: false } });
  }
  async change() { const turn = this.begin(); this.since = Date.now(); this.loading(turn, 'Looking at your setup'); if (!await this.needDocker(turn)) return; const c = await this.find(turn); if (this.gone(turn) || c === undefined) return; this.current = c; await this.setupPage(turn, c); }

  // choice: { mode: 'gpu' | 'cpu', port, cpus, memoryGb, network, password }. Returns a message when the choice itself is wrong
  async install(choice) {
    const port = Number(choice.port), mine = this.current?.running && this.current.port === port;
    if (badPort(port)) return 'Choose a port between 1024 and 65535 (not 9897, 9899 or 9988).'; if (!mine && !(await freePort(port) && await freePort(port, '0.0.0.0'))) return `Port ${port} is used by another program.`;
    const had = this.current?.network; if (choice.network && (choice.password || !had) && String(choice.password || '').length < 8) return 'Other devices need a password: use at least 8 characters.';
    const turn = this.begin(); this.since = Date.now(); this.last = choice; await this.make(turn, { ...choice, port }); return '';
  }
  // the image for a choice, downloaded. { image, platform, note } or null (a page explains why)
  async fetchImage(turn, mode) {
    // what the setup page just asked Docker Hub is not asked again
    const look = async (i) => (this.seen && Date.now() - this.seen.at < 600000 && this.seen[i]?.state !== 'unknown' && this.seen[i]) || this.docker.published(i, arch);
    const arch = this.info.arch, cpu = this.images['cpu-only']; let image = mode === 'gpu' ? this.images['gpu-enabled'] : cpu, note = ''; this.loading(turn, 'Asking Docker Hub'); let about = await look(image);
    if (mode === 'gpu' && about.state === 'no' && !await this.docker.imageId(image)) { this.log(`${image} is not published: using ${cpu} with the graphics card`); note = 'standard'; image = cpu; about = await look(image); }
    const platform = arch === 'arm64' && about.state === 'yes' && !about.archs.includes('arm64') ? 'linux/amd64' : undefined; if (this.gone(turn)) return null;
    let last = 0; const page = (p) => ({ view: 'download', image, note, begun: p.begun, part: p.part, down: p.down, total: p.total, unpacking: p.unpacking }); this.page(turn, page({ part: 0, down: 0, total: about.bytes }));
    let begun = false; const quiet = setTimeout(() => { if (!begun) this.page(turn, { ...page({ part: 0, down: 0, total: about.bytes }), slow: true }); }, 45000);
    try {
      const way = await this.docker.pull(image, { platform, sizes: about.sizes, signal: this.busy.signal, onProgress: (p) => { begun = true; if (Date.now() - last > 200) { last = Date.now(); this.page(turn, page(p)); } } }); this.log(`Downloaded ${image} (${way})`);
    } catch (e) {
      if (this.gone(turn)) return null; const why = known(e); if (['offline', 'limit', 'other', 'unpublished'].includes(why) && await this.docker.imageId(image)) { this.log(`Download failed, using the copy on this computer: ${e.message}`); return { image, platform, note }; }
      const [title, text] = { offline: ['The download stopped', 'Check your internet connection. What was already downloaded is kept.'], disk: ['The disk is full', 'SceneClaw needs about 10 GB. Free some space, then try again.'], limit: ['Docker Hub asks you to wait', 'Too many downloads came from your network. Try again in an hour, or sign in with “docker login”.'],
        unpublished: ['SceneClaw was not found on Docker Hub', `The image “${image}” does not exist or is private.`], platform: ['No version for this processor', `“${image}” does not support it.`] }[why] || ['The download failed', 'Docker gave the reason below.'];
      this.problem(turn, title, text, [['again', 'Try again', 'main'], ['setup', 'Back']], { details: e.message }); return null;
    } finally { clearTimeout(quiet); }
    return this.gone(turn) ? null : { image, platform, note };
  }
  async make(turn, choice, ready = null) { // ready: the image, when it was just downloaded
    const got = ready || await this.fetchImage(turn, choice.mode); if (!got) return; const before = this.current;
    if (choice.network && !await this.docker.has(got.image, LOGIN_FILE)) return this.problem(turn, 'This version cannot be shared yet', 'The SceneClaw version on Docker Hub has no login, so anyone on your network could open it. You can use it on this computer now, and share it after an update.', [['only-me', 'Use it on this computer', 'main'], ['setup', 'Back']]);
    if (this.gone(turn)) return; this.loading(turn, 'Starting SceneClaw');
    const mounts = before?.mounts.length ? before.mounts : [`${this.box.dataVolume}:/data`, `${this.box.glbVolume}:/glb-pack`];
    const next = { name: this.name, image: got.image, platform: got.platform, mode: choice.mode, gpu: choice.mode === 'gpu', port: choice.port, network: !!choice.network, cpus: choice.cpus || 0, memoryGb: choice.memoryGb || 0, mounts, env: before?.env || {}, ports: before?.ports || [], restart: before?.restart || '' };
    // from here to the end nothing may stop half-way: a second action waits for its page
    if (before) try { await this.aside(before); } catch (e) { return this.problem(turn, 'SceneClaw could not be changed', 'The old setup is still there.', [['start', 'Open SceneClaw', 'main']], { details: e.message }); }
    try { await this.docker.create(next); } catch (e) { await this.back(before); return this.gone(turn) ? null : this.startFailed(turn, e, { ...next, name: this.name }); }
    if (!await this.ready(turn, next.port, this.name)) { if (before && !this.gone(turn)) { const shown = this.state; await this.back(before); this.page(turn, { ...shown, title: `${shown.title}. Your old setup is back`, buttons: [['start', 'Open the old setup', 'main']] }); } return; }
    if (choice.network && choice.password) { const r = await this.docker.run(['exec', '-i', this.name, ...setupCommand], { input: `${choice.password}\n${choice.password}\n` }); if (!r.ok) return this.problem(turn, 'The password could not be saved', 'Nobody can sign in from another device until one is set. Set it in the editor: Settings → Login.', [['start', 'Open SceneClaw', 'main']], { details: (r.err || r.out).trim() }); }
    this.last = null; if (before) await this.docker.remove(this.old).catch((e) => this.log(`Could not remove ${this.old}: ${e.message}`)); this.current = await this.docker.inspect(this.name).catch(() => null); await this.home(turn, next.port, { fresh: !before, reload: true });
  }
  async aside(c) { if (await this.docker.inspect(this.old)) await this.docker.remove(this.old); if (c.running) await this.docker.stop(c.name); await this.docker.rename(c.name, this.old); }
  // a new container that does not work goes away, and the old one returns
  async back(before) {
    try { const made = await this.docker.inspect(this.name); if (made && made.launcher) { if (made.running) await this.docker.stop(this.name); await this.docker.remove(this.name); } if (before) await this.docker.rename(this.old, this.name); } catch (e) { this.log(`Going back failed: ${e.message}`); }
  }

  // ---- updates ----
  // Asks without showing or downloading anything. null: it cannot be told (no internet, or an image of your own)
  async look(c = this.current) {
    if (!this.updates || !c) return null;
    try { const u = await this.updates.look({ docker: this.docker, container: c, images: c.gpu ? [this.images['gpu-enabled'], this.images['cpu-only']] : [this.images['cpu-only']], arch: this.info?.arch }); return u.state === 'unknown' ? null : u; } catch (e) { this.log(`Looking for updates: ${e.message}`); return null; }
  }
  async update() {
    this.seen = null; const turn = this.begin(); this.since = Date.now(); this.loading(turn, 'Looking for a new version'); if (!await this.needDocker(turn)) return; const c = await this.find(turn); if (this.gone(turn) || c === undefined) return; if (!c) return this.setupPage(turn); this.current = c;
    const u = await this.look(c); if (this.gone(turn)) return; const newest = () => this.problem(turn, 'You have the newest version', 'There is nothing to update.', [['start', 'Back to SceneClaw', 'main']], { good: true });
    if (u?.state === 'same') return newest();
    if (u) return this.problem(turn, u.version ? `SceneClaw ${u.version} is available` : 'A new version is available', `${u.have ? `You have ${u.have}. ` : ''}${u.bytes ? `The download is about ${sizeText(u.bytes)}. ` : ''}You can go on working while it downloads; then SceneClaw restarts. ${KEPT}`,
      [['get', 'Update', 'main'], ['start', 'Later']], { good: true, link: u.version ? ['What is new', `${RELEASES}/tag/v${u.version}`] : undefined });
    // it cannot be told from here: download it and compare
    const got = await this.fetchImage(turn, c.gpu ? 'gpu' : 'cpu'); if (!got) return; const id = await this.docker.imageId(got.image); if (this.gone(turn)) return;
    if (id && id === c.imageId) return newest();
    this.problem(turn, 'A new version is ready', `SceneClaw restarts with it, and running work stops. ${KEPT}`, [['replace', 'Restart with the new version', 'main'], ['start', 'Later']], { good: true });
  }
  // the Update button: download, then restart with it. Work that is still running is never stopped without asking
  async get() {
    const turn = this.begin(); this.since = Date.now(); this.last = null; if (!this.current) this.current = await this.find(turn); if (this.gone(turn) || !this.current) return;
    const got = await this.fetchImage(turn, this.current.gpu ? 'gpu' : 'cpu'); if (!got) return; const n = await this.working().catch(() => 0); if (this.gone(turn)) return;
    if (n) return this.problem(turn, 'The new version is downloaded', `SceneClaw is working on ${n === 1 ? 'something' : `${n} things`} right now, and restarting ends that. You can also restart later: SceneClaw → Check for updates.`, [['replace', 'Restart now', 'main'], ['start', 'Later']], { good: true });
    await this.make(turn, this.same(), got);
  }
  same() { const c = this.current; return { mode: c.gpu ? 'gpu' : 'cpu', port: c.port || this.box.port, cpus: c.cpus, memoryGb: c.memoryGb, network: c.network }; }

  async act(id) { // a button on a problem page
    const turnTo = async (choice) => { const turn = this.begin(); this.since = Date.now(); if (!this.current) this.current = await this.find(turn); if (!this.gone(turn) && this.current !== undefined) await this.make(turn, choice); };
    if (id === 'start') return this.start(); if (id === 'setup') return this.change(); if (id === 'again') return this.last ? turnTo(this.last) : this.update(); if (id === 'replace') return turnTo(this.same()); if (id === 'get') return this.get();
    const base = this.last || (this.current ? this.same() : { mode: 'cpu', port: this.box.port });
    if (id === 'no-gpu') return turnTo({ ...base, mode: 'cpu' }); if (id === 'only-me') return turnTo({ ...base, network: false, password: '' }); if (id.startsWith('port:')) return turnTo({ ...base, port: Number(id.slice(5)) });
    if (id === 'cancel') { const setup = !this.current; this.begin(); return setup ? this.change() : this.start(); }
    if (id.startsWith('fix:')) { const bad = await fix(id.slice(4), this.docker); if (bad) this.show({ ...this.state, fixFailed: bad }); }
  }
}
