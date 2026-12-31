// Everything the launcher asks of Docker. The docker program is always called with a list of arguments, never through a shell. Only the download uses
// Docker's own API as well (when it is reachable on a socket), because `docker pull` reports no percentages to a program.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const win = process.platform === 'win32', mac = process.platform === 'darwin';
export const INSIDE_PORT = 9898; // the editor's port in the container, unless FRONTEND_PORT says otherwise
export const LABEL = 'sceneclaw.launcher';

// Apps started from the Dock / Start menu do not get the terminal's PATH, so the usual places are tried as well
export function findDocker(env = process.env) {
  const exe = win ? 'docker.exe' : 'docker', home = os.homedir();
  const places = [...(env.PATH || env.Path || '').split(path.delimiter),
    ...(win ? [path.join(env.ProgramFiles || 'C:\\Program Files', 'Docker\\Docker\\resources\\bin'), path.join(env.LOCALAPPDATA || '', 'Programs\\DockerDesktop\\resources\\bin')]
      : mac ? ['/usr/local/bin', '/opt/homebrew/bin', path.join(home, '.docker/bin'), '/Applications/Docker.app/Contents/Resources/bin', path.join(home, 'Applications/Docker.app/Contents/Resources/bin'), path.join(home, '.orbstack/bin')]
        : ['/usr/bin', '/usr/local/bin', '/snap/bin'])];
  for (const dir of places) { if (!dir || !path.isAbsolute(dir)) continue; const f = path.join(dir, exe); try { if (fs.statSync(f).isFile()) return f; } catch { /* next */ } }
  return null;
}

// runs a program; never throws. onLine gets every line of both outputs
export function call(file, args, { timeout = 30000, input, env, onLine, signal } = {}) {
  return new Promise((resolve) => {
    let out = '', err = '', done = false, late = false, child;
    const end = (code) => { if (done) return; done = true; clearTimeout(timer); signal?.removeEventListener('abort', stop); resolve({ code, out, err, late, ok: code === 0 }); };
    const stop = () => { try { child?.kill(); } catch { /* gone */ } };
    const timer = timeout ? setTimeout(() => { late = true; stop(); setTimeout(() => end(-1), 1500); }, timeout) : null;
    try { child = spawn(file, args, { env: { ...process.env, ...env }, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }); } catch (e) { err = e.message; return end(-1); }
    signal?.addEventListener('abort', stop); if (signal?.aborted) stop();
    const lines = (add) => { let rest = ''; return (b) => { const t = b.toString(); add(t); if (!onLine) return; const all = (rest + t).split(/\r?\n|\r/); rest = all.pop(); all.forEach((l) => l && onLine(l)); }; };
    child.stdout.on('data', lines((t) => { out = (out + t).slice(-4e6); })); child.stderr.on('data', lines((t) => { err = (err + t).slice(-2e5); }));
    child.on('error', (e) => { err += e.message; end(-1); }); child.on('close', end);
    child.stdin.on('error', () => {}); child.stdin.end(input ?? '');
  });
}

const json = (t) => { try { return JSON.parse(t); } catch { return null; } };
export const tagged = (image) => (/[:@][^/]*$/.test(image) ? image : `${image}:latest`);

// What a failed `docker` call means, from its words. Exported for the tests
export function meaning(text) {
  const t = String(text || '');
  if (/permission denied|access is denied|elevated privileges/i.test(t) && /docker(_engine|\.sock|DesktopLinuxEngine)|daemon|pipe/i.test(t)) return 'denied';
  if (/cannot connect to the docker daemon|failed to connect to the docker api|is the docker daemon running|error during connect|docker desktop is (not running|unable)|connection refused/i.test(t)) return 'stopped';
  if (/port is already allocated|address already in use|ports are not available|bind: |forbidden by its access permissions/i.test(t)) return 'port';
  if (/could not select device driver|nvidia-container|unresolvable CDI|CDI device|libnvidia|nvml|nvidia-smi|\/dev\/nvidia/i.test(t)) return 'gpu';
  if (/no matching manifest|does not match the (specified|detected) platform/i.test(t)) return 'platform';
  if (/access to the resource is denied|pull access denied|repository does not exist|manifest unknown|no such manifest|manifest for .* not found|authentication required/i.test(t)) return 'unpublished';
  if (/no space left/i.test(t)) return 'disk';
  if (/toomanyrequests|rate limit/i.test(t)) return 'limit';
  if (/no such host|i\/o timeout|network is unreachable|TLS handshake timeout|temporary failure in name resolution|context deadline exceeded|EOF$/i.test(t)) return 'offline';
  if (/is already in use by container/i.test(t)) return 'exists';
  return 'other';
}

// The `docker run` command. No --memory, --cpus or any other limit unless the user asked for one. Settings with secrets go through the environment
// ("-e NAME" without a value), so they are never visible in the process list.
export function runArgs({ name, image, port = INSIDE_PORT, network = false, gpu = false, cpus = 0, memoryGb = 0, platform, mounts, env = {}, mode, ports = [], restart = '' }) {
  return ['run', '-d', '--name', name, '--label', `${LABEL}=${mode || (gpu ? 'gpu' : 'cpu')}`, '--add-host=host.docker.internal:host-gateway',
    '-p', `${network ? '0.0.0.0' : '127.0.0.1'}:${port}:${port}`, ...ports.flatMap((p) => ['-p', p]), ...(restart ? ['--restart', restart] : []), ...mounts.flatMap((m) => ['-v', m]), '-e', `FRONTEND_PORT=${port}`, // same number inside, so the links the editor shows are right
    ...(network ? ['-e', 'SCENECLAW_ALLOW_ALL_ORIGINS=1'] : []), ...Object.keys(env).flatMap((k) => ['-e', k]),
    ...(gpu ? ['--gpus', 'all'] : []), ...(cpus ? ['--cpus', String(cpus)] : []), ...(memoryGb ? ['--memory', `${memoryGb}g`] : []), ...(platform ? ['--platform', platform] : []), tagged(image)];
}

// `docker inspect` of a container (and of its image) -> what the launcher needs to know, and to make the same one again
export function describe(c, imageEnv = []) {
  const all = Object.fromEntries((c.Config?.Env || []).map((x) => [x.slice(0, x.indexOf('=')), x.slice(x.indexOf('=') + 1)])), h = c.HostConfig || {};
  const inside = Number(all.FRONTEND_PORT) || INSIDE_PORT, bound = (h.PortBindings || {})[`${inside}/tcp`]?.[0], hostNet = h.NetworkMode === 'host';
  const ours = new Set(['FRONTEND_PORT', 'SCENECLAW_ALLOW_ALL_ORIGINS', 'PATH', 'HOME', 'HOSTNAME']), known = new Set(imageEnv);
  return {
    id: c.Id, name: String(c.Name || '').replace(/^\//, ''), image: c.Config?.Image || '', imageId: c.Image, running: !!c.State?.Running, paused: !!c.State?.Paused, status: c.State?.Status, exitCode: c.State?.ExitCode, error: c.State?.Error || '',
    launcher: c.Config?.Labels?.[LABEL] || '', isSceneClaw: 'SCENECLAW_HOME' in all || /sceneclaw/i.test(c.Config?.Image || ''),
    port: hostNet ? inside : Number(bound?.HostPort) || (bound && Number(((c.NetworkSettings?.Ports || {})[`${inside}/tcp`] || [])[0]?.HostPort)) || 0,
    network: hostNet || (!!bound && !/^(127\.|::1$)/.test(bound.HostIp || '')) && all.SCENECLAW_ALLOW_ALL_ORIGINS === '1',
    gpu: (h.DeviceRequests || []).some((d) => (d.Capabilities || []).flat().includes('gpu') || d.Driver === 'nvidia' || (d.DeviceIDs || []).some((x) => /nvidia/.test(x))),
    cpus: (h.NanoCpus || 0) / 1e9, memoryGb: Math.round((h.Memory || 0) / 2 ** 30 * 10) / 10,
    ports: Object.entries(h.PortBindings || {}).filter(([k]) => k !== `${inside}/tcp`).flatMap(([k, l]) => (l || []).filter((b) => b.HostPort).map((b) => `${b.HostIp ? `${b.HostIp.includes(':') ? `[${b.HostIp}]` : b.HostIp}:` : ''}${b.HostPort}:${k}`)),
    restart: ['', 'no'].includes(h.RestartPolicy?.Name || '') ? '' : h.RestartPolicy.Name + (h.RestartPolicy.MaximumRetryCount ? `:${h.RestartPolicy.MaximumRetryCount}` : ''),
    mounts: (c.Mounts || []).filter((m) => m.Type === 'volume' || m.Type === 'bind').map((m) => `${m.Type === 'volume' ? m.Name : m.Source}:${m.Destination}${m.RW === false ? ':ro' : ''}`),
    env: Object.fromEntries((c.Config?.Env || []).filter((x) => !known.has(x)).map((x) => [x.slice(0, x.indexOf('=')), all[x.slice(0, x.indexOf('='))]]).filter(([k]) => k && !ours.has(k))),
  };
}

// The download's progress. sizes: { short layer id: bytes } of what has to be downloaded (may be empty). Layers that are on this computer already do not count, also
// when that only turns out on the way. 85% is the download, the rest is unpacking
export function progressOf(sizes = {}) {
  const got = new Map(), size = (id) => sizes[id] || got.get(id)?.total || 0;
  return {
    line({ id, status = '', progressDetail: p = {} }) {
      if (!id || /^Pulling from/i.test(status) || !/^[0-9a-f]{12}$/.test(id)) return;
      const l = got.get(id) || { down: 0, out: 0, total: 0 }; got.set(id, l); if (/^Already exists/i.test(status) && !l.down) l.had = true;
      if (/^Downloading/i.test(status)) { if (p.total > 0) l.total = p.total; l.down = p.current || l.down; } else if (/^(Verifying|Download complete)/i.test(status)) l.down = 'all';
      else if (/^Extracting/i.test(status)) { l.down = 'all'; if (p.total > 0 && p.units !== 's') l.out = Math.min(.95, p.current / p.total); } else if (/^(Pull complete|Already exists)/i.test(status)) { l.down = 'all'; l.out = 1; }
    },
    now() {
      const ids = new Set([...Object.keys(sizes), ...got.keys()]); let total = 0, down = 0, out = 0;
      for (const id of ids) { const s = size(id) || 1, l = got.get(id); if (l?.had) continue; total += s; if (l) { down += l.down === 'all' ? s : Math.min(s, l.down); out += l.out * s; } }
      return { begun: got.size > 0, total: Object.keys(sizes).length ? total : 0, down, part: total ? .85 * down / total + .15 * out / total : got.size ? 1 : 0, unpacking: total > 0 && down >= total * .999 };
    },
  };
}

export const freePort = (port, host = '127.0.0.1') => new Promise((r) => { const s = net.createServer(); s.once('error', () => r(false)); s.listen({ port, host, exclusive: true }, () => s.close(() => r(true))); });
const answers = (port) => new Promise((r) => { const s = net.connect({ port, host: '127.0.0.1' }), end = (v) => { s.destroy(); r(v); }; s.setTimeout(400, () => end(false)); s.once('connect', () => end(true)); s.once('error', () => end(false)); });
// free on this computer and for the network. Windows: listening for the network, even for a moment, makes its firewall ask the user. There, a program that has the port is found by calling it
export const portFree = async (port, windows = win) => await freePort(port) && (windows ? !await answers(port) : await freePort(port, '0.0.0.0'));
const TAKEN_INSIDE = new Set([9897, 9899, 9988]); // used by SceneClaw itself in the container
export const badPort = (p) => !Number.isInteger(p) || p < 1024 || p > 65535 || TAKEN_INSIDE.has(p);
export async function nextPort(from = INSIDE_PORT) { for (let p = from; p < from + 400 && p < 65536; p += 10) if (!badPort(p) && await portFree(p)) return p; return 0; }

export class Docker {
  constructor(file = findDocker()) { this.file = file; }
  // docker's own folder goes on the PATH: its helpers (docker-credential-desktop…) live there
  env() { return this.file ? { PATH: `${path.dirname(this.file)}${path.delimiter}${process.env.PATH || process.env.Path || ''}` } : {}; }
  run(args, o = {}) { return call(this.file, args, { ...o, env: { ...this.env(), ...o.env } }); }
  async must(args, o) { const r = await this.run(args, o); if (r.ok) return r.out.trim(); const text = (r.err || r.out).trim() || (r.late ? 'Docker did not answer in time.' : 'Docker gave no reason.'); throw Object.assign(new Error(text), { why: r.late && !r.err ? 'late' : meaning(text) }); }

  // { ok, problem: 'missing' | 'stopped' | 'denied' | 'windows-containers', text, info }
  async check() {
    if (!this.file || !fs.existsSync(this.file)) this.file = findDocker(); if (!this.file) return { ok: false, problem: 'missing', text: '' };
    const r = await this.run(['info', '--format', '{{json .}}'], { timeout: 20000 }), i = json(r.out) || {};
    if (!i.ServerVersion) { const text = (r.err || (i.ServerErrors || []).join(' ')).trim(), why = meaning(text); return { ok: false, problem: why === 'denied' ? 'denied' : 'stopped', text }; }
    if (i.OSType === 'windows') return { ok: false, problem: 'windows-containers', text: '' };
    return { ok: true, info: { version: i.ServerVersion, arch: /aarch64|arm64/i.test(i.Architecture) ? 'arm64' : 'amd64', cpus: i.NCPU, memory: i.MemTotal, root: i.DockerRootDir, system: i.OperatingSystem || '', kernel: i.KernelVersion || '',
      desktop: /docker desktop/i.test(i.OperatingSystem || ''), nvidia: 'nvidia' in (i.Runtimes || {}) || (i.DiscoveredDevices || []).some((d) => /nvidia\.com\/gpu/.test(d.ID)) } };
  }

  async inspect(name) {
    const r = await this.run(['container', 'inspect', name]); if (!r.ok) { if (/no such/i.test(r.err)) return null; throw Object.assign(new Error(r.err.trim()), { why: meaning(r.err) }); }
    const c = json(r.out)?.[0]; if (!c) return null; const i = json((await this.run(['image', 'inspect', c.Image])).out)?.[0];
    return describe(c, i?.Config?.Env || []);
  }
  // an image on this computer: its fingerprints on the registry (none when it was built here), its layers, and the version it says it is
  async imageAbout(id) {
    const i = json((await this.run(['image', 'inspect', id])).out)?.[0]; return i ? { digests: (i.RepoDigests || []).map((d) => d.split('@')[1]), layers: i.RootFS?.Layers || [], version: i.Config?.Labels?.['org.opencontainers.image.version'] || '', arch: i.Architecture || '' } : null;
  }
  async imageId(image) { const r = await this.run(['image', 'inspect', '--format', '{{.Id}}', tagged(image)]); return r.ok ? r.out.trim() : ''; }

  // Is it on the registry, for which processors, and how big? { state: 'yes' | 'no' | 'unknown', archs, sizes, bytes }
  async published(image, arch = 'amd64') {
    const r = await this.run(['manifest', 'inspect', tagged(image)], { timeout: 25000 }), m = r.ok && json(r.out);
    if (!m) return { state: meaning(r.err) === 'unpublished' ? 'no' : 'unknown', archs: [], sizes: {}, bytes: 0 };
    const list = (m.manifests || []).filter((x) => x.platform?.os === 'linux'), archs = m.manifests ? list.map((x) => x.platform.architecture) : ['amd64'], one = list.find((x) => x.platform.architecture === arch) || list[0];
    const full = m.layers ? m : one && json((await this.run(['manifest', 'inspect', `${image.replace(/[:@][^/]*$/, '')}@${one.digest}`], { timeout: 25000 })).out);
    const sizes = Object.fromEntries((full?.layers || []).map((l) => [l.digest.replace('sha256:', '').slice(0, 12), l.size]));
    return { state: 'yes', archs, sizes, bytes: Object.values(sizes).reduce((a, b) => a + b, 0) };
  }

  // the socket / named pipe of Docker's API, or null (a remote or ssh Docker: `docker pull` is used then)
  async socket() {
    const host = process.env.DOCKER_HOST || (await this.run(['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}'])).out.trim();
    if (/^unix:\/\//.test(host)) return host.slice(7); if (/^npipe:\/\//.test(host)) return host.slice(8).replace(/\//g, '\\'); return null;
  }
  async pull(image, { platform, sizes, onProgress = () => {}, signal } = {}) {
    const bar = progressOf(sizes), say = () => onProgress(bar.now()), socket = await this.socket(), full = tagged(image);
    if (socket) try { await this.pullApi(socket, full, platform, (l) => { bar.line(l); say(); }, signal); return 'api'; } catch (e) { if (signal?.aborted || e.said) throw e; /* no answer on the socket: the program knows better */ }
    let last = ''; const r = await this.run(['pull', ...(platform ? ['--platform', platform] : []), full], { timeout: 0, signal, onLine: (l) => { last = l; const m = /^([0-9a-f]{12}): (.*)$/.exec(l); if (m) { bar.line({ id: m[1], status: m[2] }); say(); } } });
    if (signal?.aborted) throw Object.assign(new Error('Cancelled'), { why: 'cancelled' }); if (!r.ok) { const text = r.err.trim() || last; throw Object.assign(new Error(text), { why: meaning(text) }); }
    return 'cli';
  }
  pullApi(socketPath, full, platform, onLine, signal) {
    const at = full.lastIndexOf(':'), q = new URLSearchParams({ fromImage: full.slice(0, at), tag: full.slice(at + 1), ...(platform ? { platform } : {}) });
    return new Promise((resolve, reject) => {
      const fail = (text, said) => reject(Object.assign(new Error(text), { why: signal?.aborted ? 'cancelled' : meaning(text), said }));
      const q1 = http.request({ socketPath, path: `/images/create?${q}`, method: 'POST', signal, headers: { Host: 'docker' } }, (res) => {
        let rest = '', bad = ''; res.setEncoding('utf8');
        const line = (t) => { const l = json(t); if (!l) return; if (l.error || l.message) bad = l.error || l.message; else onLine(l); };
        res.on('data', (t) => { const all = (rest + t).split('\n'); rest = all.pop(); all.forEach((x) => x.trim() && line(x)); });
        res.on('end', () => { if (rest.trim()) line(rest); if (bad || res.statusCode >= 300) fail(bad || `Docker answered ${res.statusCode}`, true); else resolve(); }); res.on('error', (e) => fail(e.message, true)); res.on('aborted', () => fail('The download was interrupted.', true));
      });
      q1.on('error', (e) => fail(e.message)); q1.end();
    });
  }

  create(o) { return this.must(runArgs(o), { timeout: 180000, env: o.env }); }
  start(name) { return this.must(['start', name], { timeout: 120000 }); }
  stop(name) { return this.must(['stop', '-t', '20', name], { timeout: 60000 }); }
  rename(from, to) { return this.must(['rename', from, to]); }
  remove(name) { return this.must(['rm', name]); } // never -f and never -v: a running one and the user's projects cannot be deleted by this
  async logs(name, tail = 60) { const r = await this.run(['logs', '--tail', String(tail), name]); return (r.out + r.err).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').trim(); }
  async has(image, file) { return (await this.run(['run', '--rm', '--network', 'none', '--entrypoint', 'test', tagged(image), '-e', file], { timeout: 60000 })).ok; }
}
