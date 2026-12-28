// The chat with the Virtual Desktop Agent, in the browser: <desk-chat project="…" node="…"> (or api="…" face="…": its
// address and picture, for a Web Interface, whose colours are its own: the --dc- variables). Served as /vnc/chat.js and used by the page “Watch large”
// opens (size="large") and by the editor (under the live preview, in the recorder's panel), so it is the same chat everywhere. live="false": nothing is
// recording, so it is read once instead of every second. Its text box is in the page itself, not in a shadow root: the editor's shortcuts look for a
// text box under the cursor, and Backspace would delete nodes otherwise. The two switches are the node's own (Keep waiting for me, Stay aware); how a
// checkbox looks is up to the page. What people and the agent wrote is only ever set as text.
const CSS = `
.desk-chat{--dc-w:255 255 255;--dc-ink:#e6e8f0;--dc-hot:#fff;--dc-field:#0b0c12b3;--dc-bg:#12131a;--dc-ok:#7ee2b8;--dc-red:#ffb3ba;--dc-font:Inter,system-ui,sans-serif;--dc-acc:#8b6dff;--dc-soft:#9ca3b8;--dc-hair:rgb(var(--dc-w)/.102);display:flex;flex-direction:column;gap:10px;min-width:0;box-sizing:border-box;font:400 13px/1.45 var(--dc-font);letter-spacing:0;text-align:left;color:var(--dc-ink)}
.desk-chat[hidden],.desk-chat [hidden]{display:none!important}
.desk-chat *{box-sizing:border-box}
.desk-chat svg{display:block;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.desk-chat .dc-face{flex:none;display:block;width:44px;height:28px;object-fit:cover}
.desk-chat .dc-head{display:none;align-items:center;gap:11px}.desk-chat .dc-head .dc-face{width:62px;height:40px}
.desk-chat .dc-name{font-size:14.5px;font-weight:650;letter-spacing:-.01em;line-height:1.3}
.desk-chat .dc-state{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--dc-soft)}.desk-chat .dc-state::before{content:'';width:7px;height:7px;border-radius:50%;background:#5f6579}
.desk-chat.dc-open .dc-state::before{background:#ff5d6c;box-shadow:0 0 0 3px #ff5d6c33}
.desk-chat .dc-list{display:flex;flex-direction:column;min-height:0;max-height:230px;padding:2px;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:rgb(var(--dc-w)/.169) transparent}
.desk-chat .dc-msg{display:flex;flex-direction:column;align-items:flex-start;margin-top:4px;animation:dc-in .28s cubic-bezier(.2,.8,.2,1) both}.desk-chat .dc-msg:first-child{margin-top:auto}
.desk-chat .dc-msg.dc-turn{margin-top:12px}.desk-chat .dc-msg.dc-turn:first-child{margin-top:auto}
.desk-chat .dc-you{align-items:flex-end}
.desk-chat .dc-text{max-width:86%;padding:8px 12px;border-radius:16px;white-space:pre-wrap;overflow-wrap:anywhere;user-select:text;cursor:text}
.desk-chat .dc-agent .dc-text{border-bottom-left-radius:5px;background:rgb(var(--dc-w)/.071)}
.desk-chat .dc-you .dc-text{border-bottom-right-radius:5px;color:#fff;background:#6546dc}
.desk-chat .dc-meta{margin:3px 4px 0;font-size:11px;line-height:1.3;color:var(--dc-soft);font-variant-numeric:tabular-nums}.desk-chat .dc-meta:empty{display:none}
.desk-chat .dc-none{margin:auto;padding:20px 12px;text-align:center;color:var(--dc-soft);text-wrap:balance}
.desk-chat .dc-none b{display:block;margin-bottom:4px;font-size:14px;font-weight:600;color:var(--dc-ink)}
.desk-chat .dc-now{display:flex;align-items:center;gap:9px;min-height:24px;font-size:12.5px}
.desk-chat .dc-what{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:transparent;background:linear-gradient(90deg,var(--dc-soft) 40%,var(--dc-hot) 50%,var(--dc-soft) 60%) 100% 0/250% 100%;-webkit-background-clip:text;background-clip:text;animation:dc-sheen 2.4s linear infinite}
.desk-chat .dc-time{flex:none;color:var(--dc-soft);font-variant-numeric:tabular-nums}
.desk-chat.dc-waits .dc-what{color:var(--dc-ok);background:none;animation:none;font-weight:600}
.desk-chat .dc-end{flex:none;min-height:28px;margin-left:auto;padding:0 12px;border:1px solid rgb(var(--dc-w)/.180);border-radius:999px;color:var(--dc-hot);background:rgb(var(--dc-w)/.078)}
.desk-chat .dc-end:hover:not(:disabled){border-color:rgb(var(--dc-w)/.349);background:rgb(var(--dc-w)/.169)}.desk-chat .dc-end:disabled{opacity:.55}
.desk-chat .dc-set{display:flex;flex-direction:column;gap:9px;padding-top:10px;border-top:1px solid var(--dc-hair)}
.desk-chat .dc-set label{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0;font:500 12.5px/1.35 var(--dc-font);letter-spacing:0;text-transform:none;color:var(--dc-ink);cursor:pointer}
.desk-chat .dc-set small{display:block;font-size:11.5px;font-weight:400;color:var(--dc-soft)}.desk-chat .dc-set small:empty{display:none}
.desk-chat .dc-set label.dc-locked{cursor:default}.desk-chat .dc-set label.dc-locked span{opacity:.75}.desk-chat .dc-set input{margin:0}
.desk-chat .dc-tips{display:flex;flex-wrap:wrap;gap:6px}
.desk-chat button{margin:0;font:600 12px/1.2 var(--dc-font);cursor:pointer;transition:background .18s,border-color .18s,color .18s,opacity .18s,transform .18s}
.desk-chat .dc-tip{min-height:28px;padding:0 11px;border:1px solid var(--dc-hair);border-radius:999px;font-weight:500;color:var(--dc-ink);background:rgb(var(--dc-w)/.039)}
.desk-chat .dc-tip:hover:not(:disabled){color:var(--dc-hot);border-color:rgb(var(--dc-w)/.251);background:rgb(var(--dc-w)/.102)}
.desk-chat .dc-box{display:flex;flex-direction:column;border:1px solid rgb(var(--dc-w)/.141);border-radius:18px;background:var(--dc-field);transition:border-color .18s,box-shadow .18s;cursor:text}
.desk-chat .dc-box:focus-within{border-color:var(--dc-acc);box-shadow:0 0 0 3px #8b6dff33}
.desk-chat textarea{display:block;width:100%;height:auto;min-height:0;max-height:160px;margin:0;padding:11px 14px 4px;border:0;border-radius:18px;outline:0;resize:none;overflow-y:auto;font:inherit;color:inherit;background:none;box-shadow:none;scrollbar-width:thin}
.desk-chat textarea::placeholder{color:var(--dc-soft);opacity:1}
.desk-chat .dc-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:4px 6px 6px}
.desk-chat .dc-stop{display:flex;align-items:center;gap:7px;min-height:30px;padding:0 11px 0 9px;border:0;border-radius:999px;color:var(--dc-red);background:#ff5d6c1f}.desk-chat .dc-stop i{width:9px;height:9px;border-radius:2.5px;background:currentColor}
.desk-chat .dc-stop:hover:not(:disabled){color:var(--dc-hot);background:#ff5d6c59}
.desk-chat .dc-send{display:grid;place-items:center;width:32px;height:32px;min-height:0;margin-left:auto;padding:0;border:0;border-radius:50%;color:#fff;background:#7a5af5}
.desk-chat .dc-send:hover:not(:disabled){background:#8f73ff;transform:scale(1.06)}
.desk-chat .dc-send:disabled{color:var(--dc-soft);background:rgb(var(--dc-w)/.078);opacity:1}
.desk-chat button:disabled{cursor:default}
.desk-chat button:focus-visible{outline:2px solid var(--dc-acc);outline-offset:2px}
.desk-chat .dc-err{padding:8px 12px;border-radius:12px;font-size:12.5px;color:var(--dc-red);background:#ff5d6c1f}
.desk-chat:not([size=large]){padding:10px;border:1px solid var(--dc-hair);border-radius:18px;background:linear-gradient(160deg,rgb(var(--dc-w)/.059),rgb(var(--dc-w)/.020))}
.tv-node .desk-chat{margin-top:12px}
.desk-chat[size=large]{gap:14px;height:100%;min-height:0;padding:18px 16px 16px;font-size:14px;background:var(--dc-bg)}
.desk-chat[size=large] .dc-head{display:flex}
.desk-chat[size=large] .dc-list{flex:1;max-height:none;margin:0 -6px;padding:2px 6px}
.desk-chat[size=large] .dc-now{font-size:13px}.desk-chat[size=large] .dc-meta{font-size:11.5px}.desk-chat[size=large] .dc-tip{min-height:30px;font-size:12.5px}
.desk-chat[size=large]:not(.dc-open) .dc-box{opacity:.5}
@keyframes dc-in{from{opacity:0;transform:translateY(8px)}}
@keyframes dc-sheen{to{background-position:-50% 0}}
@media(prefers-reduced-motion:reduce){.desk-chat .dc-msg{animation:none}.desk-chat .dc-what{animation:none;color:var(--dc-soft);background:none}.desk-chat button{transition:none}}`;

const TIPS = [['Skip this step', 'Skip this step.'], ['Do it again', 'Do this step again.'], ['Start over', 'Start over from the beginning.']];
const FACE = '<img class="dc-face" src="/favicon.svg" alt="" draggable="false">';
const HTML = `<div class="dc-head">${FACE}<div><div class="dc-name">Desktop agent</div><div class="dc-state"></div></div></div>
<div class="dc-list" role="log" aria-label="Messages"></div>
<div class="dc-now">${FACE}<span class="dc-what"></span><span class="dc-time"></span><button type="button" class="dc-end" title="Ends the recording with what is done, and makes the video"></button></div>
<div class="dc-err" role="alert" hidden></div>
<div class="dc-tips">${TIPS.map(([label], i) => `<button type="button" class="dc-tip" data-tip="${i}">${label}</button>`).join('')}</div>
<div class="dc-box"><textarea rows="1" maxlength="2000" aria-label="Message to the agent" placeholder="Message the agent…"></textarea>
<div class="dc-bar"><button type="button" class="dc-stop" title="Also stops the typing or movement it is in the middle of"><i></i>Stop &amp; send</button>
<button type="button" class="dc-send" aria-label="Send" title="Send (Enter). It sees this after its current action, or at once if it is waiting"><svg width="16" height="16" viewBox="0 0 16 16"><path d="M8 13V3.2M3.8 7.2 8 3l4.2 4.2"/></svg></button></div></div>
<div class="dc-set" hidden><label data-rule="hold"><span>Keep the agent waiting for me<small></small></span><input type="checkbox"></label>
<label data-rule="aware"><span>Keep agent aware during inactivity<small></small></span><input type="checkbox"></label></div>`;
const WHY = { driven: 'Always on: there is no action planner, so you tell the agent what to do.', wired: 'Set by the input wired to the node.' };
const ABOUT = { hold: 'When it is done, it waits for your next message.', aware: 'Costs more tokens: it is sent a screenshot when the screen changes while it waits for you.' };
const clock = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const setText = (el, t) => { if (el.textContent !== t) el.textContent = t; };

class DeskChat extends HTMLElement {
  static observedAttributes = ['project', 'node', 'api', 'live', 'size'];
  connectedCallback() {
    if (!document.getElementById('desk-chat-css')) { const s = document.createElement('style'); s.id = 'desk-chat-css'; s.textContent = CSS; document.head.append(s); }
    if (!this.box) {
      this.innerHTML = HTML; const $ = (s) => this.querySelector(s); this.hidden = !this.large; const face = this.getAttribute('face'); if (face) for (const i of this.querySelectorAll('.dc-face')) i.src = face;
      this.list = $('.dc-list'); this.box = $('textarea'); this.err = $('.dc-err'); this.rows = [];
      this.box.addEventListener('input', () => this.typed());
      this.addEventListener('keydown', (e) => { // not for the editor's shortcuts
        e.stopPropagation(); if (e.target === this.box && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); this.say(false); }
      });
      $('.dc-send').addEventListener('click', () => this.say(false)); $('.dc-stop').addEventListener('click', () => this.say(true));
      $('.dc-end').addEventListener('click', () => this.post({ finish: true }));
      for (const l of this.querySelectorAll('[data-rule]')) l.lastChild.addEventListener('change', (e) => this.post({ [l.dataset.rule]: e.target.checked }));
      $('.dc-box').addEventListener('click', (e) => { if (!e.target.closest('button')) this.box.focus(); });
      $('.dc-tips').addEventListener('click', (e) => { const t = e.target.closest('[data-tip]'); if (t) { this.box.value = TIPS[t.dataset.tip][1]; this.typed(); this.box.focus(); } }); // to be sent or changed, never sent by itself
    }
    this.classList.add('desk-chat'); this.start();
  }
  disconnectedCallback() { this.turn = null; clearTimeout(this.timer); }
  attributeChangedCallback(name, was, is) { if (!this.box || !this.isConnected || was === is) return; if (name !== 'size') return void this.start(name !== 'live'); if (this.last) this.show(this.last); else this.hidden = !this.large; this.list.scrollTop = this.list.scrollHeight; }
  get large() { return this.getAttribute('size') === 'large'; }
  get url() { return this.getAttribute('api') || `/api/projects/${encodeURIComponent(this.getAttribute('project'))}/vdesktop/chat/${encodeURIComponent(this.getAttribute('node'))}`; }
  start(other) {
    if (other) { this.clear(); this.last = null; this.hidden = !this.large; this.box.value = ''; }
    clearTimeout(this.timer); const turn = this.turn = {};
    const ask = async () => {
      try { const r = await fetch(this.url); const c = r.ok ? await r.json() : null; if (this.turn !== turn) return; if (c) this.show(c); } catch { /* the backend is not there for a moment */ }
      if (this.turn === turn && this.getAttribute('live') !== 'false') this.timer = setTimeout(ask, this.open || !this.getAttribute('api') ? 1000 : 3000); // a web page also asks while nothing is recording
    };
    ask();
  }
  clear() { this.rows = []; this.list.replaceChildren(); }
  show(c) {
    const $ = (s) => this.querySelector(s); const said = c.messages; this.last = c; this.open = c.open;
    this.hidden = !this.large && !c.open && !said.length; this.classList.toggle('dc-open', c.open);
    setText($('.dc-state'), c.open ? 'Recording' : 'Not recording');
    $('.dc-now').hidden = !c.open; setText($('.dc-what'), c.doing || 'Working'); $('.dc-what').title = c.doing || ''; setText($('.dc-time'), c.seconds >= 5 ? `${c.seconds}s` : '');
    $('.dc-box').hidden = !this.large && !c.open; this.box.disabled = !c.open;
    this.waits = !!(c.open && c.waiting); this.classList.toggle('dc-waits', this.waits); this.rules(c); this.box.placeholder = this.waits ? (said.some((m) => m.from === 'you') ? 'What should it do next?' : 'What should it do?') : 'Message the agent…';
    this.messages(said, c.open); this.typed();
    this.dispatchEvent(new CustomEvent('chat', { detail: c }));
  }
  rules(c) {
    const end = this.querySelector('.dc-end'); end.hidden = !c.open || !c.hold; end.disabled = !!c.finishing; setText(end, c.finishing ? 'Finishing…' : 'Finish');
    this.querySelector('.dc-set').hidden = c.hold === undefined || (!this.large && !c.open); if (this.posting) return; // a switch just moved: its answer is on the way
    for (const l of this.querySelectorAll('[data-rule]')) {
      const key = l.dataset.rule; const why = c[`${key}Locked`]; l.hidden = key === 'aware' && !c.hold; l.classList.toggle('dc-locked', !!why);
      l.lastChild.checked = !!c[key]; l.lastChild.disabled = !!why; setText(l.querySelector('small'), WHY[why] || ABOUT[key]);
    }
  }
  messages(said, open) {
    if (said.length < this.rows.length || (this.rows[0] && this.rows[0].at !== said[0].at)) this.clear(); // a new recording
    const low = this.list.scrollHeight - this.list.scrollTop - this.list.clientHeight < 40; const before = this.rows.length;
    if (said.length > before) this.list.querySelector('.dc-none')?.remove();
    for (const m of said.slice(before)) {
      const el = document.createElement('div'); const text = document.createElement('div'); const meta = document.createElement('div');
      el.className = `dc-msg ${m.from === 'you' ? 'dc-you' : 'dc-agent'}${said[m.n - 2]?.from === m.from ? '' : ' dc-turn'}`; text.className = 'dc-text'; text.textContent = m.text; meta.className = 'dc-meta';
      el.append(text, meta); this.list.append(el); this.rows.push({ at: m.at, meta });
    }
    said.forEach((m, i) => { // the time under the last message of a turn; yours also say whether the agent has seen them
      const last = said[i + 1]?.from !== m.from; const seen = m.from !== 'you' ? '' : !m.read ? (open ? 'Not seen yet' : 'Not seen') : last ? 'Seen' : '';
      setText(this.rows[i].meta, [last || (seen && seen !== 'Seen') ? clock(m.at) : '', seen].filter(Boolean).join(' · '));
    });
    this.list.hidden = !this.large && !said.length;
    if (!said.length && this.large) {
      let none = this.list.querySelector('.dc-none'); if (!none) { none = document.createElement('div'); none.className = 'dc-none'; none.append(document.createElement('b'), document.createElement('span')); this.list.append(none); }
      setText(none.firstChild, this.waits ? 'It is waiting for you' : open ? 'Change the plan while it records' : 'Nothing is recording'); setText(none.lastChild, this.waits ? 'Write what it should do on the screen.' : open ? 'Ask for something else, skip a step or start over. The agent reads your message at its next action.' : 'You can write to the agent as soon as a recording starts.');
    }
    const more = said.length > before; if (more && (low || said.at(-1).from === 'you' || !before)) this.list.scrollTop = this.list.scrollHeight; // not while reading further up
  }
  typed() {
    const text = !!this.box.value.trim(); const box = this.box; box.style.height = 'auto'; if (box.scrollHeight) box.style.height = `${box.scrollHeight}px`;
    this.querySelector('.dc-send').disabled = !this.open || !text || !!this.busy; this.querySelector('.dc-stop').hidden = !text; this.querySelector('.dc-stop').disabled = !this.open || !!this.busy;
    this.querySelector('.dc-tips').hidden = !this.open || text || this.waits;
  }
  async post(what, then = () => {}) {
    this.err.hidden = true; this.posting = (this.posting || 0) + 1; const url = this.url; let c = null;
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(what) }); const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'That did not work. Try again.'); c = d;
    } catch (e) { if (url === this.url) { this.err.textContent = e instanceof TypeError ? 'The app did not answer. Try again.' : e.message; this.err.hidden = false; } }
    this.posting--; if (url !== this.url) return;
    if (c) { then(); this.show(c); } else fetch(url).then((r) => r.json()).then((d) => { if (url === this.url) this.show(d); }).catch(() => {}); // the switches back to how they are
  }
  async say(now) {
    const text = this.box.value.trim(); if (!text || !this.open || this.busy) return;
    this.busy = true; this.typed();
    await this.post({ text, now }, () => { if (this.box.value.trim() === text) this.box.value = ''; });
    this.busy = false; this.typed(); if (this.contains(document.activeElement) || document.activeElement === document.body) this.box.focus({ preventScroll: true });
  }
}
if (!customElements.get('desk-chat')) customElements.define('desk-chat', DeskChat);
