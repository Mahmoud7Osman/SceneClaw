// The login: one password, no user name. A sign-in lasts 7 days: a JWT (HS256) in an HttpOnly cookie, which the browser sends by itself with every
// request, picture, video and WebSocket. Checked in two places: index.js (the editor's API, media and live screens) and webhookin.js (the Web Interface pages).
// <home>/auth.json (readable by its owner only) keeps the salted scrypt hash of the password and a random key. SCENECLAW_PASSWORD, when set, IS the password.
//   No password set       : no login, as before. Fine while only this computer can reach the editor.
//   SCENECLAW_ALLOW_ALL_ORIGINS=1 : the editor is open to the network, so a password is required: without one nothing is let in, and the first
//                           one can only be set in the terminal (./start.sh password), never by whoever opens the page first.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import express from 'express';
import { config } from '../config.js';
import { logEvent } from './log.js';

const scrypt = promisify(crypto.scrypt);
export const DAYS = 7; export const MIN_LENGTH = 8; const MAX_LENGTH = 1024;
export const NETWORK = /^(1|true|yes|on)$/i.test(String(process.env.SCENECLAW_ALLOW_ALL_ORIGINS || ''));
const FROM_ENV = String(process.env.SCENECLAW_PASSWORD || ''); delete process.env.SCENECLAW_PASSWORD; // not for the agents and terminals this process starts
const FILE = () => path.join(config.home, 'auth.json');
// Cookies ignore the port, so two installs on one computer need two names
const COOKIE = `sceneclaw_${crypto.createHash('sha256').update(path.resolve(config.home)).digest('hex').slice(0, 10)}`;
const fail = (status, message, extra) => Object.assign(new Error(message), { status, extra });

// ---- the file. Read again when it changes, so the terminal command works on a running app. A file that is there but cannot be read must never
// mean "no password": it counts as a password nobody knows, until the terminal command sets a new one.
let cache = { stamp: null, data: null };
function stored() {
  let st; try { st = fs.statSync(FILE()); } catch (e) { if (e.code === 'ENOENT') return {}; return { broken: true }; }
  const stamp = `${st.mtimeMs}:${st.size}:${st.ino}`;
  if (cache.stamp !== stamp) { let data; try { data = JSON.parse(fs.readFileSync(FILE(), 'utf8')); if (!data || typeof data !== 'object') data = { broken: true }; } catch { data = { broken: true }; } cache = { stamp, data }; }
  return cache.data;
}
function store(data) {
  const tmp = `${FILE()}.${process.pid}.tmp`; fs.mkdirSync(config.home, { recursive: true });
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 }); fs.renameSync(tmp, FILE()); cache = { stamp: null, data: null };
}
const newKey = () => crypto.randomBytes(32).toString('hex');
export const passwordOn = () => { if (FROM_ENV) return true; const s = stored(); return !!(s.hash || s.broken); };
export const passwordMissing = () => NETWORK && !passwordOn();
export const fromEnv = () => !!FROM_ENV;

// ---- the token. Signed with a key that depends on the password: a new password, or a new key ("sign out other devices"), ends every older sign-in.
function signingKey() {
  let s = stored(); if (s.broken) { if (!FROM_ENV) return null; s = {}; }
  if (!s.key) { if (!FROM_ENV) return null; store({ ...s, key: newKey() }); s = stored(); }
  return crypto.createHmac('sha256', s.key).update(FROM_ENV ? `env:${FROM_ENV}` : `hash:${s.hash}`).digest();
}
const b64 = (x) => Buffer.from(x).toString('base64url');
const HEAD = b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
const sign = (text, key) => crypto.createHmac('sha256', key).update(text).digest('base64url');
const same = (a, b) => { const x = Buffer.from(String(a)); const y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
function makeToken() {
  const now = Math.floor(Date.now() / 1000); const text = `${HEAD}.${b64(JSON.stringify({ iat: now, exp: now + DAYS * 86400 }))}`; return `${text}.${sign(text, signingKey())}`;
}
function tokenOk(token) {
  const key = signingKey(); const p = String(token || '').split('.'); if (!key || p.length !== 3 || p[0] !== HEAD || !same(p[2], sign(`${p[0]}.${p[1]}`, key))) return false; // one fixed header: no "alg" to choose
  try { const { exp } = JSON.parse(Buffer.from(p[1], 'base64url').toString()); return Number.isFinite(exp) && exp > Date.now() / 1000; } catch { return false; }
}
const cookiesOf = (req) => String(req.headers.cookie || '').split(';').map((x) => x.trim()).filter((x) => x.startsWith(`${COOKIE}=`)).map((x) => x.slice(COOKIE.length + 1));
export const signedIn = (req) => !passwordMissing() && (!passwordOn() || cookiesOf(req).some(tokenOk));
const setCookie = (req, res, value, seconds) => res.append('Set-Cookie', `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${/^https\b/i.test(String(req.headers['x-forwarded-proto'] || '')) || req.secure ? '; Secure' : ''}`);
const letIn = (req, res) => setCookie(req, res, makeToken(), DAYS * 86400);

// ---- wrong guesses. One check at a time (scrypt is slow on purpose), and after 5 wrong ones from an address it waits: 30 s, 1 min … 15 min.
const tries = new Map(); let line = Promise.resolve(); let recent = [];
const loopback = (a) => /^(127\.|::1$|::ffff:127\.)/.test(String(a || ''));
// our own proxies connect from this machine and ADD the address they saw at the end; from anywhere else the header proves nothing
const addressOf = (req) => { const a = req.socket.remoteAddress || ''; return (loopback(a) && String(req.headers['x-forwarded-for'] || '').split(',').pop().trim()) || a; };
const hashOf = async (password, salt) => (await scrypt(password.normalize('NFKC'), Buffer.from(salt, 'hex'), 32)).toString('hex');
async function right(password) {
  if (typeof password !== 'string' || !password || password.length > MAX_LENGTH) return false;
  if (FROM_ENV) return same(crypto.createHash('sha256').update(password).digest('hex'), crypto.createHash('sha256').update(FROM_ENV).digest('hex'));
  const s = stored(); return !!s.hash && same(await hashOf(password, s.salt), s.hash);
}
function guess(password, req) {
  const turn = line.then(async () => {
    const now = Date.now(); const ip = addressOf(req); const t = tries.get(ip); const wait = t ? Math.ceil((t.until - now) / 1000) : 0;
    if (wait > 0) throw fail(429, 'Too many wrong passwords.', { wait });
    recent = recent.filter((x) => now - x < 600e3); if (recent.length > 50) await new Promise((r) => setTimeout(r, 2000)); // guessing from many addresses
    if (await right(password)) { tries.delete(ip); return true; }
    if (tries.size > 5000) tries.clear();
    const n = (t && now - t.at < 3600e3 ? t.n : 0) + 1; const lock = n < 5 ? 0 : Math.min(900, 30 * 2 ** (n - 5)); tries.set(ip, { n, at: now, until: now + lock * 1000 }); recent.push(now);
    logEvent('warn', 'login', `wrong password from ${ip} (${n})`);
    throw lock ? fail(429, 'Too many wrong passwords.', { wait: lock }) : fail(401, 'Wrong password.');
  });
  line = turn.catch(() => {}); return turn;
}

// ---- changing it (Settings → Login, and the terminal: password.js)
export async function setPassword(password) {
  if (typeof password !== 'string' || password.length < MIN_LENGTH) throw fail(400, `Use at least ${MIN_LENGTH} characters.`);
  if (password.length > MAX_LENGTH) throw fail(400, 'That password is too long.');
  const salt = crypto.randomBytes(16).toString('hex'); store({ hash: await hashOf(password, salt), salt, key: newKey() });
}
export function removePassword() { fs.rmSync(FILE(), { force: true }); cache = { stamp: null, data: null }; }

// ---- HTTP
const PAGE = new URL('./login.html', import.meta.url);
const PAGE_CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'";
const LOGO = path.join(config.repoRoot, 'frontend/public/logo.svg'); const logo = (() => { try { return fs.readFileSync(LOGO, 'utf8').replace(/<\?xml[^>]*>/, ''); } catch { return ''; } });
// base = where the login's own addresses are, seen from the page that is shown
export const sendLoginPage = (res, base, status = 200) => res.status(status).set({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': PAGE_CSP, 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' }).send(fs.readFileSync(PAGE, 'utf8').replace('__BASE__', base).replace('__LOGO__', logo));
export const refuseSignIn = (res) => res.status(401).set({ 'X-SceneClaw-Login': '1', 'Cache-Control': 'no-store' }).json({ ok: false, error: passwordMissing() ? 'This editor is open to the network but has no password yet. Set one in the terminal.' : 'Sign in to continue.' });
const wrap = (fn) => (q, res) => Promise.resolve(fn(q, res)).catch((e) => { if (!e.status) logEvent('error', 'login', e.stack || e.message); if (e.extra?.wait) res.set('Retry-After', String(e.extra.wait)); res.status(e.status || 500).json({ ok: false, error: e.status ? e.message : 'That did not work.', ...e.extra }); });
const json = express.json({ limit: '8kb' });
const stateOf = (q) => ({ on: passwordOn(), signedIn: signedIn(q), missing: passwordMissing() });

// what somebody who is NOT signed in may use, on both servers: the page, the sign-in, the sign-out and "is a login needed?"
export function loginRoutes() {
  const r = express.Router();
  r.use((_q, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  r.get('/page', (_q, res) => sendLoginPage(res, './'));
  r.get('/status', (q, res) => res.json(stateOf(q)));
  r.post('/login', json, wrap(async (q, res) => { if (!passwordOn()) throw fail(400, 'No password is set.'); await guess(q.body?.password, q); letIn(q, res); res.json({ ok: true }); }));
  r.post('/logout', (q, res) => { setCookie(q, res, '', 0); res.json({ ok: true }); });
  return r;
}
// Settings → Login: only for somebody who is signed in (index.js), or on this computer while there is no password
export function passwordRoutes() {
  const r = express.Router();
  r.get('/settings', (q, res) => res.json({ ...stateOf(q), env: fromEnv(), network: NETWORK, days: DAYS, min: MIN_LENGTH }));
  r.post('/password', json, wrap(async (q, res) => {
    if (fromEnv()) throw fail(400, 'The password comes from SCENECLAW_PASSWORD: change it there.');
    if (passwordOn()) await guess(q.body?.current, q); else if (NETWORK) throw fail(403, 'Set the first password in the terminal.');
    if (q.body?.remove === true) { if (NETWORK) throw fail(400, 'The editor is open to the network, so it needs a password.'); removePassword(); setCookie(q, res, '', 0); } else { await setPassword(q.body?.next); letIn(q, res); }
    logEvent('info', 'login', q.body?.remove === true ? 'password removed' : 'password set'); res.json({ ok: true });
  }));
  r.post('/others', wrap((q, res) => { if (!passwordOn()) throw fail(400, 'No password is set.'); store({ ...stored(), key: newKey() }); letIn(q, res); res.json({ ok: true }); }));
  return r;
}

// Put into every Web Interface page: when the 7 days end while it is open, the login comes up over it and the request goes on, so nothing typed is lost.
// The editor has the same in frontend/src/lib/signin.js.
export const PAGE_SCRIPT = `<script>(()=>{const go=window.fetch.bind(window);let open=null;const ask=()=>open||=new Promise((done)=>{const d=document.createElement('dialog');d.style.cssText='position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;background:none';d.addEventListener('cancel',(e)=>e.preventDefault());const f=document.createElement('iframe');f.title='Sign in';f.src='../../_login/page?over';f.style.cssText='display:block;width:100%;height:100%;border:0';const heard=(e)=>{if(e.source!==f.contentWindow||e.data!=='sceneclaw-signed-in')return;removeEventListener('message',heard);d.remove();open=null;done()};addEventListener('message',heard);d.append(f);document.body.append(d);d.showModal();f.focus()});window.fetch=async(...a)=>{const r=await go(...a);if(r.status!==401||!r.headers.get('x-sceneclaw-login'))return r;await ask();return go(...a)}})()</script>`;
