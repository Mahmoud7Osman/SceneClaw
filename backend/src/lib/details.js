// "Details & terms" of a project or a group: who made it, copyright, license, what the receiver may do, terms (NDA, compliance…) and whether they
// must be accepted. Edited in the Details window, written as details.json at the top of a shared .sceneclaw file, shown to whoever imports it.
//   <home>/<project>/details.json      a project's details
//   <home>/group_details.json          { "<group id>": details }
//   <home>/details_templates.json      [{ id, name, details }]  the user's own templates
// Details that came with an import carry `received` { at, file, by, accepted: { at, name, signature: id of the signed PDF } | null, original }. It never travels.
// Text may hold {fields} ({organization}, {recipient}, {year}…): the stored details keep them, the shared file gets the real values.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { config } from '../config.js';
import { readJson, writeJson } from './fsx.js';

export const DETAILS_FORMAT = 'sceneclaw-details';
export const DETAILS_FILE = 'details.json';
const bad = (m, status = 400) => Object.assign(new Error(m), { status });
const groupFile = () => path.join(config.home, 'group_details.json');
const templateFile = () => path.join(config.home, 'details_templates.json');
const projectFile = (id) => path.join(config.home, path.basename(id), DETAILS_FILE);

// ---- shape: only known fields, plain text, bounded sizes (a details.json may come from anybody) -------------------------------------------
const PERMS = ['share', 'commercial', 'modify', 'publish', 'ai', 'credit'];
const LEVELS = ['public', 'internal', 'confidential', 'restricted'];
const MAX = 512 * 1024; // of the whole file
const text = (v, max = 300) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u202a-\u202e\u2066-\u2069]/g, '').slice(0, max) : ''); // no control characters, no direction tricks
const line = (v, max) => text(v, max).replace(/\s*\n\s*/g, ' ').trim();
const link = (v) => { const u = line(v, 500); if (!u) return ''; const full = /^[a-z][a-z0-9+.-]*:/i.test(u) ? u : `https://${u}`; try { return ['http:', 'https:'].includes(new URL(full).protocol) ? full : ''; } catch { return ''; } };
const day = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
const list = (v, max, fn) => (Array.isArray(v) ? v : []).slice(0, max).map(fn).filter(Boolean);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

export function cleanDetails(raw) {
  const r = obj(raw); const a = obj(r.author); const c = obj(r.copyright); const l = obj(r.license); const p = obj(r.permissions); const ac = obj(r.accept); const to = obj(r.recipient);
  return {
    format: DETAILS_FORMAT, version: 1,
    title: line(r.title, 160), summary: text(r.summary, 2000).trim(), release: line(r.release, 60),
    author: { name: line(a.name, 160), organization: line(a.organization, 160), email: line(a.email, 200), website: link(a.website) },
    recipient: { name: line(to.name, 160), organization: line(to.organization, 160) },
    copyright: { holder: line(c.holder, 200), year: line(c.year, 20), notice: text(c.notice, 1000).trim() },
    license: { id: line(l.id, 40), name: line(l.name, 160), url: link(l.url), text: text(l.text, 60000).trim() },
    level: LEVELS.includes(r.level) ? r.level : '',
    permissions: Object.fromEntries(PERMS.map((k) => [k, ['yes', 'no', 'ask'].includes(p[k]) ? p[k] : ''])),
    terms: list(r.terms, 30, (t) => { const x = obj(t); const title = line(x.title, 160); const body = text(x.body, 60000).trim(); return title || body ? { id: line(x.id, 40) || crypto.randomBytes(4).toString('hex'), kind: line(x.kind, 30), title, body } : null; }),
    fields: list(r.fields, 40, (f) => { const x = obj(f); const label = line(x.label, 80); const value = text(x.value, 1000).trim(); return label || value ? { label, value } : null; }),
    accept: { required: !!ac.required, statement: text(ac.statement, 600).trim(), askName: !!ac.askName, sign: !!ac.required && !!ac.sign }, // sign: agreeing means signing, with a PDF for the sender (signature.js)
    validUntil: day(r.validUntil),
  };
}
// Is there anything to show?
export const isEmpty = (d) => { if (!d) return true; const { format, version, accept, received, updatedAt, ...rest } = d; const any = (v) => (typeof v === 'string' ? !!v : Array.isArray(v) ? v.length > 0 : v && typeof v === 'object' ? Object.values(v).some(any) : false); return !any(rest); };

// ---- {fields} ----------------------------------------------------------------------------------------------------------------------------
// The same rules as frontend/src/lib/details.js. A field without a value is shown as [label], so nobody signs a blank by accident.
const LABELS = { title: 'title', author: 'your name', organization: 'your organization', email: 'your email', website: 'your website', holder: 'copyright holder', recipient: 'recipient', 'recipient organization': 'recipient organization', year: 'year', date: 'date', 'valid until': 'end date' };
export const fieldValues = (d, name = '') => ({ title: d.title || name, author: d.author.name || d.author.organization, organization: d.author.organization || d.author.name, email: d.author.email, website: d.author.website, holder: d.copyright.holder || d.author.organization || d.author.name,
  recipient: d.recipient.name || d.recipient.organization, 'recipient organization': d.recipient.organization || d.recipient.name, year: d.copyright.year || String(new Date().getFullYear()), date: new Date().toISOString().slice(0, 10), 'valid until': d.validUntil });
export function fillDetails(details, name) {
  const vals = fieldValues(details, name); const fill = (s) => s.replace(/\{([a-z ]+)\}/g, (m, k) => (k in LABELS ? vals[k] || `[${LABELS[k]}]` : m));
  return { ...details, title: details.title || name || '', summary: fill(details.summary), copyright: { ...details.copyright, notice: fill(details.copyright.notice) }, license: { ...details.license, text: fill(details.license.text) },
    terms: details.terms.map((t) => ({ ...t, title: fill(t.title), body: fill(t.body) })), fields: details.fields.map((f) => ({ ...f, value: fill(f.value) })), accept: { ...details.accept, statement: fill(details.accept.statement) } };
}

// ---- storage -----------------------------------------------------------------------------------------------------------------------------
const withReceived = (raw) => { if (!raw) return null; const d = cleanDetails(raw); const r = raw.received; if (r && typeof r === 'object') d.received = { at: line(r.at, 40), file: line(r.file, 200), by: line(r.by, 200), accepted: r.accepted ? { at: line(r.accepted.at, 40), name: line(r.accepted.name, 160), ...(r.accepted.signature ? { signature: line(r.accepted.signature, 40) } : {}) } : null, original: cleanDetails(r.original) }; if (raw.updatedAt) d.updatedAt = line(raw.updatedAt, 40); return d; };
export function readDetails(scope) {
  const raw = scope.group ? obj(readJson(groupFile(), {}))[scope.group] : readJson(projectFile(scope.project));
  const d = withReceived(raw); return d && (d.received || !isEmpty(d)) ? d : null;
}
function store(scope, d) {
  if (scope.group) { const all = obj(readJson(groupFile(), {})); if (d) all[scope.group] = d; else delete all[scope.group]; writeJson(groupFile(), all); }
  else if (d) writeJson(projectFile(scope.project), d); else fs.rmSync(projectFile(scope.project), { force: true });
}
// The editor's save. Received terms stay as they came: changing them needs `replace` (the window asks), and the original is kept with them.
export function saveDetails(scope, body) {
  const now = readDetails(scope); const d = cleanDetails(body?.details);
  const as = (x) => JSON.stringify(cleanDetails(x)); const untouched = now?.received && as(now) === as(now.received.original);
  if (untouched && body?.replace !== true && as(d) !== as(now)) throw bad('These terms came with an import. Choose “Write my own” to replace them.', 409);
  if (JSON.stringify(d).length > MAX) throw bad('These details are too long (more than 512 kB of text).');
  if (now?.received) d.received = now.received;
  store(scope, isEmpty(d) && !d.received ? null : { ...d, updatedAt: new Date().toISOString() });
  return readDetails(scope);
}
export function storeReceived(scope, details, { file, accepted, name, signature } = {}) {
  const original = cleanDetails(details); if (isEmpty(original)) return;
  store(scope, { ...original, received: { at: new Date().toISOString(), file: line(file, 200), by: original.author.organization || original.author.name || original.copyright.holder, accepted: accepted ? { at: signature?.at || new Date().toISOString(), name: line(name, 160), ...(signature ? { signature: signature.id } : {}) } : null, original }, updatedAt: new Date().toISOString() });
}
// Called with the groups that exist: a deleted group's details go with it (a new group with the same name must not inherit them).
export function pruneGroupDetails(ids) { const all = obj(readJson(groupFile(), {})); const gone = Object.keys(all).filter((k) => !ids.includes(k)); if (gone.length) { for (const k of gone) delete all[k]; writeJson(groupFile(), all); } }

// ---- the details.json of a shared file ---------------------------------------------------------------------------------------------------
// parts: a group's file also carries the details of each of its projects, so the receiver sees them all before importing.
const outgoing = (d, name) => { const { received, updatedAt, ...own } = d; return cleanDetails(fillDetails(own, name)); };
export function packageDetails(scope, name, projects) {
  const own = readDetails(scope); const top = own && !isEmpty(own) ? outgoing(own, name) : null;
  const parts = scope.group ? projects.map((p) => { const d = readDetails({ project: p.id }); return d && !isEmpty(d) ? { project: p.id, name: p.name, details: outgoing(d, p.name) } : null; }).filter(Boolean) : [];
  if (!top && !parts.length) return null;
  return { ...(top || cleanDetails({ title: name })), parts, createdAt: new Date().toISOString() };
}
export function parsePackageDetails(buf) {
  if (!buf) return null; let raw; try { raw = JSON.parse(buf.toString('utf8')); } catch { throw bad('The details.json in this file is damaged.'); }
  if (raw?.format !== DETAILS_FORMAT) return null; if (raw.version > 1) throw bad('This file was made by a newer SceneClaw. Update SceneClaw to import it.');
  const d = cleanDetails(raw); d.createdAt = line(raw.createdAt, 40);
  d.parts = list(raw.parts, 200, (p) => { const x = obj(p); const k = cleanDetails(x.details); return isEmpty(k) ? null : { project: line(x.project, 200), name: line(x.name, 200), details: k }; });
  return isEmpty(d) ? null : d;
}
export const DEFAULT_STATEMENT = 'I have read these terms and I agree to them.'; // as in frontend/src/lib/details.js
export const needsSign = (d) => !!d && (d.accept.sign || (d.parts || []).some((p) => p.details.accept.sign));
export const needsAccept = (d) => !!d && (d.accept.required || d.parts.some((p) => p.details.accept.required));

// ---- the user's own templates ------------------------------------------------------------------------------------------------------------
export const listTemplates = () => list(readJson(templateFile(), []), 100, (t) => (t?.id && t?.name ? { id: line(t.id, 40), name: line(t.name, 80), details: cleanDetails(t.details) } : null));
export function saveTemplate({ name, details } = {}) {
  const n = line(name, 80); if (!n) throw bad('Give the template a name.'); const d = cleanDetails(details); d.title = ''; d.recipient = { name: '', organization: '' }; d.validUntil = ''; // what belongs to one share only
  if (JSON.stringify(d).length > MAX) throw bad('These details are too long (more than 512 kB of text).');
  const all = listTemplates(); const same = all.find((t) => t.name.toLowerCase() === n.toLowerCase()); const t = { id: same?.id || crypto.randomBytes(5).toString('hex'), name: n, details: d };
  writeJson(templateFile(), [t, ...all.filter((x) => x.id !== t.id)]); return listTemplates();
}
export function deleteTemplate(id) { writeJson(templateFile(), listTemplates().filter((t) => t.id !== id)); return listTemplates(); }
