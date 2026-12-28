// The saved desktops recordings can start from (lib/vdesktop/machines.js). Setting one up is “Open Desktop” on a recorder node that has it chosen.
import express from 'express';
import { listMachines, createMachine, renameMachine, setMachineApps, deleteMachine } from '../lib/vdesktop/machines.js';
import { releaseMachine, dockChanged } from '../lib/vdesktop/viewer.js';
import { listApps, iconFile } from '../lib/vdesktop/apps.js';

export const mount = '/api/machines';
export default function machines() {
  const r = express.Router();
  r.use(express.json());
  const handle = (fn) => async (q, res) => {
    try { const extra = await fn(q); res.json({ ...extra, machines: listMachines() }); }
    catch (e) { res.status(e.status || 400).json({ error: e.message }); }
  };
  r.get('/', handle(() => {}));
  r.post('/', handle(async (q) => {
    if (q.body?.from && !['blank', 'computer'].includes(q.body.from)) await releaseMachine(q.body.from); // copying one left open: save it first
    return { machine: await createMachine(q.body || {}) };
  }));
  // the programs of this computer that can be added to a machine's dock, and their pictures
  r.get('/apps', (q, res) => res.json({ apps: listApps() }));
  r.get('/apps/:app/icon', (q, res) => {
    const file = iconFile(q.params.app); if (!file) return res.status(404).end();
    res.set({ 'Cache-Control': 'max-age=3600', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox", 'X-Content-Type-Options': 'nosniff' }).sendFile(file, { dotfiles: 'allow' });
  });
  r.patch('/:machine', handle(async (q) => {
    if (q.body?.name != null) renameMachine(q.params.machine, q.body.name);
    if (q.body?.apps) { setMachineApps(q.params.machine, q.body.apps); await dockChanged(q.params.machine); }
  }));
  r.delete('/:machine', handle(async (q) => { await releaseMachine(q.params.machine); deleteMachine(q.params.machine); }));
  return r;
}
