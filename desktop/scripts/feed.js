// The AppImage, deb and rpm are made one after the other, and each run writes its own latest-linux.yml: the file that tells an installed app what is new.
// This makes one of them. They cannot be made in one run: deb and rpm would write "how was I installed" into the same folder at the same time.
//   node scripts/feed.js <result> <part>...
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';

const [result, ...names] = process.argv.slice(2), parts = names.map((f) => yaml.load(fs.readFileSync(f, 'utf8'))), first = parts[0], dir = path.dirname(result);
for (const p of parts) if (p.version !== first.version || p.vendor !== first.vendor) throw new Error('The installers were made from different versions. Make them again.');
const files = parts.flatMap((p) => p.files);
for (const f of files) if (createHash('sha512').update(fs.readFileSync(path.join(dir, f.url))).digest('base64') !== f.sha512) throw new Error(`${f.url} was changed after it was made`);
fs.writeFileSync(result, yaml.dump({ ...first, files }, { lineWidth: -1 })); for (const f of names) fs.rmSync(f);
