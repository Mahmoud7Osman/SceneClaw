// Signed copies of the terms of a shared file ("Require a signed copy" in Details & terms, accept.sign).
//   the receiver  opens the .sceneclaw file, reads the terms, signs: signTerms() makes a PDF of what was accepted and remembers that THIS file was signed,
//                 so opening it again (with the password the sender gave after getting the PDF) does not ask again.
//                   <home>/.signatures/index.json  [{ id, sha256, terms, name, at, title, by, email, file, code, pdf }]   <home>/.signatures/<id>.pdf
//   the sender    every shared file that asks for a signature is noted (noteShared), so checkSigned() can tell which file and which terms a PDF belongs to.
//                   <home>/shared_files.json       [{ sha256, terms, code, file, size, kind, name, title, to, at, signed: [{ id, name, at, checkedAt }] }]
// The PDF carries a small record (JSON, in its document information) with the fingerprint (SHA-256) of the exact file and of its details.json, and of the
// PDF's own pages. That shows whether a PDF belongs to a file and whether it was changed by accident or by hand. It is NOT a certificate: nobody's identity
// is checked, and somebody who knows how can make such a record too. The windows and the PDF say so.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { config } from '../config.js';
import { readJson, writeJson, ensureDir } from './fsx.js';
import { openBrowser } from './webcontext/browser.js';
import { DEFAULT_STATEMENT } from './details.js';

const bad = (m, status = 400, code) => Object.assign(new Error(m), { status, code });
const dir = () => path.join(config.home, '.signatures'); // a dot folder: never a project
const indexFile = () => path.join(dir(), 'index.json');
const sharedFile = () => path.join(config.home, 'shared_files.json');
const list = (f) => { const l = readJson(f, []); return Array.isArray(l) ? l : []; };
const line = (v, max = 200) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]+/g, ' ').trim().slice(0, max) : '');
const HEX = /^[0-9a-f]{64}$/;
export const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
export async function hashFile(file) { const h = crypto.createHash('sha256'); for await (const c of fs.createReadStream(file, { highWaterMark: 1 << 20 })) h.update(c); return h.digest('hex'); }
// One short code for "this file with these terms", to compare by eye.
export const codeOf = (file, terms) => sha256(`${file}:${terms}`).slice(0, 16).toUpperCase().match(/.{4}/g).join('-');

// ---- the record inside the PDF ----------------------------------------------------------------------------------------------------------
// Added the way PDF programs save a change: the original bytes stay, a new version of the information object follows with its own xref section.
const KEY = '/SceneClawSignature';
const seal = ({ seal: _, ...r }) => ({ ...r, seal: sha256(JSON.stringify(r)) }); // a change of the record itself shows too
export function attachRecord(pdf, record) {
  const s = pdf.toString('latin1'); const t = /trailer\s*<<([\s\S]*?)>>\s*startxref\s*(\d+)\s*%%EOF\s*$/.exec(s.slice(-2048)); const ref = (k) => new RegExp(`/${k} (\\d+)`).exec(t?.[1] || '')?.[1];
  const info = ref('Info'); const root = ref('Root'); const size = ref('Size'); const at = info ? s.search(new RegExp(`(^|\\n)${info} 0 obj`)) : -1; if (!t || !root || !size || at < 0) throw new Error('This PDF cannot carry the signature record.');
  const obj = s.slice(at, s.indexOf('endobj', at)); const inner = obj.slice(obj.indexOf('<<') + 2, obj.lastIndexOf('>>'));
  const head = `\n${info} 0 obj\n<<${inner}\n${KEY} <${Buffer.from(JSON.stringify(record)).toString('hex')}>>>\nendobj\n`; const start = pdf.length + 1; const xref = pdf.length + head.length;
  return Buffer.concat([pdf, Buffer.from(`${head}xref\n${info} 1\n${String(start).padStart(10, '0')} 00000 n \ntrailer\n<</Size ${size}\n/Root ${root} 0 R\n/Info ${info} 0 R\n/Prev ${t[2]}>>\nstartxref\n${xref}\n%%EOF\n`, 'latin1')]);
}
function readRecord(pdf) {
  const s = pdf.toString('latin1'); const at = s.lastIndexOf(`${KEY} <`); if (at < 0) return null; const hex = /^[0-9a-f]+/.exec(s.slice(at + KEY.length + 2, at + 40000))?.[0]; let r;
  try { r = JSON.parse(Buffer.from(hex, 'hex').toString('utf8')); } catch { return null; }
  if (r?.format !== 'sceneclaw-signature' || !HEX.test(r.file?.sha256) || !HEX.test(r.terms) || !Number.isInteger(r.pages?.bytes) || r.pages.bytes < 1 || r.pages.bytes > pdf.length) return null;
  let intact = false; try { const own = pdf.subarray(0, r.pages.bytes); intact = sha256(own) === r.pages.sha256 && seal(r).seal === r.seal && attachRecord(own, r).equals(pdf); } catch { /* changed */ }
  return { intact, id: line(r.id, 40), name: line(r.name, 160), at: Number.isNaN(Date.parse(r.at)) ? '' : new Date(r.at).toISOString(), title: line(r.title, 160), by: line(r.by, 200), file: { name: line(r.file.name, 200), sha256: r.file.sha256 }, terms: r.terms, code: codeOf(r.file.sha256, r.terms) };
}

// ---- the PDF -----------------------------------------------------------------------------------------------------------------------------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const LEVEL = { public: 'Public', internal: 'Internal', confidential: 'Confidential', restricted: 'Restricted' };
const MAY = { // the same words as PERMS in frontend/src/lib/details.js
  share: { yes: 'You may pass it on', ask: 'Ask before passing it on', no: 'Do not pass it on' }, commercial: { yes: 'Commercial use allowed', ask: 'Ask before commercial use', no: 'No commercial use' }, modify: { yes: 'You may change it', ask: 'Ask before changing it', no: 'Do not change it' },
  publish: { yes: 'You may publish videos made with it', ask: 'Ask before publishing', no: 'Do not publish it' }, ai: { yes: 'AI training allowed', ask: 'Ask before AI training', no: 'No AI training' }, credit: { yes: 'Credit the author', no: 'No credit needed' } };
const join = (...l) => l.filter((x, i, a) => x && a.indexOf(x) === i).join(', ');
const bytes = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(2)} GB` : b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.ceil(b / 1e3)} kB`);
const date = (s) => new Date(`${s}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const zone = (tz) => { try { return new Intl.DateTimeFormat('en-GB', { timeZone: tz }).resolvedOptions().timeZone; } catch { return 'UTC'; } };
const moment = (at, tz) => `${new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: tz, timeZoneName: 'shortOffset' }).format(at)}`;
const rows = (l) => { const r = l.filter(([, v]) => v); return r.length ? `<table>${r.map(([k, v]) => `<tr><th dir="auto">${esc(k)}</th><td dir="auto">${esc(v)}</td></tr>`).join('')}</table>` : ''; };
function about(d) {
  const c = d.copyright; const who = c.holder || ((c.year || d.license.id === 'arr') && join(d.author.organization || d.author.name));
  const may = Object.entries(MAY).filter(([k]) => d.permissions[k]).map(([k, w]) => [d.permissions[k], w[d.permissions[k]], k]).filter(([, w]) => w);
  return `${d.summary ? `<p class="pre" dir="auto">${esc(d.summary)}</p>` : ''}
${rows([['From', join(d.author.name, d.author.organization)], ['Email', d.author.email], ['Website', d.author.website], ['For', join(d.recipient.name, d.recipient.organization)], ['Version', d.release], ['Copyright', c.notice || (who ? `© ${[c.year, who].filter(Boolean).join(' ')}` : '')], ['License', [d.license.name, d.license.url].filter(Boolean).join('\n')], ['Confidentiality', LEVEL[d.level]], ['Valid until', d.validUntil && date(d.validUntil)], ...d.fields.map((f) => [f.label || 'Note', f.value])])}
${may.length ? `<h2>Permissions</h2><ul class="may">${may.map(([v, w, k]) => `<li class="${k === 'credit' ? 'ask' : v}">${esc(w)}</li>`).join('')}</ul>` : ''}
${[...(d.license.text ? [{ title: d.license.name || 'License', body: d.license.text }] : []), ...d.terms].map((t) => `<h2 dir="auto">${esc(t.title || 'Terms')}</h2><div class="pre" dir="auto">${esc(t.body)}</div>`).join('')}`;
}
function page({ details, statements, file, terms, code, name, at, tz, png }) {
  const by = join(details.author.name, details.author.organization); const when = moment(at, tz);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><title>${esc(`Signed terms: ${details.title || file.name}`)}</title><style>
@page { size:A4; } * { box-sizing:border-box; } body { margin:0; color:#1d1b1a; font:10.5pt/1.55 "Inter","Noto Sans","Segoe UI","Helvetica Neue",Arial,"Liberation Sans",sans-serif; overflow-wrap:anywhere; }
header { padding-bottom:14pt; border-bottom:2pt solid #c8452c; } header p { margin:0; font-size:10pt; color:#6d6661; } h1 { margin:2pt 0 0; font-size:22pt; line-height:1.2; letter-spacing:-.02em; }
h2 { margin:20pt 0 5pt; font-size:12.5pt; line-height:1.3; break-after:avoid; } .part { margin-top:24pt; padding-top:14pt; border-top:.75pt solid #d8d2cd; } .part > h1 { font-size:16pt; } p { margin:10pt 0; } .pre { white-space:pre-wrap; orphans:3; widows:3; }
table { width:100%; margin:12pt 0 0; border-collapse:collapse; } th, td { padding:4.5pt 0; border-bottom:.5pt solid #e6e1dc; text-align:start; vertical-align:top; white-space:pre-wrap; } th { width:112pt; padding-inline-end:12pt; font-weight:500; color:#6d6661; }
.may { display:grid; grid-template-columns:1fr 1fr; gap:3pt 16pt; margin:4pt 0 0; padding:0; list-style:none; } .may li::before { content:''; display:inline-block; width:6pt; height:6pt; margin-inline-end:7pt; border-radius:50%; background:#b98a14; } .may .yes::before { background:#1f9d70; } .may .no::before { background:#c8452c; }
.sign { margin-top:26pt; padding:16pt 18pt; border:.75pt solid #cfc8c2; border-radius:8pt; break-inside:avoid; } .sign p { margin:0 0 6pt; font-weight:600; } .sign img { display:block; height:78pt; max-width:100%; margin:8pt 0 0; object-fit:contain; object-position:left bottom; } .sign div { display:grid; grid-template-columns:1fr 1fr; gap:18pt; padding-top:6pt; border-top:.75pt solid #1d1b1a; } .sign small { display:block; font-size:9pt; color:#6d6661; }
.proof { margin-top:18pt; break-inside:avoid; font-size:9.5pt; } .proof h2 { margin-top:0; } .proof td { font-family:ui-monospace,"Noto Sans Mono","Liberation Mono",monospace; font-size:8.5pt; } .proof p { color:#6d6661; }
</style></head><body>
<header><p>Signed terms for a shared SceneClaw file</p><h1 dir="auto">${esc(details.title || file.name)}</h1></header>
${rows([['Signed by', name], ['Signed on', when], ['File', `${file.name} (${bytes(file.size)})`]])}
${about(details)}
${details.parts.map((p) => `<section class="part"><header style="border:0;padding:0"><p>Project in this file, with details of its own</p><h1 dir="auto">${esc(p.name)}</h1></header>${about(p.details)}</section>`).join('')}
<section class="sign">${statements.map((s) => `<p dir="auto">${esc(s)}</p>`).join('')}<img src="data:image/png;base64,${png.toString('base64')}" alt="Signature"><div><span dir="auto">${esc(name)}<small>Name</small></span><span>${esc(when)}<small>Date and time</small></span></div></section>
<section class="proof"><h2>Which file this belongs to</h2>${rows([['Code', code], ['Fingerprint of the file (SHA-256)', file.sha256], ['Fingerprint of the terms (SHA-256)', terms]])}
<p>${by ? `<span dir="auto">${esc(by)}</span>` : 'The sender'} can check this PDF in SceneClaw with “Check a signed PDF”: it compares these fingerprints with the file that was shared. SceneClaw does not check who signed. The time comes from the computer of the person who signed.</p></section>
</body></html>`;
}
async function makePdf(x) {
  const b = await openBrowser({ width: 794, height: 1123 });
  try {
    await b.page.setContent(page(x), { waitUntil: 'load' });
    const foot = `<div style="width:100%;margin:0 18mm;display:flex;justify-content:space-between;font:7.5pt Arial,'Liberation Sans','Noto Sans',sans-serif;color:#6d6661"><span>${x.code}</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`;
    return Buffer.from(await b.page.pdf({ format: 'A4', printBackground: true, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: foot, margin: { top: '18mm', bottom: '20mm', left: '18mm', right: '18mm' } }));
  } finally { await b.close(); }
}

// ---- the receiver ------------------------------------------------------------------------------------------------------------------------
export const statementsOf = (d) => [...new Set([d, ...d.parts.map((p) => p.details)].filter((x) => x.accept.required).map((x) => x.accept.statement || DEFAULT_STATEMENT))];
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
function picture(v) { // the signature as the page drew it: a PNG, nothing else goes into the PDF
  const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(typeof v === 'string' && v.length < 1_400_000 ? v : ''); const b = m && Buffer.from(m[1], 'base64');
  if (!b || b.length < 60 || !b.subarray(0, 8).equals(PNG) || b.readUInt32BE(16) > 3000 || b.readUInt32BE(20) > 1500) throw bad('The signature could not be read. Sign again.', 400, 'SIGNATURE'); return b;
}
const told = (r) => r && { id: r.id, name: r.name, at: r.at, code: r.code, by: r.by, email: r.email, pdf: fs.existsSync(path.join(dir(), `${r.id}.pdf`)) };
export const signedFor = (sha) => (HEX.test(sha || '') ? told(list(indexFile()).find((r) => r.sha256 === sha)) || null : null);
export async function signTerms({ details, terms, file }, { name, image, tz, accepted } = {}) {
  if (accepted !== true) throw bad('Agree to the terms first.', 403, 'ACCEPT'); const who = line(name, 160); if (!who) throw bad('Write your full name.', 400, 'NAME'); const png = picture(image);
  const at = new Date(); const code = codeOf(file.sha256, terms); const statements = statementsOf(details); const by = details.author.organization || details.author.name || details.copyright.holder;
  const raw = await makePdf({ details, statements, file, terms, code, name: who, at, tz: zone(tz), png }); const id = crypto.randomBytes(8).toString('hex');
  const pdf = attachRecord(raw, seal({ format: 'sceneclaw-signature', version: 1, id, name: who, at: at.toISOString(), title: details.title, by, file, terms, pages: { bytes: raw.length, sha256: sha256(raw) } }));
  ensureDir(dir()); fs.writeFileSync(path.join(dir(), `${id}.pdf`), pdf);
  const rec = { id, sha256: file.sha256, terms, name: who, at: at.toISOString(), title: details.title, by, email: details.author.email, file: file.name, code, pdf: `Signed terms - ${details.title || file.name} - ${who}`.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 150) };
  writeJson(indexFile(), [rec, ...list(indexFile())]); return told(rec);
}
export function signedPdf(id) { const r = list(indexFile()).find((x) => x.id === id); const file = r && path.join(dir(), `${path.basename(r.id)}.pdf`); if (!file || !fs.existsSync(file)) throw bad('This signed PDF is not here any more.', 404); return { file, name: `${r.pdf}.pdf` }; }

// ---- the sender --------------------------------------------------------------------------------------------------------------------------
export function noteShared({ sha256: sha, terms, file, size, kind, name, details }) {
  const r = { sha256: sha, terms, code: codeOf(sha, terms), file, size, kind, name, title: details.title, to: join(details.recipient.name, details.recipient.organization), at: new Date().toISOString(), signed: [] };
  writeJson(sharedFile(), [r, ...list(sharedFile()).filter((x) => x.sha256 !== sha)].slice(0, 500)); return r;
}
const out = ({ sha256: _, terms: __, ...r }) => r;
export const listShared = () => list(sharedFile()).map(out);
// state: match | changed (the PDF is not as SceneClaw made it) | terms (another version of the terms) | other (no file shared from here) | none (no record in it)
export function checkSigned(pdf) {
  if (pdf.subarray(0, 1024).indexOf('%PDF-') < 0) throw bad('This is not a PDF file.', 400, 'NOT_PDF'); const r = readRecord(pdf); if (!r) return { state: 'none' };
  const all = list(sharedFile()); const s = all.find((x) => x.sha256 === r.file.sha256); const state = !r.intact ? 'changed' : !s ? 'other' : s.terms !== r.terms ? 'terms' : 'match';
  if (state === 'match' && !s.signed.some((x) => x.id === r.id)) { s.signed.push({ id: r.id, name: r.name, at: r.at, checkedAt: new Date().toISOString() }); writeJson(sharedFile(), all); }
  return { state, signed: { name: r.name, at: r.at, title: r.title, by: r.by, file: r.file.name, code: r.code }, shared: s ? out(s) : null };
}
