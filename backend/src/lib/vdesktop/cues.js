// The cue sheet: what a narration names but never reads out. The Screencast Scripting Agent hands it in beside the script, and the Virtual Desktop
// Agent opens each link and types each snippet exactly as it stands here. Plain text on purpose: it sits in a Variable, to be read, corrected or
// written by hand.
//
//   ### 1 · link · Claude docs
//   say: "I'm gonna open the Claude docs link."
//   https://code.claude.com/docs
//
//   ### 2 · code · cart.py
//   say: "then we add up each price"
//   ```
//   total = sum(item.price for item in cart)
//   ```
//
// code · <file name> goes into that file in the editor; code · terminal is a command; any other name says what field it is typed into.
//
// Between them stand the shots: what is on screen while a phrase is spoken. `say` = the words where it starts, `until` = the last words of the
// movement (not of the sentence). Links and code may carry an `until` too.
//   ### shot
//   say: "let's scroll down to the pricing"
//   until: "the pricing table"
//   do: scroll to the pricing table
import { keys, findPhrase } from './actions.js';

export const NO_CUES = 'No links or code in this script.';
export const MAX_CODE = 4000; // one snippet: more than this is not something a viewer watches being typed
const CODE_IN_SCRIPT = 30; // a line of code this long found in the spoken text was read out

const quoted = (key, v) => (v ? [`${key}: "${String(v).replace(/"/g, "'")}"`] : []);
export const MAX_IDLE = 25; // spoken words with nothing happening on screen, at most (the writer is asked to stay under about 15)

// -> the sheet's text. cues = [{ kind: 'link'|'code', name, say, until?, url | text } | { kind: 'shot', say, until, do }]
export function formatCues(cues) {
  let n = 0; // links and code are numbered (the recorder opens and types them by number); shots are not
  return cues.map((c) => {
    if (c.kind === 'shot') return ['### shot', ...quoted('say', c.say), ...quoted('until', c.until), `do: ${c.do}`].join('\n');
    const head = `### ${++n} · ${c.kind} · ${c.name}`.trimEnd();
    const lines = [head, ...quoted('say', c.say), ...quoted('until', c.until)];
    if (c.kind === 'link') return [...lines, c.url].join('\n');
    const fence = '`'.repeat(Math.max(3, ...[...String(c.text).matchAll(/`+/g)].map((m) => m[0].length + 1)));
    return [...lines, fence, c.text, fence].join('\n');
  }).join('\n\n');
}

const HEAD = /^#{2,4}\s*(?:\d+\s*[·.|:)-]\s*)?(link|code|shot)\b\s*(?:[·|:-]\s*)?(.*)$/i;
const SAY = /^(?:say|at):\s*(.*?)\s*$/i;
const UNTIL = /^until:\s*(.*?)\s*$/i;
const DO = /^do:\s*(.*?)\s*$/i;
const unquote = (s) => s.replace(/^["“]|["”]$/g, '');
// -> the whole sheet in the order it is written: links and code [{ n, kind, name, say, until?, url | text }] and shots [{ kind: 'shot', say, until, do }]
export function parsePlan(sheet) {
  const out = []; let cue = null; let fence = ''; let code = []; let n = 0;
  const close = () => {
    if (cue?.kind === 'shot') { if (cue.say && cue.do) out.push(cue); } else if (cue && (cue.kind === 'link' ? cue.url : cue.text)) out.push({ n: ++n, ...cue });
    cue = null;
  };
  for (const line of String(sheet || '').replace(/\r\n?/g, '\n').split('\n')) {
    if (fence) { // inside a snippet every line is code, headings included
      if (line.trimEnd() === fence) { fence = ''; cue.text = code.join('\n'); code = []; } else code.push(line);
      continue;
    }
    const head = line.match(HEAD);
    if (head) { close(); cue = { kind: head[1].toLowerCase(), name: head[2].trim(), say: '' }; continue; }
    if (!cue) continue;
    const until = line.match(UNTIL); if (until && !cue.until) { cue.until = unquote(until[1]); continue; }
    if (cue.kind === 'shot') { const say = line.match(SAY); const what = line.match(DO); if (say && !cue.say) cue.say = unquote(say[1]); else if (what && !cue.do) cue.do = what[1]; continue; }
    const say = line.match(SAY); const open = line.match(/^(`{3,})[\w+-]*\s*$/);
    if (say && !cue.say) cue.say = unquote(say[1]);
    else if (cue.kind === 'code' && open && cue.text === undefined) fence = open[1];
    else if (cue.kind === 'link' && !cue.url) cue.url = line.match(/https?:\/\/\S+/)?.[0];
  }
  if (fence && cue) cue.text = code.join('\n'); // a fence left open: the rest is the snippet
  close();
  return out;
}
// only what is opened or typed exactly
export const parseCues = (sheet) => parsePlan(sheet).filter((c) => c.kind !== 'shot');

// a web address as text: never to be read out by a voice. (Names such as “Node.js” or an e-mail address are not addresses.)
export const RAW_ADDRESS = /\bhttps?:\/\/\S+|\bwww\.[a-z0-9-]+\.\S+|(?<![@\w.-])(?:[a-z0-9-]+\.)+(?:com|org|net|io|ai|dev|edu|gov|app)\/\S*|(?<![@\w.-])(?:[a-z0-9-]+\.)+(?:com|org|edu|gov)\b|\b[a-z0-9-]+ dot (?:com|org|net|io|dev|edu|gov)\b/i;

// the addresses the person themselves put in their material: allowed as links without the agent having read them (a page behind a login)
export const addressesIn = (text) => (String(text || '').match(/https?:\/\/[^\s<>"'`)\]]+|(?<![@\w./-])(?:[a-z0-9-]+\.)+(?:com|org|net|io|ai|dev|edu|gov|app)(?:\/[^\s<>"'`)\]]*)?/gi) || [])
  .map((u) => u.replace(/[.,;:!?]+$/, '')).map((u) => (/^https?:/i.test(u) ? u : `https://${u}`));

const one = (x) => String(x || '').replace(/\s+/g, ' ').trim();
const isWeb = (u) => { try { return /^https?:$/.test(new URL(u).protocol) && !/\s/.test(u); } catch { return false; } };
// checks what the agent handed in against its script -> { cues, problems }. known(url) = a page it read, or an address the person gave it
export function checkCues(script, raw, known) {
  const problems = []; const spoken = keys(script); let from = 0; let covered = 0; // covered = the script words up to which something happens
  const idle = (to) => { if (to - covered > MAX_IDLE) problems.push(`Nothing happens on screen for ${to - covered} words, from “…${spoken.slice(covered, covered + 8).join(' ')}…”: add shots there (or shorten that stretch).`); };
  const cues = (Array.isArray(raw) ? raw : []).map((c, i) => {
    const cue = { kind: ['link', 'shot'].includes(c?.kind) ? c.kind : 'code', name: one(c?.name), say: one(c?.say), until: one(c?.until), do: one(c?.do) };
    const label = `Cue ${i + 1} (${cue.kind}${cue.name ? ` “${cue.name}”` : ''})`;
    if (!cue.name && cue.kind !== 'shot') problems.push(`${label} has no name.`);
    const phrase = keys(cue.say);
    const at = phrase.length ? findPhrase(spoken, phrase, from) : -1;
    let end = -1;
    if (at < 0) problems.push(`${label}: its “say” must be words copied from the script, at or after the previous cue's words.`);
    else {
      from = at; end = at + phrase.length;
      if (cue.until) {
        const last = keys(cue.until); const to = last.length ? findPhrase(spoken, last, at) : -1;
        if (to < 0) problems.push(`${label}: its “until” must be words copied from the script, at or after its “say”.`); else end = Math.max(end, to + last.length);
      }
      idle(at); covered = Math.max(covered, end);
    }
    if (cue.kind === 'shot') {
      delete cue.name;
      if (!cue.until) problems.push(`${label} has no “until”: the last words of the movement.`);
      if (!cue.do) problems.push(`${label} has no “do”: what happens on screen.`);
      return cue;
    }
    delete cue.do; if (!cue.until) delete cue.until;
    if (cue.kind === 'link') {
      cue.url = String(c?.url || '').trim();
      if (!isWeb(cue.url)) problems.push(`${label} needs a full http(s) address in “url”.`);
      else if (!known(cue.url)) problems.push(`${label}: ${cue.url} is not a page you read with WebFetch or an address the user gave. Read it first, so it is known to exist.`);
    } else {
      cue.text = String(c?.text || '').replace(/\r\n?/g, '\n').replace(/\n+$/, '');
      if (!cue.text.trim()) problems.push(`${label} has no “text” to type.`);
      else if (cue.text.length > MAX_CODE) problems.push(`${label} is too long (${cue.text.length} characters): split it into smaller snippets, each with its own sentence.`);
      const read = cue.text.split('\n').map((l) => l.trim()).find((l) => l.length >= CODE_IN_SCRIPT && script.includes(l));
      if (read) problems.push(`${label}: the script reads the code out (“${read.slice(0, 50)}”). Say what it does in plain words instead.`);
    }
    return cue;
  });
  idle(spoken.length);
  return { cues, problems };
}
