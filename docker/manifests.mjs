// Used by the Dockerfile: copies each package.json / package-lock.json with only what decides which packages are installed, so that a changed script,
// description or version number does not make a new layer of node_modules (hundreds of MB for everyone who updates).
import fs from 'node:fs';
import path from 'node:path';

const [from, to] = process.argv.slice(2), KEEP = ['name', 'private', 'type', 'dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies', 'overrides'];
for (const dir of ['core', 'backend', 'frontend']) {
  const read = (f) => JSON.parse(fs.readFileSync(path.join(from, dir, f), 'utf8')), write = (f, v) => fs.writeFileSync(path.join(to, dir, f), JSON.stringify(v, null, 2));
  const own = read('package.json'), lock = read('package-lock.json'); fs.mkdirSync(path.join(to, dir), { recursive: true });
  if (['preinstall', 'install', 'postinstall', 'prepare'].some((s) => own.scripts?.[s])) throw new Error(`${dir}/package.json has an install script: the Dockerfile leaves scripts out, so run it there in a step of its own`);
  write('package.json', Object.fromEntries(KEEP.filter((k) => own[k]).map((k) => [k, own[k]])));
  delete lock.version; if (lock.packages?.['']) { delete lock.packages[''].version; delete lock.packages[''].license; }
  write('package-lock.json', lock);
}
