// Is there a newer SceneClaw? Asks the registry which image its tag points to now, and compares that fingerprint (digest) with the one that is
// installed. The question is a HEAD request: it downloads nothing and Docker Hub does not count it as a pull. Only when there IS a new one are its
// descriptions read, once, for the version and the size of what is missing here. Nothing about this computer is sent.
import { tagged } from './docker.js';

export const RELEASES = 'https://github.com/Mahmoud7Osman/SceneClaw/releases', DOWNLOAD = 'https://sceneclaw.org/#download'; // DOWNLOAD: where people get the desktop app
const INDEX = ['application/vnd.oci.image.index.v1+json', 'application/vnd.docker.distribution.manifest.list.v2+json'], ONE = ['application/vnd.oci.image.manifest.v1+json', 'application/vnd.docker.distribution.manifest.v2+json'];

// "user/name:tag" -> where to ask. null: fixed to one digest, so there is never an update
export function place(image) {
  if (image.includes('@')) return null; const full = tagged(image), cut = full.lastIndexOf(':'), tag = full.slice(cut + 1), parts = full.slice(0, cut).split('/');
  const own = parts.length > 1 && /[.:]|^localhost$/.test(parts[0]) ? parts.shift() : 'docker.io', hub = ['docker.io', 'index.docker.io'].includes(own); if (hub && parts.length === 1) parts.unshift('library');
  return { host: hub ? 'registry-1.docker.io' : own, name: parts.join('/'), tag };
}
// 1.2.0 > 1.1.9, 1.2.0 > 1.2.0-beta.1. Anything that is not a version is never newer
const VERSION = /^v?(\d+)\.(\d+)\.(\d+)(-[\w.-]+)?$/;
export function newerVersion(a, b) { const x = VERSION.exec(a || ''), y = VERSION.exec(b || ''); if (!x || !y) return false; for (const i of [1, 2, 3]) if (Number(x[i]) !== Number(y[i])) return Number(x[i]) > Number(y[i]); return !x[4] && !!y[4]; }
export const plainVersion = (v) => (VERSION.exec(v || '') ? String(v).replace(/^v/, '') : ''); // '' for "edge" and the like

export class Updates {
  constructor({ fetch: get = fetch, log = () => {} } = {}) { this.fetch = get; this.log = log; this.known = new Map(); }
  async ask(at, path, { method = 'GET', accept } = {}) {
    const url = `${/^(localhost|127\.0\.0\.1)(:|$)/.test(at.host) ? 'http' : 'https'}://${at.host}/v2/${at.name}/${path}`, go = (token) => this.fetch(url, { method, signal: AbortSignal.timeout(15000), headers: { ...(accept ? { Accept: accept.join(', ') } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
    let r = await go();
    if (r.status === 401) { // public images too: the registry names the place that hands out a visitor's pass
      const how = Object.fromEntries([...(r.headers.get('www-authenticate') || '').matchAll(/(\w+)="([^"]*)"/g)].map((m) => [m[1], m[2]])); if (!/^https:\/\//.test(how.realm || '')) throw new Error('the registry wants a sign-in');
      const t = await this.fetch(`${how.realm}?${new URLSearchParams({ service: how.service || '', scope: `repository:${at.name}:pull` })}`, { signal: AbortSignal.timeout(15000) }); const pass = t.ok ? await t.json() : {}; r = await go(pass.token || pass.access_token || 'none');
    }
    if (!r.ok) throw Object.assign(new Error(`${at.host} answered ${r.status}`), { status: r.status }); return r;
  }
  // the digest the tag points to now
  async newest(image) { const at = place(image); if (!at) return ''; return (await this.ask(at, `manifests/${at.tag}`, { method: 'HEAD', accept: [...INDEX, ...ONE] })).headers.get('docker-content-digest') || ''; }
  // what is in it: { version, layers: [{ id, size }] }
  async about(image, digest, arch) {
    const key = `${digest} ${arch}`; if (this.known.has(key)) return this.known.get(key); const at = place(image);
    let m = await (await this.ask(at, `manifests/${digest}`, { accept: [...INDEX, ...ONE] })).json();
    if (m.manifests) { const list = m.manifests.filter((x) => x.platform?.os === 'linux'), one = list.find((x) => x.platform.architecture === arch) || list[0]; m = await (await this.ask(at, `manifests/${one.digest}`, { accept: ONE })).json(); }
    const c = await (await this.ask(at, `blobs/${m.config.digest}`)).json(), ids = c.rootfs?.diff_ids || [];
    const found = { version: plainVersion(c.config?.Labels?.['org.opencontainers.image.version']), layers: m.layers.map((l, i) => ({ id: ids[i], size: l.size, short: String(l.digest || '').replace('sha256:', '').slice(0, 12) })) }; this.known.set(key, found); return found;
  }

  // What a download of this image really takes: only the layers that no image on this computer has. have: more images to look into (the one in use).
  // { bytes, sizes: { short layer id: bytes } }, or null when it cannot be told
  async missing({ docker, image, have = [], arch = 'amd64' }) {
    const digest = await this.newest(image); if (!digest) return null; const [about, ...here] = await Promise.all([this.about(image, digest, arch), ...[...have, tagged(image)].filter(Boolean).map((i) => docker.imageAbout(i))]);
    const mine = new Set(here.flatMap((i) => i?.layers || [])), list = about.layers.filter((l) => !mine.has(l.id)); return { bytes: list.reduce((n, l) => n + l.size, 0), sizes: Object.fromEntries(list.map((l) => [l.short, l.size])) };
  }

  // container: docker.inspect(). images: the ones to take, best first.
  // -> { state: 'same' | 'new' | 'unknown', image, digest, version, have, bytes, downloaded }. downloaded: it is on this computer, only SceneClaw does not run on it yet. unknown: made from another image or tag, built here, or no answer
  async look({ docker, container, images, arch = 'amd64' }) {
    if (!images.map(tagged).includes(tagged(container.image))) return { state: 'unknown' }; const here = await docker.imageAbout(container.imageId); if (!here?.digests.length) return { state: 'unknown' };
    let image = '', digest = ''; for (const i of images) try { digest = await this.newest(i); if (digest) { image = i; break; } } catch (e) { if (![401, 404].includes(e.status)) throw e; /* not published: the next one */ }
    if (!digest) return { state: 'unknown' }; const have = plainVersion(here.version); if (here.digests.includes(digest)) return { state: 'same', image, digest, have };
    let about = null; try { about = await this.about(image, digest, arch); } catch (e) { this.log(`About the new image: ${e.message}`); }
    const next = await docker.imageAbout(tagged(image)), downloaded = !!next?.digests.includes(digest), mine = new Set([...here.layers, ...(next?.layers || [])]);
    return { state: 'new', image, digest, have, version: about?.version || '', bytes: about && !downloaded ? about.layers.filter((l) => !mine.has(l.id)).reduce((n, l) => n + l.size, 0) : 0, downloaded };
  }
  // the newest version of the desktop app, from the address GitHub's "latest release" leads to. Only for who cannot update itself (appupdate.js)
  async app() { const r = await this.fetch(`${RELEASES}/latest`, { method: 'HEAD', signal: AbortSignal.timeout(15000) }); return plainVersion(decodeURIComponent(/\/releases\/tag\/([^/?#]+)/.exec(r.url)?.[1] || '')); }
}
