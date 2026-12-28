import React from 'react';
import Icon from './Icon.jsx';
import { LEVELS, PERMS, LICENSES, BLANK, byline, copyrightLine, niceDate } from '../lib/details.js';

// The details of a shared file the way its receiver reads them: in the import window, and live beside the form while they are written.
// d: details with their {fields} filled in; marks: point out what is still blank.
const Txt = ({ s, marks }) => { if (!marks) return s; const out = []; let at = 0; for (const m of s.matchAll(BLANK)) { out.push(s.slice(at, m.index), <mark key={m.index}>{m[0].slice(1, -1)}</mark>); at = m.index + m[0].length; } return <>{out}{s.slice(at)}</>; };
const Text = ({ title, body, marks, open }) => <details className="dv-text" open={open}><summary><Icon name="transcript" size={15} /><b><Txt s={title || 'Untitled'} marks={marks} /></b><Icon name="chevron" size={13} className="dv-chev" /></summary><div className="dv-body"><Txt s={body || ''} marks={marks} /></div></details>;

export default function DetailsView({ d, marks = false, open = false }) {
  const level = LEVELS.find((l) => l.id === d.level); const lic = LICENSES.find((l) => l.id === d.license.id); const perms = PERMS.filter((p) => d.permissions[p.id]); const by = byline(d); const copy = copyrightLine(d);
  const to = [d.recipient.name, d.recipient.organization].filter(Boolean).join(', '); const licName = d.license.name || lic?.name || lic?.short;
  const rows = [to && ['For', to], d.release && ['Version', d.release], d.validUntil && ['Valid until', niceDate(d.validUntil)], ...d.fields.map((f) => [f.label, f.value])].filter(Boolean);
  return (<div className="dv">
    <header>
      {level && <span className={`dv-level ${level.id}`} title={level.hint}><Icon name={level.icon} size={13} />{level.label}</span>}
      <h3>{d.title || 'Untitled'}</h3>
      {(by || d.author.email || d.author.website) && <p className="dv-by">{by && <span>By {by}</span>}{d.author.email && <a href={`mailto:${d.author.email}`}>{d.author.email}</a>}{d.author.website && <a href={d.author.website} target="_blank" rel="noopener noreferrer nofollow">{d.author.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}</a>}</p>}
    </header>
    {d.summary && <p className="dv-sum"><Txt s={d.summary} marks={marks} /></p>}
    {perms.length > 0 && <ul className="dv-perms">{perms.map((p) => { const v = d.permissions[p.id]; return <li key={p.id} className={p.id === 'credit' ? 'ask' : v}><i><Icon name={p.id === 'credit' ? 'pen' : { yes: 'check', no: 'x', ask: 'message' }[v]} size={13} /></i>{p.says[v]}</li>; })}</ul>}
    {(licName || copy) && <div className="dv-lic">{licName && <div><b>{licName}</b>{d.license.url && <a href={d.license.url} target="_blank" rel="noopener noreferrer nofollow">Read the license</a>}</div>}{copy && <span><Txt s={copy} marks={marks} /></span>}</div>}
    {rows.length > 0 && <dl className="dv-rows">{rows.map(([k, v], i) => <div key={i}><dt>{k}</dt><dd><Txt s={v} marks={marks} /></dd></div>)}</dl>}
    {(d.license.text || d.terms.length > 0) && <div className="dv-texts">{d.license.text && <Text title={licName || 'License'} body={d.license.text} marks={marks} open={open} />}{d.terms.map((t) => <Text key={t.id} title={t.title} body={t.body} marks={marks} open={open} />)}</div>}
  </div>);
}
