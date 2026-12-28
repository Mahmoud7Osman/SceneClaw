// The login, seen from the editor (backend lib/auth.js). The browser holds the sign-in in a cookie this code cannot read; all that happens here is showing
// the login page (a frame over everything) when the backend asks for it: before the editor starts, and when the 7 days end while it is open. In that
// case the refused request is sent again after signing in, so an unsaved change is saved after all.
let open = null;
export const askSignIn = () => (open ||= new Promise((done) => {
  const d = document.createElement('dialog'); d.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;background:#0d0d0e'; // a modal dialog: nothing behind it can be used
  d.addEventListener('cancel', (e) => e.preventDefault());
  const f = document.createElement('iframe'); f.title = 'Sign in'; f.src = '/api/auth/page?over'; f.style.cssText = 'display:block;width:100%;height:100%;border:0';
  const heard = (e) => { if (e.source !== f.contentWindow || e.data !== 'sceneclaw-signed-in') return; window.removeEventListener('message', heard); d.remove(); open = null; done(); };
  window.addEventListener('message', heard); d.append(f); document.body.append(d); d.showModal(); f.focus();
}));

export function installSignIn() {
  const go = window.fetch.bind(window);
  window.fetch = async (...a) => { const r = await go(...a); if (r.status !== 401 || !r.headers.get('x-sceneclaw-login')) return r; await askSignIn(); return go(...a); };
}
// before anything is loaded or opened (opening a project can start a workflow)
export async function signedInFirst() {
  try { const r = await fetch('/api/auth/status', { cache: 'no-store' }); if (r.ok && (await r.json()).signedIn === false) await askSignIn(); } catch { /* the backend does not answer: the editor says so itself */ }
}
