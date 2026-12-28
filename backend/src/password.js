// Set, change or remove the editor's password from the terminal; works while SceneClaw runs. Whoever can run this owns the data folder, so the old
// password is not asked for: this is also the way back in when it is forgotten.
//   ./start.sh password [--remove]          Docker:  docker exec -it sceneclaw node /app/backend/src/password.js [--remove]
import readline from 'node:readline';
import { config } from './config.js';
import { setPassword, removePassword, fromEnv, MIN_LENGTH, DAYS, NETWORK } from './lib/auth.js';

const tty = !!process.stdin.isTTY; const lines = tty ? null : readline.createInterface({ input: process.stdin })[Symbol.asyncIterator]();
const done = (code, text) => { (code ? console.error : console.log)(`\n   ${text}\n`); process.exit(code); };
// one line typed without showing it (Ctrl+C stops, Backspace and Ctrl+U work); from a pipe: one line of it
async function ask(text) {
  if (!tty) return String((await lines.next()).value ?? '');
  process.stdout.write(text); const { stdin } = process; stdin.setRawMode(true); stdin.setEncoding('utf8'); stdin.resume(); let typed = '';
  return new Promise((resolve) => {
    const heard = (keys) => {
      for (const c of keys.replace(/\x1b(\[[0-9;?]*[ -/]*[@-~]|O.)/g, '')) { // arrow keys and pasting marks are not part of it
        if (c === '\r' || c === '\n') { stdin.off('data', heard); stdin.setRawMode(false); stdin.pause(); process.stdout.write('\n'); return resolve(typed); }
        if (c === '\x03' || c === '\x04') { stdin.setRawMode(false); done(1, 'Nothing was changed.'); }
        if (c === '\x7f' || c === '\b') typed = [...typed].slice(0, -1).join(''); else if (c === '\x15') typed = ''; else if (c >= ' ') typed += c;
      }
    };
    stdin.on('data', heard);
  });
}

if (fromEnv()) done(1, 'The password comes from SCENECLAW_PASSWORD (in .env or the environment): change it there and restart.');
if (process.argv.includes('--remove')) { removePassword(); done(0, NETWORK ? 'The password was removed. The editor is open to the network, so it stays closed until you set a new one.' : 'The password was removed: the editor opens without a login.'); }
const first = await ask(`   New password (at least ${MIN_LENGTH} characters): `);
if (first.length < MIN_LENGTH) done(1, `Too short: use at least ${MIN_LENGTH} characters. Nothing was changed.`);
if (tty && (await ask('   The same again: ')) !== first) done(1, 'The two are not the same. Nothing was changed.');
await setPassword(first); done(0, `The password is set (${config.home}/auth.json). A sign-in lasts ${DAYS} days; everyone has to sign in again.`);
