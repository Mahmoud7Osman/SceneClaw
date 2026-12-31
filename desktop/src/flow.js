// What the launcher does, step by step. It knows Docker and the pages it shows, but nothing about Electron, so it can be tested alone.
//   SceneClaw exists     → start it → open Home
//   it does not          → setup page → download → docker run → open Home
//   Docker is not ready  → the page with the steps to fix it; it goes on by itself once Docker answers
// Changing the setup or updating replaces the container: the old one is kept under another name until the new one works. Projects live in volumes, which
// nothing here can delete.
import { badPort, nextPort, portFree } from './docker.js';
import { computer, findGpu, fix, helpFor, MIN_DRIVER } from './system.js';
import { DOWNLOAD, RELEASES } from './updates.js';

const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const LOGIN_FILE = '/app/backend/src/lib/auth.js'; // an image without it has no login, so it must not be opened to other devices
export const setupCommand = ['node', '/app/backend/src/password.js'];
const known = (e) => e.why || 'other';
export const sizeText = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(b / 1e6))} MB`);

const KEPT = 'Your projects, settings and sign-ins are kept. Programs you installed with apt-get inside the container have to be installed again.';

export class Flow {
  // show(state): draws a page. openHome(url): the editor. images / container: config/*.json. settings: { get(), set(patch) }
  // updates: updates.js. working(): how many things SceneClaw is doing right now. app: the desktop app's own updates (appupdate.js). swapApp(): installs the
  // downloaded one and starts it, false when the user wants to stay. openLink(url): the browser
  constructor({ app = null, swapApp = async () => {}, openLink = () => {}, updates = null, working = async () => 0, docker, images, container, show, openHome, log = () => {}, vendors = () => [], minimum = 1100, gpuFinder = findGpu }) {
    Object.assign(this, { app, swapApp, openLink, both: false, appError: null, updates, working, docker, images, box: container, show, openHome, log, vendors, minimum, gpuFinder }); this.turn = 0; this.busy = null; this.state = {}; this.port = 0;
  }
  get name() { return this.box.name; } get old() { return `${this.box.name}-previous`; }
  // every action gets a turn; an older one that is still waiting for something then stops at its next step
  begin() { this.busy?.abort(); this.busy = new AbortController(); return ++this.turn; }
  gone(turn) { return turn !== this.turn; }
  page(turn, state) { if (!this.gone(turn)) { this.state = state; this.show(state); } }
  loading(turn, text, more = {}) { this.page(turn, { view: 'loading', text, ...more }); }
  problem(turn, title, text, buttons = [], more = {}) { this.log(`${title}: ${more.details || text}`); this.page(turn, { view: 'problem', title, text, buttons, ...more }); }

  async start() {
    const turn = this.begin(); this.both = false; this.since = Date.now(); this.loading(turn, 'Looking for Docker');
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
  async change() { const turn = this.begin(); this.both = false; this.since = Date.now(); this.loading(turn, 'Looking at your setup'); if (!await this.needDocker(turn)) return; const c = await this.find(turn); if (this.gone(turn) || c === undefined) return; this.current = c; await this.setupPage(turn, c); }

  // choice: { mode: 'gpu' | 'cpu', port, cpus, memoryGb, network, password }. Returns a message when the choice itself is wrong
  async install(choice) {
    const port = Number(choice.port), mine = this.current?.running && this.current.port === port;
    if (badPort(port)) return 'Choose a port between 1024 and 65535 (not 9897, 9899 or 9988).'; if (!mine && !await portFree(port)) return `Port ${port} is used by another program.`;
    const had = this.current?.network; if (choice.network && (choice.password || !had) && String(choice.password || '').length < 8) return 'Other devices need a password: use at least 8 characters.';
    const turn = this.begin(); this.both = false; this.got = null; this.since = Date.now(); this.last = choice; await this.make(turn, { ...choice, port }); return '';
  }
  // An image that was downloaded a moment ago is used as it is: pressing "Restart" after a download does not ask and download again. null: there is none
  async kept(mode) { const g = this.got; return g && g.mode === mode && g.id && await this.docker.imageId(g.image) === g.id ? g : null; }
  async keep(mode, got) { this.got = { ...got, mode, id: await this.docker.imageId(got.image) }; return this.got; }
  // the image for a choice, downloaded. { image, platform, note } or null (a page explains why). update: SceneClaw is here already, this is a newer one
  async fetchImage(turn, mode, update = false) {
    // what the setup page just asked Docker Hub is not asked again
    const look = async (i) => (this.seen && Date.now() - this.seen.at < 600000 && this.seen[i]?.state !== 'unknown' && this.seen[i]) || this.docker.published(i, arch);
    const arch = this.info.arch, cpu = this.images['cpu-only']; let image = mode === 'gpu' ? this.images['gpu-enabled'] : cpu, note = ''; this.loading(turn, update ? 'Checking for updates' : 'Preparing the download'); let about = await look(image);
    if (mode === 'gpu' && about.state === 'no' && !await this.docker.imageId(image)) { this.log(`${image} is not published: using ${cpu} with the graphics card`); note = 'standard'; image = cpu; about = await look(image); }
    const platform = arch === 'arm64' && about.state === 'yes' && !about.archs.includes('arm64') ? 'linux/amd64' : undefined; if (this.gone(turn)) return null;
    const need = about.state === 'yes' && await this.updates?.missing?.({ docker: this.docker, image, have: [this.current?.imageId], arch: platform ? 'amd64' : arch }).catch((e) => { this.log(`What is missing: ${e.message}`); return null; }); if (this.gone(turn)) return null;
    const { sizes, bytes } = need || about; let last = 0; const page = (p) => ({ view: 'download', image, note, update, begun: p.begun, part: p.part, down: p.down, total: p.total, unpacking: p.unpacking }); this.page(turn, page({ part: 0, down: 0, total: bytes }));
    let begun = false; const quiet = setTimeout(() => { if (!begun) this.page(turn, { ...page({ part: 0, down: 0, total: bytes }), slow: true }); }, 45000);
    try {
      const way = await this.docker.pull(image, { platform, sizes, signal: this.busy.signal, onProgress: (p) => { begun = true; if (Date.now() - last > 200) { last = Date.now(); this.page(turn, page(p)); } } }); this.log(`Downloaded ${image} (${way})`);
    } catch (e) {
      if (this.gone(turn)) return null; const why = known(e); if (['offline', 'limit', 'other', 'unpublished'].includes(why) && await this.docker.imageId(image)) { this.log(`Download failed, using the copy on this computer: ${e.message}`); return this.keep(mode, { image, platform, note }); }
      const [title, text] = { offline: ['The download stopped', 'Check your internet connection. What was already downloaded is kept.'], disk: ['The disk is full', 'SceneClaw needs about 10 GB. Free some space, then try again.'], limit: ['Docker Hub asks you to wait', 'Too many downloads came from your network. Try again in an hour, or sign in with “docker login”.'],
        unpublished: ['SceneClaw was not found on Docker Hub', `The image “${image}” does not exist or is private.`], platform: ['No version for this processor', `“${image}” does not support it.`] }[why] || ['The download failed', 'Docker gave the reason below.'];
      this.problem(turn, title, text, [['again', 'Try again', 'main'], ['setup', 'Back']], { details: e.message }); return null;
    } finally { clearTimeout(quiet); }
    return this.gone(turn) ? null : this.keep(mode, { image, platform, note });
  }
  async make(turn, choice, update = false) {
    const got = await this.kept(choice.mode) || await this.fetchImage(turn, choice.mode, update); if (!got) return; const before = this.current;
    if (choice.network && !await this.docker.has(got.image, LOGIN_FILE)) return this.problem(turn, 'This version cannot be shared yet', 'The SceneClaw version on Docker Hub has no login, so anyone on your network could open it. You can use it on this computer now, and share it after an update.', [['only-me', 'Use it on this computer', 'main'], ['setup', 'Back']]);
    if (this.gone(turn)) return; this.loading(turn, 'Starting SceneClaw');
    const mounts = before?.mounts.length ? before.mounts : [`${this.box.dataVolume}:/data`, `${this.box.glbVolume}:/glb-pack`];
    const next = { name: this.name, image: got.image, platform: got.platform, mode: choice.mode, gpu: choice.mode === 'gpu', port: choice.port, network: !!choice.network, cpus: choice.cpus || 0, memoryGb: choice.memoryGb || 0, mounts, env: before?.env || {}, ports: before?.ports || [], restart: before?.restart || '' };
    // from here to the end nothing may stop half-way: a second action waits for its page
    if (before) try { await this.aside(before); } catch (e) { return this.problem(turn, 'SceneClaw could not be changed', 'The old setup is still there.', [['start', 'Open SceneClaw', 'main']], { details: e.message }); }
    try { await this.docker.create(next); } catch (e) { await this.back(before); return this.gone(turn) ? null : this.startFailed(turn, e, { ...next, name: this.name }); }
    if (!await this.ready(turn, next.port, this.name)) { if (before && !this.gone(turn)) { const shown = this.state; await this.back(before); this.page(turn, { ...shown, title: `${shown.title}. Your old setup is back`, buttons: [['start', 'Open the old setup', 'main']] }); } return; }
    if (choice.network && choice.password) { const r = await this.docker.run(['exec', '-i', this.name, ...setupCommand], { input: `${choice.password}\n${choice.password}\n` }); if (!r.ok) return this.problem(turn, 'The password could not be saved', 'Nobody can sign in from another device until one is set. Set it in the editor: Settings → Login.', [['start', 'Open SceneClaw', 'main']], { details: (r.err || r.out).trim() }); }
    this.last = null; this.got = null; if (before) await this.docker.remove(this.old).catch((e) => this.log(`Could not remove ${this.old}: ${e.message}`)); this.current = await this.docker.inspect(this.name).catch(() => null);
    if (this.both && !this.gone(turn)) { this.both = false; return this.appError ? this.byHand(turn, this.appError) : this.swap(turn); } // the desktop app is new too: the window opens once, with both
    await this.home(turn, next.port, { fresh: !before, reload: true });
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
    this.seen = null; this.got = null; const turn = this.begin(); this.both = false; this.since = Date.now(); this.loading(turn, 'Checking for updates'); if (!await this.needDocker(turn)) return; const c = await this.find(turn); if (this.gone(turn) || c === undefined) return; if (!c) return this.setupPage(turn); this.current = c;
    const [u, a] = await Promise.all([this.look(c), this.app?.look()]); if (this.gone(turn)) return; const newest = () => this.problem(turn, 'You have the newest version', 'There is nothing to update.', [['start', 'Back to SceneClaw', 'main']], { good: true });
    if (a && u?.state !== 'new') return this.offerApp(turn, a); if (u?.state === 'same') return newest(); this.both = !!a && a.stage !== 'manual'; this.appError = null;
    const also = !a ? '' : this.both ? ` The desktop app is updated too${this.appCost(a)}.${this.app.asksPassword ? ' Your computer asks for your password for it.' : ''}` : ' There is a new desktop app as well: get it with “● Update” in the menu bar.';
    if (u?.downloaded) { const { arch } = await this.docker.imageAbout(u.image) || {}; await this.keep(c.gpu ? 'gpu' : 'cpu', { image: u.image, platform: this.info.arch === 'arm64' && arch === 'amd64' ? 'linux/amd64' : undefined, note: '' }); if (this.gone(turn)) return; }
    if (u) return this.problem(turn, u.version ? `SceneClaw ${u.version} is available` : 'A new version is available', `${u.have ? `You have ${u.have}. ` : ''}${u.downloaded ? 'The new one is already downloaded. SceneClaw restarts with it.' : `${u.bytes ? `The download is about ${sizeText(u.bytes)}. ` : ''}You can go on working while it downloads; then SceneClaw restarts.`} ${KEPT}${also}`,
      [['get', 'Update', 'main'], ['start', 'Later']], { good: true, link: u.version ? ['What is new', `${RELEASES}/tag/v${u.version}`] : undefined });
    // it cannot be told from here: download it and compare
    const got = await this.fetchImage(turn, c.gpu ? 'gpu' : 'cpu', true); if (!got || this.gone(turn)) return;
    if (got.id && got.id === c.imageId) return newest();
    this.problem(turn, 'A new version is ready', `SceneClaw restarts with it, and running work stops. ${KEPT}`, [['replace', 'Restart with the new version', 'main'], ['start', 'Later']], { good: true });
  }
  // the Update button: download, then restart with it. Work that is still running is never stopped without asking
  async get() {
    const turn = this.begin(); this.since = Date.now(); this.last = null; if (!this.current) this.current = await this.find(turn); if (this.gone(turn) || !this.current) return;
    const mode = this.current.gpu ? 'gpu' : 'cpu', got = await this.kept(mode) || await this.fetchImage(turn, mode, true); if (!got) return; if (this.both) { this.appError = null; try { await this.fetchApp(turn); } catch (e) { this.appError = e; } if (this.gone(turn)) return; } const n = await this.working().catch(() => 0); if (this.gone(turn)) return;
    if (n) return this.problem(turn, 'The new version is downloaded', `SceneClaw is working on ${n === 1 ? 'something' : `${n} things`} right now, and restarting ends that. You can also restart later: SceneClaw → Check for updates.`, [['replace', 'Restart now', 'main'], ['start', 'Later']], { good: true });
    await this.make(turn, this.same(), true);
  }
  // the desktop app itself. Its container goes on while it is replaced, so running work is not touched
  appCost(a) { return a.stage === 'ready' ? ' (it is already downloaded)' : a.bytes ? ` (at most ${sizeText(a.bytes)})` : ''; }
  offerApp(turn, a) {
    const has = `You have ${this.app.version}. `; if (a.stage === 'manual') return this.problem(turn, `The desktop app ${a.version} is available`, `${has}Download it and install it over the old one. Your projects and settings are kept.`, [['site', 'Open the download page', 'main'], ['start', 'Later']], { good: true });
    this.problem(turn, `The desktop app ${a.version} is available`, `${has}${a.stage === 'ready' ? 'The new one is already downloaded. ' : a.bytes ? `The download is at most ${sizeText(a.bytes)}. ` : ''}This window closes and opens again; work that is running goes on.${this.app.asksPassword ? ' Your computer asks for your password.' : ''}`, [['app', 'Update', 'main'], ['start', 'Later']], { good: true, link: ['What is new', `${RELEASES}/tag/v${a.version}`] });
  }
  async updateApp() {
    const turn = this.begin(); this.both = false; this.since = Date.now(); this.loading(turn, 'Checking for updates'); const a = await this.app.look(); if (this.gone(turn)) return; if (!a) return this.start(); if (a.stage === 'manual') return this.offerApp(turn, a);
    try { await this.fetchApp(turn); } catch (e) { return this.byHand(turn, e); } if (!this.gone(turn)) await this.swap(turn);
  }
  async fetchApp(turn) {
    let last = 0; const page = (p) => ({ view: 'download', what: 'app', begun: false, part: 0, down: 0, total: 0, ...p }); if (this.app.found?.stage !== 'ready') this.page(turn, page());
    await this.app.download((p) => { if (Date.now() - last > 200) { last = Date.now(); this.page(turn, page(p)); } });
  }
  async swap(turn) {
    this.loading(turn, this.app.asksPassword ? 'Your computer asks for your password. After that it takes a moment' : 'Installing the new desktop app');
    try { if (await this.swapApp() === false) await this.start(); } catch (e) {
      if (!e.cancelled) return this.byHand(turn, e); this.problem(turn, 'The desktop app was not updated', 'It needs your password, because it is installed for the whole computer. You can go on with the old one.', [['app', 'Try again', 'main'], ['start', 'Later']], { good: true });
    }
  }
  byHand(turn, e) {
    if (this.gone(turn)) return; this.openLink(DOWNLOAD);
    this.problem(turn, 'The desktop app could not update itself', 'The download page is open in your browser. Install the new one from there, over the old one. Your projects and settings are kept.', [['start', 'Back to SceneClaw', 'main'], ['site', 'Open the download page']], { details: e.message });
  }
  same() { const c = this.current; return { mode: c.gpu ? 'gpu' : 'cpu', port: c.port || this.box.port, cpus: c.cpus, memoryGb: c.memoryGb, network: c.network }; }

  async act(id) { // a button on a problem page
    const turnTo = async (choice, update) => { const turn = this.begin(); this.since = Date.now(); if (!this.current) this.current = await this.find(turn); if (!this.gone(turn) && this.current !== undefined) await this.make(turn, choice, update); };
    if (id === 'start') return this.start(); if (id === 'setup') return this.change(); if (id === 'again') return this.last ? turnTo(this.last) : this.update(); if (id === 'replace') return turnTo(this.same(), true); if (id === 'get') return this.get(); if (id === 'app') return this.updateApp(); if (id === 'site') { this.openLink(DOWNLOAD); return this.start(); }
    const base = this.last || (this.current ? this.same() : { mode: 'cpu', port: this.box.port });
    if (id === 'no-gpu') return turnTo({ ...base, mode: 'cpu' }); if (id === 'only-me') return turnTo({ ...base, network: false, password: '' }); if (id.startsWith('port:')) return turnTo({ ...base, port: Number(id.slice(5)) });
    if (id === 'cancel') { const setup = !this.current; this.begin(); return setup ? this.change() : this.start(); }
    if (id.startsWith('fix:')) { const bad = await fix(id.slice(4), this.docker); if (bad) this.show({ ...this.state, fixFailed: bad }); }
  }
}
