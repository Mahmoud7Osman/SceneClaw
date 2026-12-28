import React, { useEffect, useMemo, useState } from 'react';
import Icon from '../Icon.jsx';
import { api } from '../../lib/api.js';
import './dock-apps.css';

// The apps a machine's dock has besides the usual ones (backend vdesktop/apps.js): picked from the programs installed on the backend's computer.
const MAX = 8; // the backend's limit
function AppIcon({ app }) {
  const [none, setNone] = useState(false);
  return none ? <span className="dock-app-ic none"><Icon name="box" /></span> : <img className="dock-app-ic" src={api.machineAppIcon(app)} alt="" loading="lazy" onError={() => setNone(true)} />;
}
export default function DockApps({ machine, reload, locked, open }) {
  const [apps, setApps] = useState(null); const [find, setFind] = useState(null); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { api.machineApps().then((r) => setApps(r.apps)).catch(() => setApps(null)); }, [machine.id]);
  const chosen = machine.apps || [];
  const shown = useMemo(() => {
    const q = String(find || '').trim().toLowerCase(); const rest = (apps || []).filter((a) => !chosen.includes(a.id));
    return q ? rest.filter((a) => `${a.name} ${a.about} ${a.id}`.toLowerCase().includes(q)).sort((a, b) => b.name.toLowerCase().startsWith(q) - a.name.toLowerCase().startsWith(q)) : rest;
  }, [apps, find, machine.apps]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!apps || !machine.apps) return null; // a backend that does not have this yet (not restarted since)
  const save = async (list) => { setErr(''); setBusy(true); try { await api.machineSetApps(machine.id, list); await reload(); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  const off = locked || busy; const full = chosen.length >= MAX;
  return (<>
    <div className="field"><label><span>Dock apps</span></label>
      <div className="dock-apps">
        {chosen.map((id) => { const a = apps.find((x) => x.id === id); return (
          <span key={id} className={`dock-app${a ? '' : ' gone'}`} title={a ? a.about || a.name : 'Not installed on this computer any more'}>
            <AppIcon app={id} /><span className="dock-app-n">{a?.name || id}</span>
            <button className="dock-app-x" disabled={off} aria-label={`Take ${a?.name || id} off the dock`} onClick={() => save(chosen.filter((x) => x !== id))}><Icon name="x" /></button>
          </span>); })}
        <button className="mini" disabled={off || (full && find == null)} title={full ? `The dock has room for ${MAX} added apps` : 'Pick a program installed on this computer'} onClick={() => setFind(find == null ? '' : null)}><Icon name={find == null ? 'plus' : 'x'} /> {find == null ? 'Add app' : 'Done'}</button>
      </div></div>
    {find != null && <div className="dock-find">
      <input autoFocus value={find} placeholder="Search the installed apps" onChange={(e) => setFind(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setFind(null); if (e.key === 'Enter' && shown[0] && !off && !full) { save([...chosen, shown[0].id]); setFind(''); } }} />
      <div className="dock-list">
        {shown.map((a) => <button key={a.id} disabled={off || full} title={a.about} onClick={() => save([...chosen, a.id])}><AppIcon app={a.id} /><span className="dock-app-n">{a.name}</span></button>)}
        {!shown.length && <span className="fhelp">No installed app matches.</span>}
      </div></div>}
    <span className="fhelp">{full ? `The dock is full (${MAX} added apps).` : <>Next to the browser and the usual apps, on this machine’s desktop and in its recordings.{open ? ' Your open desktop shows a change at once.' : ''} Open a new app there once first, to get past its welcome window.</>}</span>
    {err && <div className="err">{err}</div>}
  </>);
}
