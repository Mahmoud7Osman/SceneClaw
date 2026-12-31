// The launcher's page. It draws the state it is given (src/flow.js) and sends back what was pressed. All texts go in as text, never as HTML.
import { SHAPES, pose, attrs, draw, animate } from './crab.js';

const page = document.getElementById('page'), api = window.launcher;
const el = (tag, props = {}, ...kids) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(props)) if (k === 'class') n.className = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (k in n && typeof v !== 'string') n[k] = v; else if (v !== false && v != null) n.setAttribute(k, v); n.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false)); return n; };
const gb = (b) => (b / 1e9).toFixed(b < 1e10 ? 1 : 0), some = (b) => (b < 1e9 ? `${Math.round(b / 1e6)} MB` : `${gb(b)} GB`);
// time left, from the speed of the last 30 seconds; nothing until there is enough to judge by
const samples = []; function left(down, total) {
  const t = Date.now(); if (samples.length && down < samples.at(-1)[1]) samples.length = 0; samples.push([t, down]); while (samples.length > 2 && t - samples[0][0] > 30000) samples.shift();
  const [t0, d0] = samples[0]; if (t - t0 < 6000 || down <= d0 || !total) return ''; const min = (total - down) / ((down - d0) / (t - t0)) / 60000; return min < 1 ? 'less than a minute left' : min < 90 ? `about ${Math.round(min)} min left` : `about ${Math.round(min / 60)} hours left`;
}
let view = '', crab = null, live = {}, level = 0;

function drawCrab(size, mood) {
  crab?.stop(); const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), kind = size > 40 ? 'big' : 'small';
  svg.setAttribute('viewBox', '0 7 64 50'); svg.setAttribute('width', size); svg.setAttribute('height', Math.round(size * 50 / 64)); svg.innerHTML = draw(kind, attrs(SHAPES[kind], pose(SHAPES[kind], 'logo', 0)), { tile: false, id: 'c' });
  crab = animate(svg, { size: kind }); crab.set(mood, () => level); return el('div', { class: 'crab', 'aria-hidden': 'true' }, svg);
}
const buttons = (list = []) => el('div', { class: 'row mid' }, list.map(([id, label, main]) => el('button', { class: `btn ${main ? 'main' : ''}`, onclick: (e) => { e.currentTarget.parentNode.querySelectorAll('button').forEach((b) => { b.disabled = true; }); api.act(id); } }, label)));
const link = ([label, url]) => el('button', { class: 'btn mini', onclick: () => api.link(url) }, `${label} ↗`);
const command = (text) => el('div', { class: 'cmd' }, el('code', {}, text), el('button', { class: 'btn mini', onclick: async (e) => { const b = e.currentTarget; await navigator.clipboard.writeText(text); b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy'; }, 1600); } }, 'Copy'));
const details = (text, open) => (text ? el('details', { class: 'more why', open: !!open }, el('summary', {}, 'Details'), el('pre', {}, text)) : null);

const pages = {
  loading(s) {
    if (view === 'loading') { if (live.say.textContent !== s.text) { live.say.textContent = s.text; live.say.classList.remove('new'); void live.say.offsetWidth; live.say.classList.add('new'); } } else {
      live.say = el('p', { class: 'say' }, s.text); live.line = el('div', { class: 'line wait' }, el('i'));
      page.replaceChildren(el('div', { class: 'in center' }, drawCrab(230, 'working'), el('h1', { class: 'word' }, 'SceneClaw'), live.say, live.line));
    }
    live.line.className = `line ${s.done ? 'full' : 'wait'}`; crab.set(s.done ? 'normal' : 'working');
  },
  download(s) {
    level = s.part;
    if (view !== 'download' || live.what !== s.what || live.update !== s.update) {
      live = { what: s.what, update: s.update, num: el('div', { class: 'num' }), bar: el('i'), text: el('p', { class: 'fine' }) };
      page.replaceChildren(el('div', { class: 'in center' }, drawCrab(210, 'watching'), el('h1', { style: 'margin-top:14px' }, s.what === 'app' ? 'Downloading the desktop app' : s.update ? 'Downloading updates' : 'Downloading SceneClaw'), live.num, el('div', { class: 'line wide', role: 'progressbar', 'aria-label': 'Download' }, live.bar), live.text,
        s.note === 'standard' && el('p', { class: 'fine' }, 'The graphics card version is not published yet, so this is the standard one, with access to your card.'), el('p', { class: 'fine' }, s.what === 'app' ? 'SceneClaw closes and opens again when it is done.' : s.update ? 'Only what changed is downloaded. If it is interrupted, it continues where it stopped.' : 'You only wait for this once. If it is interrupted, it continues where it stopped.'), buttons([['cancel', 'Cancel']])));
    }
    const pct = Math.min(99, Math.floor(s.part * 100)); live.num.replaceChildren(String(pct), el('small', {}, '%')); live.bar.style.transform = `scaleX(${Math.max(.01, s.part)})`; live.bar.parentNode.setAttribute('aria-valuenow', pct);
    live.text.textContent = s.what === 'app' ? (s.begun ? [`${some(s.down)} of ${some(s.total)}`, left(s.down, s.total)].filter(Boolean).join(' · ') : 'Checking for updates') : !s.begun ? (s.slow ? 'There is no answer yet. Check your internet connection. If this lasts, restart Docker and try again.' : s.update ? 'Checking for updates' : 'Preparing the download') : s.unpacking ? 'Unpacking' : s.total ? [`${some(s.down)} of ${some(s.total)}`, left(s.down, s.total)].filter(Boolean).join(' · ') : s.down > 1e6 ? `${some(s.down)} so far` : s.part >= 1 ? 'Almost done' : s.update ? 'Downloading updates' : 'Preparing the download';
  },
  docker(s) {
    const icon = { ok: '✓', unknown: '?' };
    page.replaceChildren(el('div', { class: view === 'docker' ? 'in still' : 'in' }, el('div', { class: 'head' }, drawCrab(104, 'normal'), el('div', {}, el('h1', {}, s.title), el('p', {}, s.text))),
      el('ol', { class: 'steps pane' }, s.steps.map((x, i) => el('li', { class: x.state }, el('span', { class: 'mark', 'aria-label': { ok: 'Done', todo: 'To do', unknown: 'Please check' }[x.state] }, icon[x.state] || String(i + 1)),
        el('div', { class: 'grow' }, el('b', {}, x.title), el('p', {}, x.text), x.command && command(x.command), (x.link || x.button) && el('div', { class: 'row' }, x.button && el('button', { class: 'btn mini main', onclick: async (e) => { const b = e.currentTarget; b.disabled = true; b.textContent = 'One moment…'; await api.act(`fix:${x.button[0]}`); b.disabled = false; b.textContent = x.button[1]; } }, x.button[1]), x.link && link(x.link)))))),
      s.fixFailed && el('div', { class: 'note bad' }, s.fixFailed), el('span', { class: 'live' }, 'Waiting for Docker'), details(s.details)));
  },
  problem(s) { page.replaceChildren(el('div', { class: 'in center' }, drawCrab(150, s.good ? 'logo' : 'normal'), el('h1', { style: 'margin-top:12px' }, s.title), el('p', {}, s.text), details(s.details, !s.good), buttons(s.buttons), s.link && link(s.link))); },
  setup(s) {
    const c = { ...s.choice, port: s.port }, g = s.gpu, ready = g.state === 'ready', k = s.computer, win = s.platform === 'win32', size = (n) => (s.changing ? '' : n ? `${gb(n)} GB download` : 'Size unknown: Docker Hub did not answer');
    const faster = win ? [] : ['Video encoding', 'rendering'], gives = s.gpuImageMissing
      ? [`${win ? 'SceneClaw gets access to your card.' : `${faster.join(' and ')} can use your card, so they are much faster.`} Transcription will too, once the graphics card version is published. Until then you get the standard version.`]
      : [win ? 'Transcription uses your card, so it is much faster.' : 'Transcription, video encoding and rendering can use your card, so they are much faster.'];
    const gpuText = ready ? [g.text, ...gives] : [g.text];
    const pick = (mode, title, texts, off, tail) => { const input = el('input', { type: 'radio', name: 'mode', value: mode, checked: c.mode === mode, disabled: off, onchange: () => { c.mode = mode; paint(); } });
      return el('label', { class: `pick pane ${off ? 'off' : ''}`, 'data-mode': mode }, el('span', { class: 'top' }, input, el('span', { class: 'dot' }), el('h2', { class: 'grow' }, title), (mode === 'gpu') === ready && el('span', { class: 'tag' }, 'Recommended')), texts.map((t) => el('p', {}, t)), tail); };
    const gpuTail = ready ? el('span', { class: 'fine' }, size(s.bytes.gpu)) : (g.command || g.link || g.state !== 'none') && el('div', {}, g.command && command(g.command), el('div', { class: 'row', style: 'margin-top:10px' }, g.link && link(g.link), el('button', { class: 'btn mini', onclick: (e) => { e.preventDefault(); api.act(s.changing ? 'setup' : 'start'); } }, 'Check again')));
    const picks = el('div', { class: 'picks', role: 'radiogroup', 'aria-label': 'What SceneClaw runs on' }, pick('gpu', 'Graphics card', gpuText, !ready, gpuTail), pick('cpu', 'Processor only', ['Works on every computer. Rendering and transcription take longer.'], false, el('span', { class: 'fine' }, size(s.bytes.cpu))));
    const paint = () => picks.querySelectorAll('.pick').forEach((p) => p.classList.toggle('on', p.dataset.mode === c.mode));
    const num = (label, key, max, unit) => el('label', {}, label, el('input', { type: 'number', class: 'field', min: 1, max, value: String(c[key] || max), disabled: !(c.cpus || c.memoryGb), 'data-lim': key }), unit);
    const switchRow = (title, text, on, sub, change) => { sub.hidden = !on; return [el('label', { class: 'opt' }, el('span', { class: 'grow' }, el('b', {}, title), el('p', {}, text)), el('input', { type: 'checkbox', class: 'sw', role: 'switch', checked: on, onchange: (e) => { sub.hidden = !e.target.checked; change(e.target.checked); } })), sub]; };
    const maxC = k.dockerCpus || k.cpus, maxM = k.dockerMemoryGb || k.memoryGb, limits = el('div', { class: 'sub' }, num('Processor cores', 'cpus', maxC, `of ${maxC}`), num('Memory', 'memoryGb', maxM, `of ${maxM} GB`)); let limited = !!(c.cpus || c.memoryGb);
    const pass = el('input', { type: 'password', class: 'field', autocomplete: 'new-password', placeholder: s.changing && c.network ? 'Keep the current one' : 'At least 8 characters', style: 'width:240px' });
    const port = el('input', { type: 'number', class: 'field', min: 1024, max: 65535, value: String(c.port || 9898), 'aria-label': 'Port' }), error = el('div', { class: 'note bad', hidden: true });
    const go = el('button', { class: 'btn main big', onclick: async () => {
      const lim = (key, max) => { const v = Number(limits.querySelector(`[data-lim=${key}]`).value); return limited && v >= 1 && v < max ? v : 0; }; error.hidden = true; go.disabled = true;
      const bad = await api.install({ mode: c.mode, port: Number(port.value), cpus: lim('cpus', maxC), memoryGb: lim('memoryGb', maxM), network: c.network, password: c.network ? pass.value : '' }); if (bad) { error.textContent = bad; error.hidden = false; go.disabled = false; more.open = true; } } }, s.changing ? 'Apply' : 'Install');
    const more = el('details', { class: 'more', open: limited || c.network }, el('summary', {}, 'Options'), el('div', { class: 'opts pane' },
      el('label', { class: 'opt' }, el('span', { class: 'grow' }, el('b', {}, 'Port'), el('p', {}, `The editor opens at http://127.0.0.1:${c.port || 9898}`)), port),
      switchRow('Limit what SceneClaw may use', 'Off: it may use the whole computer when it needs to.', limited, limits, (on) => { limited = on; limits.querySelectorAll('input').forEach((i) => { i.disabled = !on; }); }),
      switchRow('Let other devices on your network use it', 'For example, to open web interfaces on a phone. They need a password. Only for networks you trust: the connection is not encrypted.', c.network, el('div', { class: 'sub' }, el('label', {}, 'Password', pass)), (on) => { c.network = on; if (on) pass.focus(); })));
    const small = k.dockerMemoryGb && k.memoryGb && k.dockerMemoryGb < k.memoryGb * .7, notes = [s.emulated && 'This computer has an ARM processor, and SceneClaw is made for Intel and AMD ones. Docker can translate, but everything runs clearly slower.', s.offline && 'Docker Hub does not answer. Check your internet connection.', !s.changing && k.freeGb !== null && k.freeGb < 15 && `Only ${k.freeGb} GB is free. SceneClaw needs about 10 GB, plus room for your videos.`,
      small && `Docker itself may only use ${k.dockerMemoryGb} of your ${k.memoryGb} GB of memory. ${win ? 'To give it more, write memory=… under [wsl2] in the file .wslconfig in your user folder, then restart Docker.' : 'To give it more: Docker Desktop → Settings → Resources.'}`, s.changing && 'SceneClaw restarts with the new setup. Your projects, settings and sign-ins are kept. Programs you installed with apt-get inside the container have to be installed again.'].filter(Boolean);
    page.replaceChildren(el('div', { class: 'in' }, el('div', { class: 'head' }, drawCrab(104, 'normal'), el('div', {}, el('h1', {}, s.changing ? 'Change your setup' : 'Welcome to SceneClaw'), el('p', {}, s.changing ? 'Choose what SceneClaw runs on.' : 'Choose what it runs on. You can change this later.'))), picks, more, notes.map((t) => el('div', { class: 'note' }, t)), error, el('div', { class: 'foot' }, go, s.changing && el('button', { class: 'btn big', onclick: () => api.act('start') }, 'Back')))); paint();
  },
};
const paintState = (s) => { if (!pages[s?.view]) return; const focus = s.view !== view; pages[s.view](s); view = s.view; if (focus) page.scrollTop = 0; };
api.onState(paintState); paintState(await api.ready());
