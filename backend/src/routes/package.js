import express from 'express';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { describe, buildExport, takeDownload, releaseDownload, importPackage, inspectPackage, newUploadTmp, keepUpload, getUpload, dropUpload } from '../lib/package.js';
import { readDetails, saveDetails, listTemplates, saveTemplate, deleteTemplate } from '../lib/details.js';
import { signTerms, signedFor, signedPdf, listShared, checkSigned } from '../lib/signature.js';
import { getProject } from '../lib/storage.js';
import { readGroups } from '../lib/groups.js';

export const mount = '/api';
// Share a project / group as a .sceneclaw file and import such a file: see lib/package.js; its details & terms: lib/details.js
export default function pkg() {
  const r = express.Router(); const j = express.json({ limit: '2mb' });
  // an error with a code (a wrong password, terms not accepted…) is an expected answer: the window reads it, it does not belong in the error log
  const w = (f) => (q, res, next) => { Promise.resolve().then(() => f(q, res)).then((v) => v !== undefined && res.json(v)).catch((e) => (e.code && e.status ? res.status(e.status).json({ error: e.message, code: e.code }) : next(e))); };
  const project = (q) => ({ project: getProject(q.params.id).id });
  const group = (q) => { const g = readGroups().groups.find((x) => x.id === q.params.gid); if (!g) throw Object.assign(new Error('Unknown group'), { status: 404 }); return { group: g.id }; };
  const info = (scope, d) => ({ v: 2, kind: d.kind, name: d.name, projects: d.projects.length, files: d.entries.length, bytes: d.bytes, fullBytes: d.fullBytes, globals: d.globals, clips: d.clips, cats: d.cats, options: d.opts,
    details: readDetails(scope), parts: scope.group ? d.projects.map((p) => ({ name: p.name, details: readDetails({ project: p.id }) })).filter((p) => p.details) : [] });
  r.get('/projects/:id/package', w((q) => { const s = { project: q.params.id }; return info(s, describe(s, q.query)); }));          // what would be in the file (size, files, details)
  r.get('/groups/:gid/package', w((q) => { const s = { group: q.params.gid }; return info(s, describe(s, q.query)); }));
  r.post('/projects/:id/package', j, w((q) => buildExport({ project: q.params.id }, q.body)));          // builds the file -> { token, filename, size }
  r.post('/groups/:gid/package', j, w((q) => buildExport({ group: q.params.gid }, q.body)));
  r.get('/package/download/:token', (q, res) => {
    const d = takeDownload(q.params.token); if (!d || !fs.existsSync(d.file)) return res.status(404).type('text').send('This download expired. Share again.');
    // not application/zip: some browsers would rename the file to .zip or unpack it
    res.set({ 'Content-Type': 'application/octet-stream', 'Content-Length': fs.statSync(d.file).size, 'Content-Disposition': `attachment; filename="${d.filename}"`, 'Cache-Control': 'no-store' });
    pipeline(fs.createReadStream(d.file), res).catch(() => {}).finally(() => releaseDownload(q.params.token));
  });

  // Import, step by step. The file arrives as the raw request body (it can be huge): streamed to disk, never buffered.
  //   POST /package/upload?name=            -> { token, locked, details, kind, name, projects, needsAccept, needsSign, signed (this file was signed here before) }
  //   POST /package/upload/:token/unlock    { password } -> the same, readable now (403 PASSWORD_WRONG)
  //   POST /package/upload/:token/sign      { name, image (PNG data URL), tz, accepted } -> { id, name, at, code, by, email }; the PDF: GET /signatures/:id/pdf
  //   POST /package/upload/:token/import    { password, accepted, acceptedBy, group } -> what was imported; the upload is gone afterwards
  //   DELETE /package/upload/:token         cancelled
  r.post('/package/upload', w(async (q) => {
    const tmp = newUploadTmp(); const h = crypto.createHash('sha256'); const read = new Transform({ transform(c, _, next) { h.update(c); next(null, c); } });
    try { await pipeline(q, read, fs.createWriteStream(tmp)); const i = await inspectPackage(tmp); const sha = h.digest('hex'); return { ...i, signed: signedFor(sha), token: keepUpload(tmp, String(q.query.name || '').slice(0, 200), sha) }; } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
  }));
  r.post('/package/upload/:token/unlock', j, w((q) => inspectPackage(getUpload(q.params.token).file, { password: String(q.body?.password || '') || undefined })));
  r.post('/package/upload/:token/sign', j, w(async (q) => {
    const u = getUpload(q.params.token); if (u.busy) throw Object.assign(new Error('One moment, this file is still in use.'), { status: 409, code: 'BUSY' }); u.busy = true;
    try { const b = q.body || {}; const i = await inspectPackage(u.file, { password: String(b.password || '') || undefined }); if (!i.needsSign) throw Object.assign(new Error('This file does not ask for a signature.'), { status: 400 });
      return await signTerms({ details: i.details, terms: i.terms, file: { name: u.name || 'file.sceneclaw', size: fs.statSync(u.file).size, sha256: u.sha256 } }, b); } finally { u.busy = false; }
  }));
  r.post('/package/upload/:token/import', j, w(async (q) => {
    const u = getUpload(q.params.token); const b = q.body || {}; if (u.busy) throw Object.assign(new Error('This file is being imported already.'), { status: 409, code: 'BUSY' }); u.busy = true;
    try { const out = await importPackage(u.file, { intoGroup: b.group ? String(b.group) : undefined, password: String(b.password || '') || undefined, accepted: b.accepted === true, acceptedBy: b.acceptedBy, filename: u.name, signature: signedFor(u.sha256) || undefined }); dropUpload(q.params.token); return out; } finally { u.busy = false; }
  }));
  r.delete('/package/upload/:token', w((q) => { dropUpload(q.params.token); return { ok: true }; }));
  // in one step, for a page from before the import window (a file without password and without terms to accept). ?group=<id> files a single project into that group.
  r.post('/package/import', w(async (q) => {
    const tmp = newUploadTmp();
    try { await pipeline(q, fs.createWriteStream(tmp)); return await importPackage(tmp, { intoGroup: q.query.group ? String(q.query.group) : undefined }); } finally { fs.rmSync(tmp, { force: true }); }
  }));

  // signed terms: the receiver's PDF, and the sender's side: the shared files that ask for a signature, and the check of a PDF (the raw body)
  r.get('/signatures/:id/pdf', (q, res, next) => { try { const p = signedPdf(q.params.id); res.set('Cache-Control', 'no-store'); res.download(p.file, p.name, { dotfiles: 'allow' }); } catch (e) { next(e); } });
  r.get('/signatures/shared', w(() => listShared()));
  r.post('/signatures/check', express.raw({ type: () => true, limit: '40mb' }), w((q) => { if (!Buffer.isBuffer(q.body) || !q.body.length) throw Object.assign(new Error('This is not a PDF file.'), { status: 400, code: 'NOT_PDF' }); return checkSigned(q.body); }));

  // details & terms: { sign: this backend knows signatures, details } (null: none yet); PUT { details, replace }
  r.get('/projects/:id/details', w((q) => ({ sign: true, details: readDetails(project(q)) }))); r.put('/projects/:id/details', j, w((q) => ({ details: saveDetails(project(q), q.body) })));
  r.get('/groups/:gid/details', w((q) => ({ sign: true, details: readDetails(group(q)) }))); r.put('/groups/:gid/details', j, w((q) => ({ details: saveDetails(group(q), q.body) })));
  r.get('/details-templates', w(() => listTemplates())); r.post('/details-templates', j, w((q) => saveTemplate(q.body))); r.delete('/details-templates/:id', w((q) => deleteTemplate(q.params.id)));
  return r;
}
