import React, { useCallback, useContext, useEffect, useState } from 'react';
import Icon from './Icon.jsx';
import { Handle, Position, useUpdateNodeInternals } from '@xyflow/react';
import { api } from '../lib/api.js';
import { toast } from '../lib/notify.jsx';
import { PreviewCtx } from '../lib/previewCtx.js';
import { webIO } from '../lib/graph.js';

// The page's address, on the node itself. It opens on the address this editor is used at (localhost), which passes /webapp on. The token in the link can be
// renewed in the panel, so the link is asked for again when the pointer comes near; it is never written out here.
function OpenPage({ id, data, on }) {
  const { projectId } = useContext(PreviewCtx); const [href, setHref] = useState('');
  const load = useCallback(async () => {
    const r = await api.webappDoc(projectId, id, { nodes: [{ id, type: 'webapp', data: { enabled: data.enabled } }] }); if (!r?.doc?.url) throw new Error(r?.error || 'The server gave no link for this web interface.'); // the node goes along: it may not be saved yet
    const u = new URL(r.doc.url); const link = `${window.location.origin.replace('//127.0.0.1', '//localhost')}${u.pathname}${u.search}`; setHref(link); return link;
  }, [projectId, id, data.enabled]);
  useEffect(() => { if (projectId) load().catch(() => {}); }, [projectId, load]);
  const click = (e) => { e.stopPropagation(); if (href) return; e.preventDefault(); const tab = window.open('about:blank', '_blank'); load().then((l) => { if (tab) { tab.opener = null; tab.location.replace(l); } }).catch((x) => { tab?.close(); toast('Could not open the web interface', x.message, 'error'); }); };
  return (<a className={`wa-open nodrag nopan ${on ? '' : 'off'}`} href={href || '#'} target="_blank" rel="noopener noreferrer" title={on ? 'Open the web interface in a new tab' : 'This web interface is switched off: turn on “Serve this web interface” in its panel'}
    onPointerEnter={() => load().catch(() => {})} onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} onClick={click}>
    <code>{`${window.location.host.replace(/^127\.0\.0\.1/, 'localhost')}/webapp/…`}</code><b><Icon name="link" size={12} /> Open</b></a>);
}

// Web Interface: one row per I/O, with a port on both sides. RIGHT (what the page sends into the workflow): wired to a trigger it is a button, wired to a field it
// fills it is a field. LEFT: what the page shows, in the same card. A side without a wire does not exist on the page.
export default function WebAppNode({ id, data, selected }) {
  const io = webIO(data).inputs; const upd = useUpdateNodeInternals(); const on = data.enabled !== false;
  useEffect(() => { upd(id); }, [id, io.map((i) => i.id).join(',')]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className={`node video-node tool-node wh-node webapp-node ${selected ? 'sel' : ''}`}>
      <div className="node-top"><span className="node-kind"><Icon name="globe" /> MCP / HTTP</span><span className={`mcp-live ${on ? 'on' : ''}`}><i />{on ? 'serving' : 'off'}</span></div>
      <div className="node-title">{data.title === 'Web Application' ? 'Web Interface' : (data.title || 'Web Interface')}</div>
      <OpenPage id={id} data={data} on={on} />
      {!io.length && <div className="node-time">add I/Os in the side panel</div>}
      {io.length > 0 && <div className="whn-ports">
        {io.map((i) => { const sends = data._ptype?.[i.id]; const shows = data._otype?.[i.id]; const name = i.name || 'no name yet'; return (
          <div className="whn-row io" key={i.id} title={`${name}\n${[sends && (sends === 'button' ? 'a button' : `a field (${sends})`), shows && `shows ${shows}`].filter(Boolean).join(' · ') || 'not wired yet: not on the page'}${i.description ? `\n${i.description}` : ''}`}>
            <Handle type="target" position={Position.Left} id={`show:${i.id}`} className={`port-handle in ${shows ? '' : 'idle'}`} style={{ top: '50%', left: -19 }}
              title={`“${name}” shows (optional): wire a Variable (its value port), a Prompt / Context / Transcript / Media / Assets / Examples / Skill / Background Track node (its give port), a Preview Screen (to web page) or a Virtual Desktop Agent (live preview) to it. The page shows what it holds.`} />
            <span className="whn-name">{name}</span>
            <span className="whn-path">{shows && <span>{shows}</span>}{shows && sends && <i>·</i>}{sends && <span className={sends === 'button' ? 'btn' : ''}>{sends}</span>}{!shows && !sends && 'not wired'}</span>
            <Handle type="source" position={Position.Right} id={`out:${i.id}`} className={`port-handle ${sends === 'button' ? 'trig-rcv' : 'out'} ${sends ? '' : 'idle'}`} style={{ top: '50%', right: -19 }}
              title={`“${name}” sends (optional): wire it to a trigger (Start → Preview / Bulk Preview / Render, a tool's Trigger) to make a BUTTON on the page, or to a Prompt / Context input, a tool option or a Media / Assets input to make a FIELD.`} />
          </div>); })}
      </div>}
    </div>
  );
}
