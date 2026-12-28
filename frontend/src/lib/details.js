// "Details & terms" of a shared project or group (backend lib/details.js keeps, fills and checks them; this is what the windows need).
export const EMPTY = { title: '', summary: '', release: '', author: { name: '', organization: '', email: '', website: '' }, recipient: { name: '', organization: '' }, copyright: { holder: '', year: '', notice: '' },
  license: { id: '', name: '', url: '', text: '' }, level: '', permissions: { share: '', commercial: '', modify: '', publish: '', ai: '', credit: '' }, terms: [], fields: [], accept: { required: false, statement: '', askName: false, sign: false }, validUntil: '' };
const KEYS = Object.keys(EMPTY);
// whatever the server sent (or a template holds) as a complete, editable copy
export const full = (d) => { const o = structuredClone(EMPTY); for (const k of KEYS) if (d?.[k] !== undefined) o[k] = Array.isArray(EMPTY[k]) || typeof EMPTY[k] !== 'object' ? structuredClone(d[k]) : { ...o[k], ...d[k] }; return o; };
const any = (v) => (typeof v === 'string' ? !!v : Array.isArray(v) ? v.some(any) : v && typeof v === 'object' ? Object.values(v).some(any) : false);
export const isEmpty = (d) => { if (!d) return true; const { accept, received, updatedAt, parts, createdAt, format, version, ...rest } = d; return !any(rest); };

export const LEVELS = [
  { id: 'public', label: 'Public', icon: 'globe', hint: 'Anybody may see it.' },
  { id: 'internal', label: 'Internal', icon: 'folder', hint: 'Only inside one organization or team.' },
  { id: 'confidential', label: 'Confidential', icon: 'lock', hint: 'Only the people it was sent to.' },
  { id: 'restricted', label: 'Restricted', icon: 'alert', hint: 'Only named people, for one purpose.' },
];
// label: what the sender edits, says: what the receiver reads
export const PERMS = [
  { id: 'share', icon: 'upload', label: 'Pass it on to others', says: { yes: 'You may pass it on', ask: 'Ask before passing it on', no: 'Do not pass it on' } },
  { id: 'commercial', icon: 'chart', label: 'Use it commercially', says: { yes: 'Commercial use allowed', ask: 'Ask before commercial use', no: 'No commercial use' } },
  { id: 'modify', icon: 'edit', label: 'Change it', says: { yes: 'You may change it', ask: 'Ask before changing it', no: 'Do not change it' } },
  { id: 'publish', icon: 'film', label: 'Publish videos made with it', says: { yes: 'You may publish videos made with it', ask: 'Ask before publishing', no: 'Do not publish it' } },
  { id: 'ai', icon: 'bot', label: 'Train AI models on it', says: { yes: 'AI training allowed', ask: 'Ask before AI training', no: 'No AI training' } },
  { id: 'credit', icon: 'pen', label: 'Credit the author', says: { yes: 'Credit the author', no: 'No credit needed' }, words: { yes: 'Required', no: 'Not needed' } },
];
export const WORDS = { yes: 'Allowed', ask: 'Ask first', no: 'Not allowed' };
// allows: what the license itself says, copied into the permissions when it is picked (and compared with them later)
const cc = (id, name, short, hint, allows) => ({ id, name: `Creative Commons ${name} 4.0`, short, hint, url: `https://creativecommons.org/licenses/${id.slice(3, -4)}/4.0/`, allows });
export const LICENSES = [
  { id: 'arr', name: 'All rights reserved', short: 'All rights reserved', hint: 'Nothing is allowed unless you say so', url: '', allows: { share: 'no', commercial: 'no', modify: 'ask', publish: 'ask' } },
  cc('cc-by-4.0', 'Attribution', 'CC BY 4.0', 'Free to use, with credit', { share: 'yes', commercial: 'yes', modify: 'yes', publish: 'yes', credit: 'yes' }),
  cc('cc-by-sa-4.0', 'Attribution-ShareAlike', 'CC BY-SA 4.0', 'Credit, and share changes the same way', { share: 'yes', commercial: 'yes', modify: 'yes', publish: 'yes', credit: 'yes' }),
  cc('cc-by-nc-4.0', 'Attribution-NonCommercial', 'CC BY-NC 4.0', 'Credit, and not for money', { share: 'yes', commercial: 'no', modify: 'yes', publish: 'yes', credit: 'yes' }),
  cc('cc-by-nc-nd-4.0', 'Attribution-NonCommercial-NoDerivatives', 'CC BY-NC-ND 4.0', 'Pass on unchanged, with credit', { share: 'yes', commercial: 'no', modify: 'no', credit: 'yes' }), // private changes are fine, sharing them is not
  { id: 'cc0-1.0', name: 'Creative Commons Zero 1.0 (public domain)', short: 'CC0 1.0', hint: 'You give up your rights to it', url: 'https://creativecommons.org/publicdomain/zero/1.0/', allows: { share: 'yes', commercial: 'yes', modify: 'yes', publish: 'yes', credit: 'no' } },
  { id: 'mit', name: 'MIT License', short: 'MIT', hint: 'For code: free to use, keep the notice', url: 'https://opensource.org/license/mit', allows: { share: 'yes', commercial: 'yes', modify: 'yes', publish: 'yes' } },
  { id: 'custom', name: '', short: 'My own license', hint: 'Write the name and the text yourself', url: '', allows: {} },
];
export const pickLicense = (d, id) => { if (d.license.id === id) return { ...d, license: { ...EMPTY.license } }; const l = LICENSES.find((x) => x.id === id); return { ...d, license: { id, name: l.name, url: l.url, text: id === 'custom' ? d.license.text : '' }, permissions: { ...d.permissions, ...l.allows } }; };

// ---- {fields}: the same rules as fillDetails in backend/src/lib/details.js ----
export const FIELD_LABELS = { title: 'title', author: 'your name', organization: 'your organization', email: 'your email', website: 'your website', holder: 'copyright holder', recipient: 'recipient', 'recipient organization': 'recipient organization', year: 'year', date: 'date', 'valid until': 'end date' };
const values = (d, name) => ({ title: d.title || name, author: d.author.name || d.author.organization, organization: d.author.organization || d.author.name, email: d.author.email, website: d.author.website, holder: d.copyright.holder || d.author.organization || d.author.name,
  recipient: d.recipient.name || d.recipient.organization, 'recipient organization': d.recipient.organization || d.recipient.name, year: d.copyright.year || String(new Date().getFullYear()), date: new Date().toISOString().slice(0, 10), 'valid until': d.validUntil });
export function fill(d, name = '') {
  const v = values(d, name); const f = (s) => s.replace(/\{([a-z ]+)\}/g, (m, k) => (k in FIELD_LABELS ? v[k] || `[${FIELD_LABELS[k]}]` : m));
  return { ...d, title: d.title || name, summary: f(d.summary), copyright: { ...d.copyright, notice: f(d.copyright.notice) }, license: { ...d.license, text: f(d.license.text) }, terms: d.terms.map((t) => ({ ...t, title: f(t.title), body: f(t.body) })), fields: d.fields.map((x) => ({ ...x, value: f(x.value) })), accept: { ...d.accept, statement: f(d.accept.statement) } };
}
export const BLANK = /\[[^\]\n[]{2,70}\]/g;
// what the texts still ask for: [{ key, label }]
export function blanks(d, name = '') { const v = values(d, name); const txt = [d.summary, d.copyright.notice, d.license.text, d.accept.statement, ...d.terms.flatMap((t) => [t.title, t.body]), ...d.fields.map((f) => f.value)].join('\n'); return [...[...new Set([...txt.matchAll(/\{([a-z ]+)\}/g)].map((m) => m[1]))].filter((k) => k in FIELD_LABELS && !v[k]).map((k) => ({ key: k, label: FIELD_LABELS[k] })),
  ...[...new Set(txt.match(BLANK) || [])].map((m) => ({ key: '', label: m.slice(1, -1).split(':')[0] }))]; } // [number]: a gap in a template's text, to be typed over
// things that contradict each other, in plain words
export function clashes(d) {
  const out = []; const l = LICENSES.find((x) => x.id === d.license.id);
  for (const p of PERMS) { const says = l?.allows?.[p.id]; const set = d.permissions[p.id]; if (l && l.id !== 'arr' && says && set && says !== set) out.push(`${l.short} says “${p.says[says]}”, your permissions say “${p.says[set]}”.`); }
  if (['confidential', 'restricted'].includes(d.level) && d.permissions.share === 'yes') out.push('It is marked confidential, but passing it on is allowed.');
  if (d.level && d.level !== 'public' && l && /^(cc|mit)/.test(l.id)) out.push(`${l.short} is a license for things anybody may have. It does not fit “${LEVELS.find((x) => x.id === d.level).label}”.`);
  if (d.validUntil && d.validUntil < new Date().toISOString().slice(0, 10)) out.push('The end date is in the past.');
  return out;
}
export const copyrightLine = (d) => { const who = d.copyright.holder || ((d.copyright.year || d.license.id === 'arr') && (d.author.organization || d.author.name)); return d.copyright.notice || (who ? `© ${[d.copyright.year, who].filter(Boolean).join(' ')}` : ''); };
export const byline = (d) => [d.author.name, d.author.organization].filter((x, i, a) => x && a.indexOf(x) === i).join(', ');
export const needsAccept = (d) => !!d && (d.accept.required || (d.parts || []).some((p) => p.details.accept.required));
export const needsSign = (d) => !!d && (d.accept.sign || (d.parts || []).some((p) => p.details.accept.sign));
export const DEFAULT_STATEMENT = 'I have read these terms and I agree to them.';
export const niceDate = (s) => { const d = new Date(/^\d{4}-\d\d-\d\d$/.test(s) ? `${s}T12:00:00` : s); return Number.isNaN(+d) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }); };
// short facts for the Share window
export const facts = (d) => { const l = LICENSES.find((x) => x.id === d.license.id); return [d.level && { icon: LEVELS.find((x) => x.id === d.level).icon, text: LEVELS.find((x) => x.id === d.level).label, tone: d.level }, d.license.id && { icon: 'file', text: d.license.id === 'custom' ? d.license.name || l.short : l.short }, d.permissions.share === 'no' && { icon: 'alert', text: 'Do not pass on' },
  d.terms.length > 0 && { icon: 'transcript', text: d.terms.length === 1 ? d.terms[0].title || '1 text' : `${d.terms.length} texts` }, d.accept.required && (d.accept.sign ? { icon: 'pen', text: 'Must be signed' } : { icon: 'check', text: 'Must be accepted' }), d.validUntil && { icon: 'clock', text: `Until ${niceDate(d.validUntil)}` }].filter(Boolean); };

// A password that is easy to read out and type: 4 groups without look-alikes (about 78 bits).
export function makePassword() { const abc = 'abcdefghjkmnpqrstuvwxyz23456789'; const out = []; while (out.length < 16) for (const b of crypto.getRandomValues(new Uint8Array(32))) if (b < 248 && out.length < 16) out.push(abc[b % 31]); return out.join('').replace(/(.{4})(?=.)/g, '$1-'); }
// 0 none … 4 strong. Length counts most: the ZIP format lets somebody who has the file try passwords quickly.
export function strength(p) { if (!p) return 0; const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^a-zA-Z\d]/].filter((r) => r.test(p)).length; const plain = /^(.)\1*$|^(0?1234\d*|password\d*|qwerty\w*|sceneclaw\d*)$/i.test(p); if (plain || p.length < 8) return 1; const n = p.length + (kinds - 1) * 2; return n >= 18 ? 4 : n >= 13 ? 3 : 2; }
