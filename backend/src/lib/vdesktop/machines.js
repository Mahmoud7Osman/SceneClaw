// Machines: saved desktops that recordings start from, with their programs' settings, extensions and sign-ins. A machine is set up on its own desktop
// (“Open Desktop” on a recorder node that has it chosen); every recording gets a copy of it that is thrown away. Setting up and recording both happen
// in ONE folder per machine (desk/<id>), because programs write full paths down, and only a setup is ever saved back. All of it is under localData(),
// outside the projects folder, so it is never served, exported or shared with a project. Where the disk can share blocks (btrfs, XFS) a copy takes
// next to no time and space.
//   machines/<id>/machine.json   its name, and the apps added to its dock (apps.js)
//   machines/<id>/saved/         the machine: home/ and browser/ (the browser's sign-ins)
//   desk/<id>/                   where it runs; the file “unsaved” marks a setup that is not saved yet
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { localData, deskRoot, editorData, editorExtensions } from './dirs.js';
import { cleanApps } from './apps.js';

const run = promisify(execFile);
const ID = /^[a-z0-9]{8}$/; // every id has one length: duplicating a machine rewrites its path in files byte for byte
const fail = (status, message) => Object.assign(new Error(message), { status });
export const CLEAN = 'clean'; // the choice that means no machine
const root = () => path.join(localData(), 'machines');
const machineDir = (id) => { if (!ID.test(String(id))) throw fail(404, 'No such machine.'); return path.join(root(), id); };
const savedDir = (id) => path.join(machineDir(id), 'saved');
const deskDir = (id) => { machineDir(id); return path.join(deskRoot(), id); };
const deskHome = (id) => path.join(deskDir(id), 'home');
const unsaved = (id) => path.join(deskDir(id), 'unsaved');
const remove = (dir) => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });

const busy = new Map(); // id -> 'setup' | 'recording' | 'copying'
export const machineUse = (id) => busy.get(id) || null;

const read = (id) => {
  try { const m = JSON.parse(fs.readFileSync(path.join(machineDir(id), 'machine.json'), 'utf8')); return { id, name: m.name, created: m.created, apps: cleanApps(m.apps), busy: busy.get(id) || null }; }
  catch { return null; }
};
export function listMachines() {
  let ids = []; try { ids = fs.readdirSync(root()).filter((d) => ID.test(d)); } catch { return []; }
  return ids.map(read).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
}
// The recorder's “machine” input, as a choice: names, and “clean”
export const machineChoices = () => [CLEAN, ...listMachines().map((m) => m.name)];
// a choice (or an id) -> what the node stores. An unknown name is kept as it is, so that the run says it is not there instead of starting clean
export function machineId(value) {
  const v = String(value).trim().toLowerCase(); if (v === CLEAN) return '';
  return listMachines().find((m) => m.name.toLowerCase() === v || m.id === v)?.id ?? String(value);
}
export function getMachine(id) {
  const m = read(String(id));
  if (!m) throw fail(404, `The machine chosen on this node${ID.test(String(id)) ? '' : ` (“${id}”)`} is not on this computer (any more): pick another one, or “Clean”.`);
  return m;
}
const nameOf = (name, except) => {
  const clean = String(name || '').replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, 60);
  if (!clean) throw fail(400, 'Give the machine a name.');
  if (clean.toLowerCase() === CLEAN) throw fail(400, `“${CLEAN}” means no machine: pick another name.`);
  if (listMachines().some((m) => m.id !== except && m.name.toLowerCase() === clean.toLowerCase())) throw fail(400, `There is already a machine called “${clean}”.`);
  return clean;
};
const write = (id, m) => fs.writeFileSync(path.join(machineDir(id), 'machine.json'), JSON.stringify(m));

// `from` as it is, sharing its blocks where the file system can; links stay links
async function copy(from, to) {
  remove(to); fs.mkdirSync(to, { recursive: true, mode: 0o700 });
  if (fs.existsSync(from)) await run('cp', ['-a', '--reflink=auto', `${from}/.`, to], { maxBuffer: 1 << 20 });
}
// locks a program left behind name a process of another run: it would refuse to start, or hand over to a stranger
function unlock(desk) {
  for (const dir of ['browser', 'home/.config/Code', 'home/.config/sceneclaw-code']) {
    for (const f of ['SingletonLock', 'SingletonCookie', 'SingletonSocket']) fs.rmSync(path.join(desk, dir, f), { force: true });
  }
}
// an interrupted save left the machine under its old name
function recover(id) { const saved = savedDir(id); if (!fs.existsSync(saved) && fs.existsSync(`${saved}.old`)) fs.renameSync(`${saved}.old`, saved); }
// a setup's desk becomes the machine; the old state is kept until the new one is complete
async function save(id) {
  if (!fs.existsSync(unsaved(id))) return;
  const saved = savedDir(id); const next = `${saved}.new`; const old = `${saved}.old`;
  await copy(deskDir(id), next); fs.rmSync(path.join(next, 'unsaved'), { force: true });
  remove(old); if (fs.existsSync(saved)) fs.renameSync(saved, old);
  fs.renameSync(next, saved); remove(old);
  fs.rmSync(unsaved(id), { force: true });
}

// Takes the machine for a setup or a recording, one at a time. -> { home, browser, done() }
export async function takeMachine(id, use) {
  const machine = getMachine(id);
  if (busy.has(id)) throw fail(409, `The machine “${machine.name}” is in use (${busy.get(id) === 'setup' ? 'open on your desktop' : busy.get(id)}).`);
  busy.set(id, use);
  try {
    recover(id); await save(id); // setup work a stopped backend left unsaved
    await copy(savedDir(id), deskDir(id));
    for (const d of ['home', 'browser']) fs.mkdirSync(path.join(deskDir(id), d), { recursive: true, mode: 0o700 });
    unlock(deskDir(id));
    if (use === 'setup') fs.writeFileSync(unsaved(id), '');
  } catch (e) { busy.delete(id); throw e; }
  let over = false;
  return {
    home: deskHome(id), browser: path.join(deskDir(id), 'browser'),
    async done() { // a setup is saved first; if that fails the desk is left as it is, to be saved next time
      if (over) return; over = true;
      try { if (use === 'setup') await save(id); remove(deskDir(id)); } finally { busy.delete(id); }
    },
  };
}

// A duplicate runs in its own folder: full paths in its files and links are pointed there (same length, so no file changes size)
function repoint(dir, was, now) {
  const from = Buffer.from(was); const to = Buffer.from(now);
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, e.name);
    if (e.isDirectory()) repoint(file, was, now);
    else if (e.isSymbolicLink()) {
      const target = fs.readlinkSync(file); if (!target.startsWith(`${was}/`)) continue;
      fs.rmSync(file); fs.symlinkSync(now + target.slice(was.length), file);
    } else if (e.isFile() && fs.statSync(file).size <= 32 * 1024 * 1024) {
      const data = fs.readFileSync(file); let at = data.indexOf(from); if (at < 0) continue;
      for (; at >= 0; at = data.indexOf(from, at + from.length)) to.copy(data, at);
      fs.writeFileSync(file, data);
    }
  }
}

// This computer's VS Code (settings, keys, snippets, extensions) and git settings. Not its sign-ins: VS Code keeps those in the system keyring.
async function fromThisComputer(id) {
  const home = path.join(savedDir(id), 'home'); const user = path.join(os.homedir(), '.config', 'Code', 'User');
  const take = async (from, to) => { if (!fs.existsSync(from)) return false; fs.mkdirSync(path.dirname(to), { recursive: true }); await run('cp', ['-a', '--reflink=auto', from, to], { maxBuffer: 1 << 20 }); return true; };
  for (const f of ['settings.json', 'keybindings.json', 'snippets']) await take(path.join(user, f), path.join(editorData(home), 'User', f));
  await take(path.join(os.homedir(), '.gitconfig'), path.join(home, '.gitconfig'));
  const ext = path.join(os.homedir(), '.vscode', 'extensions'); const mine = editorExtensions(home);
  if (await take(ext, mine)) { // its list names each extension by its full path: where the machine will run
    const list = path.join(mine, 'extensions.json');
    if (fs.existsSync(list)) fs.writeFileSync(list, fs.readFileSync(list, 'utf8').split(ext).join(editorExtensions(deskHome(id))));
  }
}

// from: 'blank', 'computer' (this computer's VS Code and git settings), or the id of a machine to copy
export async function createMachine({ name, from = 'blank' } = {}) {
  const clean = nameOf(name);
  const source = from && from !== 'blank' && from !== 'computer' ? getMachine(from) : null;
  if (source && busy.has(source.id)) throw fail(409, `Close “${source.name}” first, then copy it.`);
  const id = crypto.randomBytes(4).toString('hex');
  if (source) busy.set(source.id, 'copying');
  busy.set(id, 'copying');
  try {
    fs.mkdirSync(path.join(savedDir(id), 'home'), { recursive: true, mode: 0o700 });
    if (from === 'computer') await fromThisComputer(id);
    if (source) { recover(source.id); await save(source.id); await copy(savedDir(source.id), savedDir(id)); repoint(savedDir(id), deskDir(source.id), deskDir(id)); }
    write(id, { name: clean, created: Date.now(), apps: source?.apps });
  } catch (e) { remove(machineDir(id)); throw e; }
  finally { busy.delete(id); if (source) busy.delete(source.id); }
  return read(id);
}
export function renameMachine(id, name) {
  const m = getMachine(id); write(id, { name: nameOf(name, id), created: m.created, apps: m.apps }); return read(id);
}
// the apps of this computer its dock has besides the usual ones
export function setMachineApps(id, apps) {
  const m = getMachine(id); write(id, { name: m.name, created: m.created, apps: cleanApps(apps) }); return read(id);
}
export function deleteMachine(id) {
  const m = getMachine(id);
  if (busy.has(id)) throw fail(409, `The machine “${m.name}” is in use: close its desktop, or wait for the recording to finish.`);
  remove(deskDir(id)); remove(machineDir(id));
}
