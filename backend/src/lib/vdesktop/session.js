// What the Virtual Desktop Agent can do on its desktop, and the log of what it did: a screen, a mouse, a keyboard, and `finish` (it also gets web
// search / reading and files inside its own Home, see executors/vdesktop.js; no shell). The wrapper (not the agent) stamps every action: `start` before the pointer sets off, `at` right before the
// click / keystroke / scroll itself, `end` when it is done, all as positions in the recording. Time the agent spends thinking is between actions.
import fs from 'node:fs';
import path from 'node:path';
import { SCREEN, SHOT, appOf, projectDirOf, canPlaceWindows } from './desktop.js';
import { SLIDES_CLASS } from './look.js';
import { keys, findPhrase } from './actions.js';
import { makeStandIns, missingCommands } from './standins.js';
import { screenWatch } from './screen.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const num = { type: 'number' }; const str = { type: 'string' };
const xy = { x: { ...num, description: `x in screenshot pixels (0-${SHOT.w})` }, y: { ...num, description: `y in screenshot pixels (0-${SHOT.h})` } };
const what = { ...str, description: 'A few words naming what this does, for the action log, e.g. "the search box"' };
const say = { ...str, description: 'Only when you were given a narration: 3 to 6 consecutive words copied exactly from it, starting at the word at which this action should be seen. Leave it out for a step the narration does not talk about' };
const PER_SECOND = 2000; // `xdotool type` waits about half of the delay it is given between two keys
const until = { ...str, description: 'With say: the last words during which this is still moving, copied exactly from the narration. The app spreads the movement from say to until, so it never goes on under words that explain what it led to' };
export const WAIT_MAX = 120; // one wait. Claude Code gives up on a tool after a time of its own: vdesktop.js gives it more than this
export const AWAY = 30 * 60; // seconds without a word from the person, after which nobody is waited for any more
const AWARE_GAP = 15; // seconds between two pictures sent while waiting for the person (only with “stay aware”)
const STUCK = 180; // seconds of waiting with nothing to show for it: time to try something else
const obj = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });

export const TOOLS = [
  { name: 'start_page', description: 'Open the browser on the first page the viewer should see (http/https). Call it once. As the first step it is not an action; if the video is already rolling (something else came first) the viewer sees the browser appear, so it is one: give it its `say`.', inputSchema: obj({ url: str, say }, ['url']) },
  { name: 'show_desktop', description: 'Start the video on the desktop itself (nothing open yet): only when the narration or task begins there. Instead of start_page; not an action.', inputSchema: obj({}) },
  { name: 'screenshot', description: `Look at the screen (${SHOT.w}x${SHOT.h}). Not recorded as an action. If nothing changed since your last screenshot it only says so; fresh = send the picture anyway (you need to see it again).`, inputSchema: obj({ fresh: { type: 'boolean' } }) },
  { name: 'click', description: 'Recorded action: move the pointer to x,y and click.', inputSchema: obj({ ...xy, what, say, button: { type: 'string', enum: ['left', 'right'] }, double: { type: 'boolean' } }, ['x', 'y', 'what']) },
  { name: 'move', description: 'Recorded action: move the pointer to x,y without clicking (to point at something the narration mentions, or to hover). With to_x and to_y it then traces on from x,y to there, from `say` to `until`: under a line being read or a name being talked about, down a list being gone through. A still pointer looks frozen: when the narration stays on something for more than a few words, trace under it.', inputSchema: obj({ ...xy, to_x: { ...num, description: 'Trace on to this x' }, to_y: { ...num, description: 'Trace on to this y' }, what, say, until }, ['x', 'y', 'what']) },
  { name: 'type', description: 'Recorded action: type text into the focused field, one key at a time. No newlines: press Return with `key`.', inputSchema: obj({ text: str, what, say, until }, ['text', 'what']) },
  { name: 'key', description: 'Recorded action: press a key or shortcut in xdotool syntax, e.g. Return, Escape, Tab, ctrl+a, ctrl+l, alt+Left, Page_Down.', inputSchema: obj({ keys: str, what, say }, ['keys', 'what']) },
  { name: 'scroll', description: 'Recorded action: scroll the page with the wheel by about `amount` screen pixels (one screen is about 700).', inputSchema: obj({ direction: { type: 'string', enum: ['down', 'up'] }, amount: num, what, say, until, ...xy }, ['direction', 'amount', 'what']) },
  { name: 'drag', description: 'Recorded action: press the mouse button at x,y, hold it, move to to_x,to_y and let go there: a slider, something dragged and dropped, text to select (from its first letter to just after its last). A window is held with `window` instead.', inputSchema: obj({ ...xy, to_x: { ...num, description: 'x where the button is let go' }, to_y: { ...num, description: 'y where the button is let go' }, what, say, until }, ['to_x', 'to_y', 'what']) },
  { name: 'wait', description: `Wait for something: a page loading, a command running, an answer being written. The app watches the screen for you and answers as soon as something new is there and stands still, or after \`seconds\` (${WAIT_MAX} at most, which is what you get if you leave it out): ask for the longest, it never waits longer than needed. Not recorded as an action.`, inputSchema: obj({ seconds: num }) },
  {
    name: 'finish', description: 'Call once, when the task is done.',
    inputSchema: obj({
      title: { ...str, description: 'Short name for the video' },
      actions: { type: 'array', description: 'Only with a narration, and only to add or correct the words of actions already done', items: obj({ id: num, say }, ['id', 'say']) },
      skip: { type: 'array', items: num, description: 'Ids of actions that were mistakes: cut out of the video' },
      asked: { type: 'boolean', description: 'Set when the person told you in the chat to end the recording' },
      blocked: { ...str, description: 'Set only if the task could not be done (CAPTCHA, login wall…): why' },
    }),
  },
];

// The extra tool when the desktop has other apps than the browser (desktop.js APPS)
const openAppTool = (apps) => ({ name: 'open_app', description: `Recorded action: open an app on the screen, or bring it to the front if it is open: the pointer goes to its icon in the dock and clicks it (never do that yourself). Apps: ${['browser', ...apps].join(', ')}. Use it only when the narration or task is about that app. It can also be the very first step, without start_page.`, inputSchema: obj({ name: { type: 'string', enum: ['browser', ...apps] }, what, say }, ['name', 'what']) });
// Offered where windows can be placed (desktop.js canPlaceWindows): the usual spots, and a window held by its title or an edge in `drag`
const PLACES = { left: 'on the left', right: 'on the right', center: 'in the middle', full: 'over the whole screen' }; const GRABS = ['title', 'left', 'right', 'bottom', 'bottom-left', 'bottom-right'];
const windowName = (apps) => ({ type: 'string', enum: ['browser', ...apps] });
const placeTool = (apps) => ({ name: 'place_window', description: 'Recorded action: a window that is open glides to a place on the screen: left or right (half of it, or `width` percent), center (a smaller window in the middle), full (its usual size). Two windows side by side are two calls, one left and one right, with widths that add up to 100. Do that only when the viewer has to see both at once, for example code and the page it makes: text wraps earlier and less fits in half a screen. Put a window back to full when it is alone again.', inputSchema: obj({ window: windowName(apps), where: { type: 'string', enum: Object.keys(PLACES) }, width: { ...num, description: 'Only for left and right: percent of the screen, 30 to 70 (50 if left out)' }, what, say }, ['window', 'where', 'what']) });
const windowDrag = (apps) => (t) => (t.name === 'drag' ? { ...t, description: `${t.description} Give \`window\` and \`grab\` and leave out x,y: the pointer takes it exactly there. For side by side, halves or full size use place_window instead.`, inputSchema: { ...t.inputSchema, properties: { ...t.inputSchema.properties, window: { ...windowName(apps), description: 'To move or resize this window' }, grab: { type: 'string', enum: GRABS, description: 'What the window is held by: title moves it, an edge or a corner resizes it' } } } } : t);
// Offered when a slide deck is wired to the node's “slides” input
const openSlidesTool = { name: 'open_slides', description: 'Recorded action: click the slides in the dock and show them full screen, on the slide they were left on. Keys there: Right = on, Left = back, Home = first slide. It can be the very first step, without start_page.', inputSchema: obj({ what, say }) };
// Offered with the editor, and when a cue sheet (cues.js) is wired to the node's “links & code” input
const item = { ...num, description: 'The number of the item on the cue sheet' };
const openFileTool = { name: 'open_file', description: 'Recorded action: show a file of the project/ folder in the editor: the pointer double clicks it in the Explorer, or, if it does not exist, makes it with New File and types its name. The editor is opened first if it is not in front. A new file is empty, and the cursor is in it.', inputSchema: obj({ file: { ...str, description: 'Name inside project/, e.g. cart.py or src/app.js' }, what, say }, ['file']) };
const openLinkTool = { name: 'open_link', description: 'Recorded action: open a link of the cue sheet in the browser (the browser is brought up, the address is typed, and the page loads). It can be the very first step, without start_page.', inputSchema: obj({ item, what, say }, ['item']) };
const typeSnippetTool = { name: 'type_snippet', description: 'Recorded action: type a code item of the cue sheet, exactly as stored (line breaks and indentation included), wherever the keyboard cursor is now. Put the cursor in the right place first. No Return is added at the end.', inputSchema: obj({ item, what, say, until }, ['item']) };
// Offered with the terminal and the editor, where what is on the machine matters: called before the video starts, so that nothing shown is missing
const needsPrepare = (apps) => apps.includes('terminal') || apps.includes('editor');
const prepareTool = { name: 'prepare', description: 'Not recorded: nothing of it shows in the video. Call it before the video starts. Go through the whole narration or task and name everything that has to be here already. `files`: each file or folder that is listed, opened, read or run on camera (not one the video itself creates), with `mode` as the narration describes its permissions and made-up `content` that looks right, never a real key, token or password. What is not there is made as a stand-in in your Home; what is there keeps its contents. `commands`: each program that is typed. The answer says what is not available. Call it with empty lists if the video needs nothing. It can be called again later.', inputSchema: obj({
  files: { type: 'array', items: obj({ path: { ...str, description: 'e.g. ~/.config/app/settings.json or project/data.csv' }, content: str, mode: { ...str, description: 'e.g. 600 or 755' }, folder: { type: 'boolean' } }, ['path']) },
  commands: { type: 'array', items: str, description: 'e.g. ["git", "python3"]' },
}, ['files', 'commands']) };
// Record first (an action plan instead of a narration): nothing to copy words from, so movements are paced in seconds, and after each step of the
// plan the recorder says what it did and what appeared. That, with a screenshot, is all the script writer will know of the recording.
const stepDoneTool = { name: 'step_done', description: 'Call after each step of the plan, with its result fully on screen (wait for it first). Not recorded. A screenshot is taken now for the script writer: leave on screen what the narration should talk about.', inputSchema: obj({
  step: { ...num, description: 'The number of the plan step' },
  title: { ...str, description: 'A few words naming the step' },
  did: { ...str, description: 'What you really did, in order (it may differ from the plan)' },
  saw: { ...str, description: 'What appeared and is on screen now. Copy the important text word for word: command output, what claude answered, headings, the slide points shown' },
}, ['step', 'title', 'did', 'saw']) };
// with the chat (chat.js)
const replyTool = { name: 'reply', description: 'Write one short line to the person in the chat. Not recorded, not in the video.', inputSchema: obj({ text: str }, ['text']) };
const discardTool = { name: 'discard', description: 'Cut actions you already did out of the video, because the person wants that part skipped, changed or done again. It only cuts the film: what the actions did on the desktop stays, so put it back yourself where it matters.', inputSchema: obj({ from: { ...num, description: 'Id of the first action to cut' }, to: { ...num, description: 'Id of the last one (left out: up to the latest)' }, why: str }, ['from', 'why']) };
const startOverTool = { name: 'start_over', description: 'Only when the person asks to start over from the beginning: this recording is thrown away, and a new one begins on a fresh desktop.', inputSchema: obj({ why: str }, ['why']) };
const waitForPersonTool = { name: 'wait_for_person', description: 'When your work is done, or you cannot go on without an answer: writes your line in the chat and waits until the person writes. It may take many minutes; that costs nothing and is cut out of the video. Never use `wait` for this.', inputSchema: obj({ say: { ...str, description: 'One short line for them: what is done, or what you need to know. Leave it out when you go on waiting' } }) };
export const chatTools = (tools) => [...tools.slice(0, -1), replyTool, waitForPersonTool, discardTool, startOverTool, tools.at(-1)];
const PACED = ['move', 'scroll', 'type', 'drag']; const secs = { ...num, description: 'How long the movement takes, in seconds (1 to 8). Leave out for the usual pace' };
const paced = (t) => (PACED.includes(t.name) ? { ...t, inputSchema: { ...t.inputSchema, properties: { ...Object.fromEntries(Object.entries(t.inputSchema.properties).filter(([k]) => k !== 'until')), seconds: secs } } } : t);
export const recordFirstTools = (tools) => [...tools.slice(0, -1).map(paced), stepDoneTool, tools.at(-1)];
// the tools that can start the video
const STARTS = ['start_page', 'show_desktop', 'open_app', 'open_slides', 'open_link', 'open_file'];
export const toolsFor = (apps = [], slides = false, cues = [], windows = canPlaceWindows()) => {
  const base = windows ? TOOLS.map(windowDrag(apps)) : TOOLS;
  const extra = [...(windows ? [placeTool(apps)] : []), ...(needsPrepare(apps) ? [prepareTool] : []), ...(apps.length ? [openAppTool(apps)] : []), ...(apps.includes('editor') ? [openFileTool] : []), ...(cues.some((c) => c.kind === 'link') ? [openLinkTool] : []), ...(cues.some((c) => c.kind === 'code') ? [typeSnippetTool] : []), ...(slides ? [openSlidesTool] : [])];
  return extra.length ? [...base.slice(0, -1), ...extra, base.at(-1)] : base;
};

// Keys that would open the browser's file, printing or developer dialogs. In the terminal and the editor these keys and paths are ordinary, so they
// pass there (which window has the keyboard is asked of the screen itself: either may have been opened from the dock).
const BAD_KEYS = /^(ctrl\+(o|s|p|u|shift\+[ijc])|F12)$/i;
const LOCAL_PATH = /^\s*(file:|chrome:|chrome-[a-z]+:|view-source:|devtools:|\/|~\/)/i;

// how fast a snippet is typed, in milliseconds a key: brisk, and never so slow that a long one takes forever
const codeDelay = (text) => Math.max(18, Math.min(55, Math.round(9000 / Math.max(1, text.length))));
const FILE_NAME = /^[\w.][\w. +@-]*(\/[\w.][\w. +@-]*)*$/;

// pictures = the folder the step screenshots go to (record first only) · outline = the slide deck's, to say which point a key press reveals
export function createSession(desktop, take, emit, { profile = null, words: timed = [], apps = [], deck = null, cues = [], plan = [], pictures = null, outline = null, chat = null, onRestart = () => {} } = {}) {
  const state = { actions: [], result: null, opened: false, recording: false, used: new Set(), warned: false, prepared: false, standIns: [], steps: [], reported: 0, cut: new Set(), restart: null };
  const screen = screenWatch(desktop); const wrote = () => !!chat?.pending(); // the person wrote something the agent has not seen: nothing waits any longer
  let waits = 0; let alone = null; // which waits for the person still count (end() ends them) · since when nobody has written
  const stuck = { seconds: 0, times: 0 }; state.screen = screen.count;
  const slide = { n: 0, part: 0 }; // where the deck is
  const slidePoint = () => { const s = outline?.slides?.[slide.n]; if (!s) return ''; const point = slide.part ? s.points?.[slide.part - 1] : ''; return `slide ${slide.n + 1} “${s.title || 'untitled'}”${point ? `, now revealing “${point}”` : ''}`; };
  // a key pressed while the slides are on screen: what it changed on them (the keys of deck/presenter.js)
  const NEXT = /^(Right|Down|space|Next|Page_Down|Return)$/; const PREV = /^(Left|Up|Prior|Page_Up|BackSpace)$/;
  function turn(k) {
    const list = outline?.slides; if (!list?.length) return NEXT.test(k) || PREV.test(k) || k === 'Home' ? 'the slides' : '';
    const parts = (i) => list[i]?.points?.length ?? list[i]?.steps ?? 0;
    if (NEXT.test(k)) { if (slide.part < parts(slide.n)) slide.part++; else if (slide.n < list.length - 1) { slide.n++; slide.part = 0; } }
    else if (PREV.test(k)) { if (slide.part > 0) slide.part--; else if (slide.n > 0) { slide.n--; slide.part = parts(slide.n); } }
    else if (k === 'Home') { slide.n = 0; slide.part = 0; }
    else return '';
    return slidePoint();
  }
  const inOwnApp = async () => !!(await desktop.frontApp());
  const cueItem = (n, kind) => { const c = cues.find((x) => x.n === Number(n)); if (!c || c.kind !== kind) throw new Error(`There is no ${kind} item ${n} on the cue sheet.`); return c; };
  const text = (t) => [{ type: 'text', text: t }];
  const shot = async (t, fresh = false) => { // a picture only when it shows something new (screen.js)
    const picture = await screen.look(fresh);
    return picture ? [{ type: 'text', text: t }, { type: 'image', data: picture.toString('base64'), mimeType: 'image/jpeg' }] : text(`${t} No screen updates: it looks the same as in your last screenshot (the pointer, or a single character, does not count).`);
  };
  const roll = async () => { if (!state.recording) { await desktop.record(take); state.recording = true; emit({ type: 'log', text: 'Recording.' }); } };
  const byHand = { byHand: true }; // what is opened while filming is opened with the pointer, so the viewer sees where it comes from
  const NEW_TAB = 'chrome://newtab/';
  const ready = async (url) => {
    if (!state.opened) { await desktop.openBrowser(url, { profile, byHand: state.recording }); state.opened = true; }
    await roll();
  };
  const open = () => { if (!state.recording) throw new Error('Nothing is recording yet: call start_page first (or show_desktop).'); };
  // with a narration, each action names the words it goes with (Action Sync puts it there): they must be in the narration, in its order
  const flat = timed.flatMap((w) => keys(w.word).map((k) => ({ k, start: w.start, end: w.end }))); const spoken = flat.map((x) => x.k); let from = 0; let done = 0; // done = when the words of the last action are over
  const tie = (words) => String(words || '').replace(/\s+/g, ' ').trim();
  // -> { say, travel: quiet seconds before these words, time: seconds the movement should take (0: its usual pace) }
  // the recorder often leaves `until` out: the screen plan has it, at about the same words (its `say` may differ by a word or two)
  const planned = (p) => {
    let best = ''; let gap = 4;
    for (const c of plan) {
      const phrase = c.until ? keys(c.say) : []; const q = phrase.length ? findPhrase(spoken, phrase, Math.max(0, p - 3)) : -1;
      if (q >= 0 && Math.abs(q - p) < gap) { gap = Math.abs(q - p); best = c.until; }
    }
    return best;
  };
  // when the next planned thing starts (word index after p + a few): the pointer has to get there too, and that needs room
  const upNext = (p) => Math.min(...plan.map((c) => { const phrase = keys(c.say); const q = phrase.length ? findPhrase(spoken, phrase, p + 2) : -1; return q < 0 ? Infinity : q; })); // p + 2: not this one over again
  const cue = (words, given) => {
    const phrase = tie(words); if (!spoken.length || !phrase) return { say: '', travel: 0, time: 0 };
    const p = findPhrase(spoken, keys(phrase), from);
    if (p < 0) throw new Error(`Nothing was done: “${phrase}” is not in the narration at or after the previous action's words. Copy consecutive words from it.`);
    const last = tie(given) || planned(p); const tail = keys(last); const q = tail.length ? findPhrase(spoken, tail, p) : -1;
    if (tie(given) && tail.length && q < 0) throw new Error(`Nothing was done: “${last}” (until) is not in the narration at or after “${phrase}”. Copy consecutive words from it.`);
    const at = (i) => flat[Math.min(flat.length - 1, i)];
    const end = at(q < 0 ? p + keys(phrase).length - 1 : q + tail.length - 1).end; const travel = Math.max(0, at(p).start - done);
    // the movement ends early enough for the trip to the next one: it has to fit between these words and the next action's
    const next = upNext(p); const room = Number.isFinite(next) ? at(next).start - at(p).start - 1.2 : Infinity;
    from = p; done = end;
    return { say: phrase, travel, time: q < 0 ? 0 : Math.max(0.6, Math.min(20, room, end - at(p).start - 0.5)) };
  };
  const pace = (ms, lo, hi) => Math.round(Math.min(hi, Math.max(lo, ms)));
  const HALTS = ['type', 'snippet', 'trace', 'move', 'scroll', 'drag']; // what “stop & send” can stop half way
  // one recorded action: `lead` gets the pointer there, `doIt` is the action itself
  // shows = what it brings on the slides: such an action lasts until the slide has stopped moving, and the editor leaves it whole
  async function act(kind, label, detail, lead, doIt, words = '', wait = undefined, shows = '') { // wait = how long the screen may take to settle afterwards
    open();
    const id = state.actions.length + 1; const start = desktop.now();
    if (lead) await lead();
    await sleep(lead ? 90 : 0);
    const at = lead || kind !== 'move' ? desktop.now() : start;
    const halted = HALTS.includes(kind) ? await desktop.stoppable(doIt) : (await doIt(), false);
    if (shows) await desktop.slidesStill();
    state.actions.push({ id, kind, what: String(label || '').slice(0, 120), detail: halted ? `${detail} (stopped half way)`.trim() : detail, say: words, ...(shows ? { shows } : {}), start: +start.toFixed(3), at: +at.toFixed(3), end: +desktop.now().toFixed(3) });
    emit({ type: 'log', text: `action ${id} · ${kind} at ${at.toFixed(2)}s · ${label}` });
    if (words) stuck.times = 0;
    await desktop.settle({ ...wait, stop: wrote });
    return shot(halted ? `Action ${id} was stopped half way, because the person wrote.` : `Action ${id} recorded.`, halted);
  }

  // the browser is in front: the address goes in, and the page loads
  const goTo = (label, name, url, said = '') => act('link', label, name, () => desktop.key('ctrl+l'), async () => { await desktop.type(url, 60); await desktop.key('Return'); await sleep(500); }, said, { min: 1.5, max: 10 });

  const handlers = {
    async prepare({ files, commands }) {
      const r = makeStandIns(desktop.userHome, files); const absent = await missingCommands(commands, desktop.env);
      state.prepared = true; state.standIns.push(...r.made);
      if (r.made.length) emit({ type: 'log', text: `Stand-ins made (made-up contents): ${r.made.join(', ')}` });
      const missing = [...r.missing, ...absent.map((c) => `the program “${c}” is not installed`)];
      if (missing.length) emit({ type: 'log', text: `Not available on this desktop: ${missing.join('; ')}` });
      return text([r.made.length && `Made: ${r.made.join(', ')}`, r.there.length && `Already there: ${r.there.join(', ')}`,
        missing.length && `NOT available:\n- ${missing.join('\n- ')}\nInstall or make what you can. If the video cannot be right without it, call finish with \`blocked\` now rather than after recording.`,
        !missing.length && 'Everything named is here.'].filter(Boolean).join('\n'));
    },
    async start_page({ url, say: words }) {
      if (state.opened || await desktop.browserWindow()) throw new Error('The browser is already open: act in it instead. To go elsewhere, click the address bar and type.');
      if (!/^https?:\/\//i.test(String(url))) throw new Error('Only http(s) pages.');
      if (!state.recording) { await ready(url); return shot('The browser is open. Recording has started.'); }
      const said = cue(words).say; await act('app', 'the browser', 'Web browser', null, () => ready(NEW_TAB), said);
      return goTo('the page', new URL(String(url)).hostname, String(url));
    },
    async show_desktop() {
      if (state.recording) throw new Error('Already recording.');
      await roll(); return shot('Recording has started on the desktop.');
    },
    async open_app({ name, what: w, say: words }) {
      const app = String(name || '');
      if (app !== 'browser' && !apps.includes(app)) throw new Error(`There is no app “${app}” here. Apps: ${['browser', ...apps].join(', ')}.`);
      if (app === 'browser' && !(await desktop.browserWindow())) throw new Error('The browser is not open yet: call start_page.');
      const said = cue(words).say; await roll(); // an app can be the first thing the video shows
      const label = app === 'browser' ? '' : appOf(app).label;
      return act('app', w || label || 'the browser', label || 'Web browser', null, () => desktop.openApp(app, state.actions.length ? byHand : {}), said);
    },
    async open_slides({ what: w, say: words }) {
      if (!deck) throw new Error('No slides are wired to this recording.');
      const said = cue(words).say; await roll(); // the slides can be the first thing the video shows
      return act('app', w || 'the slides', 'slides', null, () => desktop.openSlides(deck, state.actions.length ? byHand : {}), said, undefined, slidePoint() || 'the slides');
    },
    async open_link({ item: n, what: w, say: words }) {
      const c = cueItem(n, 'link'); if (!/^https?:\/\/\S+$/i.test(c.url)) throw new Error(`Item ${n} is not an http(s) address.`);
      const said = cue(words).say; const label = w || `the ${c.name || 'link'}`;
      const first = !state.opened && !(await desktop.browserWindow()); // the browser starts with the page
      const bring = async () => { await desktop.openApp('browser'); await desktop.key('ctrl+l'); };
      const enter = async () => { await desktop.type(c.url, 60); await desktop.key('Return'); await sleep(500); };
      const load = { min: 1.5, max: 10 };
      if (!state.recording) {
        state.used.add(c.n); if (first) await ready(c.url); else { await bring(); await enter(); await desktop.settle(load); }
        return shot('The page is open. Recording has started.');
      }
      const away = first || !(await desktop.inFront('browser')); // the browser comes first, with the words, and the address goes in after it
      if (away) await act('app', 'the browser', 'Web browser', null, () => (first ? ready(NEW_TAB) : desktop.openApp('browser', byHand)), said);
      state.used.add(c.n);
      return goTo(label, c.name || c.url, c.url, away ? '' : said);
    },
    async open_file({ file, what: w, say: words }) {
      if (!apps.includes('editor')) throw new Error('There is no editor on this desktop.');
      const name = String(file || '').trim().replace(/^project\//, '');
      if (!FILE_NAME.test(name) || name.split('/').some((p) => p === '..')) throw new Error('Give a plain file name inside project/, e.g. cart.py or src/app.js.');
      const said = cue(words).say; await roll(); // the editor can be the first thing the video shows
      const target = path.join(projectDirOf(desktop.userHome), name); const by = state.actions.length ? byHand : {};
      const away = !(await desktop.inFront('editor'));
      if (away) await act('app', 'VS Code', 'VS Code', null, () => desktop.openApp('editor', by), said);
      return act('file', w || name, fs.existsSync(target) ? `open ${name} in VS Code, clicked in the Explorer` : `create ${name} in VS Code: New File in the Explorer, its name typed`, null, () => desktop.openFile(target, byHand), away ? '' : said);
    },
    async step_done({ step, title, did, saw }) {
      open(); if (!pictures) throw new Error('step_done is for recordings from a plan.');
      const n = state.steps.length + 1; fs.mkdirSync(pictures, { recursive: true }); fs.writeFileSync(path.join(pictures, `${n}.jpg`), await desktop.screenshot());
      const ids = state.actions.slice(state.reported).map((a) => a.id); state.reported = state.actions.length;
      const clean = (t, max) => String(t || '').trim().slice(0, max);
      stuck.times = 0;
      state.steps.push({ plan: Number(step) || n, title: clean(title, 120), did: clean(did, 1500), saw: clean(saw, 3000), picture: n, ids });
      emit({ type: 'log', text: `step ${step} done · ${clean(title, 120)} (${ids.length} actions)` });
      return text(`Noted (step ${step}, ${ids.length} actions since the last one). Go on with the next step.`);
    },
    async type_snippet({ item: n, what: w, say: words, until: last }) {
      const c = cueItem(n, 'code');
      if (LOCAL_PATH.test(c.text) && !(await inOwnApp())) throw new Error('Local files and browser-internal pages are not allowed.');
      const at = cue(words, last); const delay = at.time ? pace(at.time * PER_SECOND / c.text.length, 18, 280) : codeDelay(c.text);
      return act('snippet', w || `the code of item ${n}`, c.name, null, async () => { await desktop.type(c.text, delay); state.used.add(c.n); }, at.say);
    },
    async screenshot({ fresh }) { open(); return shot(`Screen now (${state.actions.length} actions so far).`, !!fresh); },
    async click({ x, y, what: w, button, double, say: words }) {
      const [sx, sy] = desktop.toScreen(x, y);
      const at = cue(words);
      const shows = deck && button !== 'right' && await desktop.windowOf(SLIDES_CLASS) ? turn('Right') : ''; // a click on a slide is its next point
      return act('click', w, button === 'right' ? 'right click' : double ? 'double click' : '', () => desktop.glide(sx, sy, at.travel), () => desktop.click(button === 'right' ? 3 : 1, double ? 2 : 1), at.say, undefined, shows);
    },
    async move({ x, y, to_x: tx, to_y: ty, what: w, say: words, until: last, seconds }) {
      const [sx, sy] = desktop.toScreen(x, y); const at = cue(words, last); if (seconds) at.time = Math.max(0.6, Math.min(8, Number(seconds)));
      if (tx == null && ty == null) return act('move', w, '', null, () => desktop.glide(sx, sy, at.time), at.say);
      const [ex, ey] = desktop.toScreen(tx ?? x, ty ?? y);
      return act('trace', w, '', () => desktop.glide(sx, sy, at.travel), () => desktop.trace(ex, ey, at.time || 2), at.say);
    },
    async drag({ x, y, window, grab, to_x: tx, to_y: ty, what: w, say: words, until: last, seconds }) {
      open(); if (![tx, ty].every(Number.isFinite)) throw new Error('Say where to let go: to_x and to_y.');
      const [ex, ey] = desktop.toScreen(tx, ty); let grip = null;
      if (window || grab) { if (!canPlaceWindows()) throw new Error('Windows cannot be moved here.'); if (!window || !GRABS.includes(grab)) throw new Error(`To move or resize a window give both: window, and grab (${GRABS.join(', ')}).`); }
      else if (![x, y].every(Number.isFinite)) throw new Error('Say where to press: x and y (or window and grab).');
      const at = cue(words, last); if (seconds) at.time = Math.max(0.6, Math.min(8, Number(seconds)));
      if (window) grip = await desktop.gripOf(window, grab);
      const [sx, sy] = grip ? [grip.x, grip.y] : desktop.toScreen(x, y);
      return act('drag', w, '', () => desktop.glide(sx, sy, at.travel), () => desktop.drag(ex, ey, at.time, grip), at.say);
    },
    async place_window({ window, where, width, what: w, say: words }) {
      open(); if (!canPlaceWindows()) throw new Error('Windows cannot be placed here.');
      if (!Object.hasOwn(PLACES, where)) throw new Error(`where is one of: ${Object.keys(PLACES).join(', ')}.`);
      await desktop.shownWindow(window); const said = cue(words).say; const part = Math.round(Math.max(30, Math.min(70, Number(width) || 50)));
      const label = window === 'browser' ? 'the browser' : appOf(window).label; const side = where === 'left' || where === 'right';
      return act('place', w || label, `${label} ${PLACES[where]}${side ? ` (${part}% of the screen)` : ''}`, null, () => desktop.placeWindow(window, where, part), said);
    },
    async type({ text: t, what: w, say: words, until: last, seconds }) {
      const s = String(t ?? ''); if (!s || /[\r\n]/.test(s)) throw new Error('Type a single line of text; press Return with `key`.');
      if (s.length > 500) throw new Error('At most 500 characters at a time.');
      if (LOCAL_PATH.test(s) && !(await inOwnApp())) throw new Error('Local files and browser-internal pages are not allowed.');
      const at = cue(words, last); if (seconds) at.time = Math.max(0.6, Math.min(8, Number(seconds))); const delay = at.time ? pace(at.time * PER_SECOND / s.length, 40, 440) : undefined;
      return act('type', w, s, null, () => desktop.type(s, delay), at.say);
    },
    async key({ keys: combo, what: w, say: words }) {
      const k = String(combo || '').trim(); if (!/^[A-Za-z0-9_]+(\+[A-Za-z0-9_]+)*$/.test(k) || (BAD_KEYS.test(k) && !(await inOwnApp()))) throw new Error('That key is not allowed.');
      const said = cue(words).say; const shows = deck && await desktop.windowOf(SLIDES_CLASS) ? turn(k) : '';
      return act('key', w, k, null, () => desktop.key(k), said, undefined, shows);
    },
    async scroll({ direction, amount, what: w, x, y, say: words, until: last, seconds }) {
      const [sx, sy] = desktop.toScreen(x ?? SHOT.w / 2, y ?? SHOT.h / 2);
      // the pointer only travels when it has to (it is up in the toolbar, or the call names a place), so a scroll reads as a scroll
      const away = desktop.pos[1] < 160 || x != null;
      const at = cue(words, last); if (seconds) at.time = Math.max(0.6, Math.min(8, Number(seconds)));
      return act('scroll', w, `${direction} ${Math.round(amount)}px`, away ? () => desktop.glide(sx, Math.max(sy, Math.round(SCREEN.h / 3)), at.travel) : null, () => desktop.scroll(direction, Math.max(110, Number(amount) || 500), at.time), at.say);
    },
    async wait({ seconds }) {
      open(); const max = Math.min(WAIT_MAX, STUCK - stuck.seconds, Math.max(1, Number(seconds) || WAIT_MAX));
      const r = await screen.change(max, wrote); const took = `${Math.round(r.seconds)} s`;
      if (r.stopped) return shot(`The wait ended after ${took}, because the person wrote.`);
      if (r.changed && !r.moving) { stuck.seconds = 0; return shot(`Something new is on the screen, and it stands still now (after ${took}).`); }
      stuck.seconds += r.seconds;
      const said = r.moving ? `After ${took} the screen is still moving.` : `Nothing changed in ${took}.`;
      const tell = (t) => (r.moving ? shot(t) : (screen.count.same++, text(t))); // nothing changed: said already
      if (stuck.seconds < STUCK - 1) return tell(said);
      const total = `You have waited ${Math.round(stuck.seconds / 60)} minutes for this.`; stuck.seconds = 0; stuck.times++;
      emit({ type: 'log', text: `Stuck: ${said} ${total}` });
      const real = r.moving ? 'If you can see real progress (text being added, a number going up), wait on. Otherwise: ' : '';
      return tell(`${said} ${total} ${real}${stuck.times < 2
        ? 'Try once more to get it going: reload the page, or stop the command with ctrl+c and run it again.'
        : `Trying again did not help either. Do not wait for it any longer: ${pictures ? 'leave this step out, say so in the next step_done, and go on with the plan' : 'leave it out (put its actions in `skip`) and go on'}. Only if the video makes no sense without it, call finish with \`blocked\`.`}`);
    },
    async reply({ text: t }) { if (!String(t || '').trim()) throw new Error('Write something.'); chat.reply(t, state.actions.length); return text('Sent. Go on.'); },
    async wait_for_person({ say: line }) {
      if (wrote()) return text('Your line was not sent: they had written already.'); // told below
      if (chat.finishing()) return text('The person pressed Finish: call finish now.');
      if (!chat.holding()) return text('The person did not ask you to stay. Decide yourself, and call finish when the task is done.');
      if (String(line || '').trim()) chat.reply(line, state.actions.length);
      const mine = waits; const t0 = Date.now(); alone ??= t0; stuck.seconds = 0; stuck.times = 0; chat.waiting(true);
      const left = () => AWAY - (Date.now() - alone) / 1000; const over = () => wrote() || !chat.holding() || mine !== waits || left() <= 0;
      try {
        while (!over()) { // without “stay aware” the screen is not even looked at
          if (!chat.aware() || Date.now() - t0 < AWARE_GAP * 1000) { await sleep(300); continue; }
          const r = await screen.change(Math.min(WAIT_MAX, left()), () => over() || !chat.aware());
          if (!r.stopped && r.changed) return shot('The person has not written, but the screen changed. If they should know something about it, say so in `say`. Then call wait_for_person again; do nothing else on the screen.');
        }
      } finally { chat.waiting(false); }
      if (wrote()) return text('They wrote.');
      if (left() <= 0) { chat.release(); emit({ type: 'log', text: `Nobody wrote for ${AWAY / 60} minutes: the recording is finished.` }); return text('Nobody has written for a long time: call finish now.'); }
      return text('You need not stay any longer: call finish now.');
    },
    async discard({ from: a, to: b, why }) {
      open(); const first = Number(a); const last = b == null ? state.actions.length : Number(b);
      const ids = state.actions.map((x) => x.id).filter((id) => id >= first && id <= last && !state.cut.has(id));
      if (!ids.length) throw new Error(`There are no such actions (the latest is ${state.actions.length}).`);
      ids.forEach((id) => state.cut.add(id));
      state.steps = state.steps.filter((s) => !s.ids.length || s.ids.some((id) => !state.cut.has(id))); // a step that is cut whole never happened
      // with a narration, its words are free again from the last action that stays
      from = 0; done = 0;
      for (const x of state.actions) { if (!x.say || state.cut.has(x.id)) continue; const p = findPhrase(spoken, keys(x.say), from); if (p >= 0) { from = p; done = flat[Math.min(flat.length - 1, p + keys(x.say).length - 1)].end; } }
      emit({ type: 'log', text: `cut from the video: action${ids.length > 1 ? 's' : ''} ${ids.join(', ')} · ${String(why || '').slice(0, 200)}` });
      return text(`Cut from the video: action${ids.length > 1 ? 's' : ''} ${ids.join(', ')}. What they did on the desktop is still there: put it back first if it would show or matter.`);
    },
    async start_over({ why }) {
      if (!chat.heard()) throw new Error('Only the person can ask for that.');
      state.restart = { why: String(why || '').slice(0, 300) }; onRestart();
      return text('A new recording is being started on a fresh desktop. You are done here: call nothing else.');
    },
    async finish({ title, actions, skip, blocked, asked: told }) {
      if (chat?.holding() && !(told && chat.heard())) throw new Error(`Not finished: the person wants you to stay. Call wait_for_person, with one short line saying ${blocked ? 'what stops you' : 'what is done'}. (Only if they told you in the chat to end the recording: call finish with asked: true.)`);
      if (!state.actions.length && (told || chat?.finishing())) { state.result = { title: '', skip: [], blocked: '', empty: true }; return text('Nothing was recorded. You are done: reply with one short sentence.'); }
      if (!blocked && !state.actions.length) throw new Error('No action was recorded yet: do the task first.');
      if (!blocked && !state.warned) { // said once: the narration may really stop short of an item
        const missed = cues.filter((c) => !state.used.has(c.n)).map((c) => `item ${c.n} (${c.kind} ${c.name}) was not ${c.kind === 'link' ? 'opened' : 'typed'}`);
        const wrong = cues.filter((c) => c.kind === 'code' && state.used.has(c.n)).flatMap((c) => {
          const f = path.join(projectDirOf(desktop.userHome), c.name); if (!FILE_NAME.test(c.name) || c.name.split('/').includes('..') || !fs.existsSync(f) || !fs.statSync(f).isFile()) return [];
          return fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n').includes(c.text) ? [] : [`project/${c.name} does not hold item ${c.n} exactly (not saved yet, or typed in the wrong place)`];
        });
        if (missed.length + wrong.length) { state.warned = true; throw new Error(`Not finished yet:\n- ${[...missed, ...wrong].join('\n- ')}\nPut it right (skip the actions that were mistakes), then call finish again. If the narration never gets to an item, just call finish again.`); }
      }
      const out = [...new Set([...(Array.isArray(skip) ? skip.map(Number) : []), ...state.cut])];
      if (!blocked && state.actions.every((a) => out.includes(a.id))) throw new Error('Nothing would be left in the video: every action is cut. Do the task first, or call finish with `blocked`.');
      if (!blocked && pictures) {
        if (!state.steps.length) throw new Error('No step was reported: call step_done after each step of the plan (the script writer knows only what it says), then finish.');
        const rest = state.actions.slice(state.reported).filter((a) => !out.includes(a.id)).map((a) => a.id); // done after the last report: part of that step
        state.steps.at(-1).ids.push(...rest); state.reported = state.actions.length;
      }
      if (!blocked && spoken.length) {
        for (const x of Array.isArray(actions) ? actions : []) { const a = state.actions.find((q) => q.id === Number(x?.id)); if (a) a.say = tie(x.say); }
        let at = 0; let tied = 0;
        for (const a of state.actions) {
          if (!a.say || out.includes(a.id)) continue;
          const p = findPhrase(spoken, keys(a.say), at);
          if (p < 0) throw new Error(`Action ${a.id}: “${a.say}” is not in the narration after the words of the action before it. Call finish again with actions:[{id:${a.id}, say:…}].`);
          at = p; tied++;
        }
        if (!tied) throw new Error('No action says which words of the narration it goes with: call finish again with actions:[{id, say}] for each action the narration talks about.');
      }
      state.result = { title: String(title || '').slice(0, 80), skip: out, blocked: String(blocked || '') };
      return text('Saved. You are done: reply with one short sentence.');
    },
  };

  const DOING = { prepare: 'Preparing files', start_page: 'Opening the browser', show_desktop: 'Starting to record', step_done: 'Noting the step', wait_for_person: 'Waiting for you', finish: 'Finishing', screenshot: 'Looking at the screen' };
  // The agent may ask for several things in one reply (type, then Return). When the person writes during one of them, the rest of that reply was
  // asked for before it could know: it is not done. asked = the calls not begun yet, from the agent's own event stream (watchCalls), in order
  const asked = []; let current = null; let stale = null; // the reply the running call belongs to · the reply whose other calls no longer count
  const watchCalls = (e) => {
    if (e.type === 'tool' && String(e.name).startsWith('mcp__desktop__')) asked.push({ id: e.id, msg: e.msg, name: e.name.slice(14) });
    else if (e.type === 'tool_result') { const i = asked.findIndex((a) => a.id === e.id); if (i >= 0) asked.splice(i, 1); } // answered without reaching us
  };
  const replyOf = async (name) => { // its event can be a moment behind the call itself
    const find = () => asked.findIndex((a) => a.name === name); for (let n = 0; stale && find() < 0 && n < 10; n++) await sleep(50);
    const i = find(); return i < 0 ? null : asked.splice(i, 1)[0].msg;
  };
  let chain = Promise.resolve(); // one thing at a time, even if the model asks for two at once
  const call = (name, args) => {
    const next = chain.then(async () => {
      if (!handlers[name] || (!chat && ['reply', 'wait_for_person', 'discard', 'start_over'].includes(name))) throw new Error(`Unknown tool ${name}`);
      if (state.restart) throw new Error('A new recording is being started: you are done here.');
      if (state.result && name !== 'finish') throw new Error('The recording is finished.');
      if (needsPrepare(apps) && !state.prepared && STARTS.includes(name)) throw new Error('Nothing was done. First call prepare (not recorded) with the files and programs the video needs; with empty lists if it needs none.');
      if (!chat) return handlers[name](args || {});
      current = await replyOf(name);
      if (stale && current === stale) throw new Error('Not done: you asked for this before you saw what the person wrote. Do it now only if it still fits.');
      const told = () => { if (!wrote()) return ''; stale = current; alone = null; return `The person wrote to you:\n${chat.take(state.actions.length)}`; };
      if (name === 'finish' && wrote()) return text(`Not finished yet. ${told()}\nDo that first, then call finish.`);
      chat.doing(name === 'wait' ? 'Waiting for the screen to change' : name === 'reply' ? 'Thinking' : String(args?.what || DOING[name] || name.replace(/_/g, ' ')).slice(0, 120));
      try { const r = await handlers[name](args || {}); if (state.result) chat.close(); const add = told(); return add ? [...r, { type: 'text', text: add }] : r; }
      catch (e) { const add = told(); throw add ? new Error(`${e.message}\n\n${add}`) : e; }
      finally { chat.doing('Thinking'); }
    });
    chain = next.catch(() => {}); return next;
  };
  return { state, call, watchCalls, idle: () => chain, end: () => { waits++; } }; // end = the agent is gone: nobody is waited for on its behalf
}
