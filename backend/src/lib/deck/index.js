// Slide decks (the Slide Generation Agent): a HyperFrames-style presentation in ONE file.
//   decks/<node>.html            what the agent writes: <section class="slide"> per slide, GSAP, one paused timeline per slide in window.__timelines
//   assets/<name>.deck.html      the compiled deck: GSAP, fonts and pictures inside it (no network), plus the presenter (presenter.js)
// checkDeck() plays every slide in headless Chrome, takes its picture and measures what a viewer would see as broken.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { refPath } from '../graph.js';
import { inlineScripts, inlineFonts, gsapDist } from '../hyperframes/index.js';
import { openBrowser } from '../webcontext/browser.js';
import { DECK_CSS, PRESENTER_JS } from './presenter.js';

export const DECK_EXT = '.deck.html';
export const isDeck = (ref) => String(ref || '').toLowerCase().endsWith(DECK_EXT);
export const MAX_SLIDES = 60;
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', avif: 'image/avif', bmp: 'image/bmp' };
const CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:";
const META = 'sceneclaw-deck'; // <script type="application/json" id="sceneclaw-deck">: title and what each slide says, for whoever presents it

const json = (o) => JSON.stringify(o).replace(/</g, '\\u003c');
// what a presenter needs to know about a compiled deck, or null when the file is not one
export function outlineOf(file) {
  try { const m = fs.readFileSync(file, 'utf8').match(new RegExp(`<script type="application/json" id="${META}">([\\s\\S]*?)</script>`)); const o = m && JSON.parse(m[1]); return o?.slides ? o : null; } catch { return null; }
}
export const withOutline = (html, outline) => html.replace(/(<script type="application\/json" id="sceneclaw-deck">)[\s\S]*?(<\/script>)/, (_, a, b) => `${a}${json(outline)}${b}`);

// A deck carries the presenter of the day it was made. Whoever shows it gets today's: the slides themselves are left as they are
export const withCurrentPresenter = (html) => html
  .replace(/<style data-sceneclaw>[\s\S]*?<\/style>/, () => `<style data-sceneclaw>${DECK_CSS}</style>`)
  .replace(/<script data-sceneclaw>[\s\S]*?<\/script>/, () => `<script data-sceneclaw>${PRESENTER_JS}</script>`);

// local pictures become data: URLs, so the one file is the whole deck
function inlinePictures(html, cwd, problems) {
  const data = (ref) => {
    let clean = ref.split(/[?#]/)[0]; try { clean = decodeURIComponent(clean); } catch { /* a literal % in a file name */ }
    clean = clean.replace(/^\.\//, '').replace(/^\.\.\//, ''); const mime = MIME[clean.split('.').pop().toLowerCase()];
    if (!mime) return null;
    const f = refPath(cwd, clean); if (!f || !fs.existsSync(f) || !fs.statSync(f).isFile()) { problems.push(`picture not found: "${ref}" — use only the files listed for you, written exactly as listed`); return null; }
    return `data:${mime};base64,${fs.readFileSync(f).toString('base64')}`;
  };
  const local = (u) => u && !/^(data:|blob:|#|[a-z][a-z0-9+.-]*:|\/\/)/i.test(u);
  return html
    .replace(/(<(?:img|image)\b[^>]*?\s(?:src|href|xlink:href)\s*=\s*)(["'])([^"']*)\2/gi, (all, head, q, u) => { const d = local(u) && data(u); return d ? `${head}${q}${d}${q}` : all; })
    .replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/gi, (all, q, u) => { const d = local(u) && data(u); return d ? `url("${d}")` : all; });
}
function outsideRefs(html) {
  const bad = [];
  const scan = (re, what) => { for (const m of html.matchAll(re)) bad.push(`${what}: ${m[1].slice(0, 120)}`); };
  const noScripts = html.replace(/<script\b(?![^>]*\bsrc=)[^>]*>[\s\S]*?<\/script>/gi, ''); // a URL written as text inside a script is not a request
  scan(/<(?:img|image|source|video|audio|iframe|embed)\b[^>]*?\s(?:src|href|xlink:href)\s*=\s*["']((?:https?:)?\/\/[^"']+)["']/gi, 'external file');
  scan(/<link\b[^>]*?\shref\s*=\s*["']((?:https?:)?\/\/[^"']+)["']/gi, 'external stylesheet or font');
  for (const m of noScripts.matchAll(/(?:url\(\s*["']?|@import\s+["'])((?:https?:)?\/\/[^"')\s]+)/gi)) bad.push(`external URL in CSS: ${m[1].slice(0, 120)}`);
  if (/<(video|audio|iframe|object|embed)\b/i.test(noScripts)) bad.push('video, audio, iframe, object and embed are not supported in a slide deck');
  return bad;
}

// decks/<node>.html -> { html, problems }. problems = why the file cannot be used as written.
export async function compileDeck(cwd, sourceRel) {
  const file = path.join(cwd, sourceRel);
  if (!fs.existsSync(file)) return { html: null, problems: [`${sourceRel} was not written`] };
  let html = fs.readFileSync(file, 'utf8'); const problems = [];
  const sections = (html.match(/<section\b[^>]*\bclass\s*=\s*["'][^"']*\bslide\b/gi) || []).length;
  if (!sections) return { html: null, problems: ['no slides: each slide is a <section class="slide" id="…"> directly inside <body>'] };
  if (sections > MAX_SLIDES) problems.push(`${sections} slides: at most ${MAX_SLIDES}`);
  if (!/<\/head>/i.test(html) || !/<\/body>/i.test(html)) return { html: null, problems: ['the file must be a complete HTML document with <head> and <body>'] };
  problems.push(...outsideRefs(html));
  const title = (html.match(/<title>([^<]*)<\/title>/i)?.[1] || 'Slides').trim().slice(0, 80);
  html = inlinePictures(html, cwd, problems);
  const sc = inlineScripts(html); html = sc.html;
  for (const src of sc.bad) problems.push(`external script not allowed: ${src} — only GSAP from https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/…`);
  if (/<script\b[^>]*\ssrc\s*=/i.test(html.replace(/<script\b(?![^>]*\bsrc=)[^>]*>[\s\S]*?<\/script>/gi, ''))) problems.push('separate script files are not supported: put your script inside this file');
  if (!/<script\b[^>]*gsap/i.test(fs.readFileSync(file, 'utf8'))) { const gsap = fs.readFileSync(path.join(gsapDist(), 'gsap.min.js'), 'utf8').replace(/<\/script/gi, '<\\/script'); html = html.replace(/<head\b[^>]*>/i, (h) => `${h}<script>${gsap}</script>`); }
  // HyperFrames' bundled families (Inter, Montserrat…) and other Google fonts named in the CSS are fetched now and put inside the file
  const { injectDeterministicFontFaces } = await import('@hyperframes/core/fonts/embed');
  html = await injectDeterministicFontFaces(html, { allowSystemFontCapture: false, logger: { warn: () => {}, info: () => {} } }).catch(() => html);
  html = inlineFonts(html, cwd);
  html = html.replace(/<head\b[^>]*>/i, (h) => `${h}<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${CSP}">`);
  html = html.replace(/<\/head>/i, () => `<style data-sceneclaw>${DECK_CSS}</style></head>`);
  html = html.replace(/<\/body>(?![\s\S]*<\/body>)/i, () => `<script type="application/json" id="${META}">${json({ title, slides: [] })}</script><script data-sceneclaw>${PRESENTER_JS}</script></body>`);
  return { html, problems };
}

// Runs in the page: what on slide `i`, as it looks when everything has appeared, a viewer would call broken. errors = must be fixed, warnings = look.
/* c8 ignore start */
function measure(i) {
  const slide = document.querySelectorAll('body > section.slide')[i]; const frame = slide.getBoundingClientRect();
  const errors = []; const warnings = []; const texts = []; const quote = (t) => `"${t.length > 60 ? `${t.slice(0, 57)}…` : t}"`;
  const walk = document.createTreeWalker(slide, NodeFilter.SHOW_TEXT);
  for (let node = walk.nextNode(); node; node = walk.nextNode()) {
    const t = node.textContent.replace(/\s+/g, ' ').trim(); const el = node.parentElement;
    if (!t || !el || el.closest('script,style,noscript,title')) continue;
    const decor = !!el.closest('[data-decor]'); const style = getComputedStyle(el);
    let opacity = 1; for (let e = el; e && e !== document.body; e = e.parentElement) opacity *= Number(getComputedStyle(e).opacity);
    if (style.display === 'none') continue;
    if (style.visibility === 'hidden' || opacity < 0.06) { if (!decor) errors.push(`${quote(t)} is invisible once the slide has finished appearing (check its animation)`); continue; }
    const range = document.createRange(); range.selectNodeContents(node);
    const rects = [...range.getClientRects()].filter((r) => r.width > 1 && r.height > 1); if (!rects.length) continue;
    if (decor) continue;
    const size = parseFloat(style.fontSize) * (el.offsetWidth ? el.getBoundingClientRect().width / el.offsetWidth : 1);
    const slack = Math.max(4, size * 0.25); // glyph boxes stick a little out of tight line boxes
    if (rects.some((r) => r.left < frame.left - 3 || r.right > frame.right + 3 || r.top < frame.top - slack || r.bottom > frame.bottom + slack)) errors.push(`${quote(t)} runs off the slide`);
    else {
      for (let a = el; a && a !== slide; a = a.parentElement) {
        const s = getComputedStyle(a); if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
        const box = a.getBoundingClientRect();
        if (rects.some((r) => r.left < box.left - 3 || r.right > box.right + 3 || r.top < box.top - slack || r.bottom > box.bottom + slack)) { errors.push(`${quote(t)} is cut off by its box`); break; }
      }
    }
    if (size < 22) warnings.push(`${quote(t)} is small (${Math.round(size)}px on a 1920×1080 slide)`);
    texts.push({ el, t, rects });
  }
  for (let a = 0; a < texts.length; a++) for (let b = a + 1; b < texts.length; b++) {
    const x = texts[a]; const y = texts[b]; if (x.el === y.el) continue;
    const hit = x.rects.some((p) => y.rects.some((q) => { const w = Math.min(p.right, q.right) - Math.max(p.left, q.left); const h = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top); return w > 8 && h > Math.min(p.height, q.height) * 0.35; }));
    if (hit) warnings.push(`${quote(x.t)} and ${quote(y.t)} overlap`);
  }
  for (const img of slide.querySelectorAll('img')) {
    const r = img.getBoundingClientRect();
    if (!img.complete || !img.naturalWidth) errors.push(`a picture does not load (alt "${img.alt || ''}")`);
    else if (!img.closest('[data-decor]') && (r.left < frame.left - 3 || r.right > frame.right + 3 || r.top < frame.top - 3 || r.bottom > frame.bottom + 3)) warnings.push('a picture reaches past the edge of the slide');
  }
  if (!texts.length && !slide.querySelector('img,svg,canvas')) warnings.push('the slide looks empty');
  for (const a of window.gsap ? window.gsap.globalTimeline.getChildren(true, true, true) : []) if (a.repeat && a.repeat() === -1) { errors.push('an endless animation (repeat: -1): animations must end'); break; }
  const heading = slide.querySelector('h1,h2,h3');
  // what each press of Right brings, in a few words each (the presenter's order: by data-step number)
  const words = (el) => { const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); const out = []; while (w.nextNode()) out.push(w.currentNode.nodeValue.trim()); return out.filter(Boolean).join(' ').replace(/\s+/g, ' '); };
  const short = (t) => (t.length > 48 ? `${t.slice(0, 48).replace(/\s+\S*$/, '')}…` : t);
  const stepped = [...slide.querySelectorAll('[data-step]')]; const nr = (e) => Number(e.getAttribute('data-step')) || 0;
  const points = [...new Set(stepped.map(nr))].sort((a, b) => a - b).map((v) => short(stepped.filter((e) => nr(e) === v).map((e) => words(e.querySelector('h1,h2,h3,h4,h5,h6') || e)).join(' ').trim()) || '(graphic)');
  return {
    title: (slide.dataset.title || heading?.textContent || texts[0]?.t || '').replace(/\s+/g, ' ').trim().slice(0, 80),
    points, steps: window.__deck.steps(i),
    errors: [...new Set(errors)].slice(0, 8), warnings: [...new Set(warnings)].slice(0, 8),
  };
}
/* c8 ignore stop */

// Plays the compiled deck. -> { errors: [deck-wide], slides: [{ title, points, steps, errors, warnings, picture (JPEG 960×540), hash }] }
export async function checkDeck(cwd, html, { signal } = {}) {
  const tmp = path.join(cwd, 'cache', `deck-check-${crypto.randomBytes(6).toString('hex')}.html`);
  fs.mkdirSync(path.dirname(tmp), { recursive: true }); fs.writeFileSync(tmp, html);
  let browser = null;
  try {
    browser = await openBrowser({ width: 1920, height: 1080, signal }); const { page } = browser;
    await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 0.5 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(`script error: ${String(e?.message || e).slice(0, 200)}`));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
    await page.goto(pathToFileURL(tmp).href, { waitUntil: 'load', timeout: 30000 });
    const ready = await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map((i) => i.decode().catch(() => {}))); return !!window.__deck; });
    if (!ready) return { errors: errors.length ? errors : ['the deck never started'], slides: [] };
    const count = await page.evaluate(() => window.__deck.count); const slides = [];
    if (!count) return { errors: ['no slides: each slide must be a <section class="slide"> directly inside <body>'], slides: [] };
    for (let i = 0; i < Math.min(count, MAX_SLIDES); i++) {
      if (signal?.aborted) throw new Error('cancelled');
      await page.evaluate(async (n) => {
        window.__deck.goto(n);
        for (const a of document.getAnimations()) { try { a.finish(); } catch { /* endless: reported by measure */ } }
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      }, i);
      const found = await page.evaluate(measure, i);
      const picture = Buffer.from(await page.screenshot({ type: 'jpeg', quality: 82 }));
      slides.push({ ...found, picture, hash: crypto.createHash('sha1').update(picture).digest('hex') });
    }
    return { errors: [...new Set(errors)].slice(0, 8), slides };
  } finally { await browser?.close(); fs.rmSync(tmp, { force: true }); }
}

export const outlineFrom = (title, slides) => ({ title, slides: slides.map((s) => ({ title: s.title, points: s.points })) });
