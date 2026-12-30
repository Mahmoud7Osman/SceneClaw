// A short code for everything the desktop app is made of. build.sh puts it into the app and into the release's update files, so an app can tell a release
// with a new desktop app from one where only the Docker image changed. The version number is not part of it.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), hash = createHash('sha256');
const all = (f) => (fs.statSync(path.join(here, f)).isDirectory() ? fs.readdirSync(path.join(here, f)).sort().flatMap((x) => all(`${f}/${x}`)) : [f]);
for (const f of ['build', 'config', 'package-lock.json', 'package.json', 'scripts/rpm-after.sh', 'src', 'ui'].flatMap(all)) hash.update(`${f}\0`).update(fs.readFileSync(path.join(here, f), 'latin1').replace(/\r\n/g, '\n')).update('\0'); // Git on Windows changes the line ends
console.log(`app-${hash.digest('hex').slice(0, 16)}`); // letters first: a number would lose its zeros on the way
