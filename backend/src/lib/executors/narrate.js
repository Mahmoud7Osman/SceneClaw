// Screencast Scripting Agent, record-first: the screen is already recorded (the Virtual Desktop Agent's log on its “recorded actions” input), and
// the voiceover is written from what really happened. The agent reads the log, LOOKS at the screenshots of the outcomes it talks about, and hands in
// the script with, for each action the viewer should see at a moment, the words it happens at (and for a movement, the words it ends with). The
// app turns those into the timed action list Action Sync cuts the picture by.
//   inputs   recorded actions (the log: what was done, what came of it, the facts checked with their pages) · Prompt / Context / Skill nodes. No draft.
//   outputs  script (a text Variable, for the voice) · the timed action list (on the “screen plan” port, for Action Sync's Actions)
import fs from 'node:fs';
import path from 'node:path';
import { projectDir } from '../storage.js';
import { safeJoin } from '../fsx.js';
import { skillBlocks } from '../context.js';
import { nodeTitle } from '../graph.js';
import { runClaude } from '../claude.js';
import { serveMcp } from '../vdesktop/mcp.js';
import { keys, findPhrase, spokenWords, actionLine } from '../vdesktop/actions.js';
import { addressesIn, RAW_ADDRESS } from '../vdesktop/cues.js';
import { parseLog, MOVEMENTS } from '../vdesktop/recorded.js';
import { run } from '../vdesktop/desktop.js';
import { pageKey, factReport, FILLER } from './screencast.js';

const MAX_STILL = 75;    // most words between two anchored actions: the screen does not change on its own meanwhile
const WORDS_PER_SECOND = 3.2; // of a voice without its pauses, measured on Fish Audio (rather too fast than too slow: a slower voice only leaves more time)
const PER_LOOK = 6;
const str = { type: 'string' }; const nums = { type: 'array', items: { type: 'number' } };
const TOOLS = [
  { name: 'view_step', description: `Look at the screen as it was when a step of the recording ended (at most ${PER_LOOK} steps per call).`, inputSchema: { type: 'object', properties: { steps: nums }, required: ['steps'], additionalProperties: false } },
  { name: 'view_frame', description: `Look at the video at given seconds, for what a step's picture does not show: a slide as one point appears, an output that scrolled away, a moment in between (at most ${PER_LOOK} per call).`, inputSchema: { type: 'object', properties: { seconds: nums }, required: ['seconds'], additionalProperties: false } },
  { name: 'submit_script', description: 'Hand in the finished voiceover, the words each action happens at, and the check of the claims.', inputSchema: { type: 'object', properties: {
    script: { type: 'string', description: 'The whole voiceover (with any delay tags the instructions ask for): spoken words only' },
    anchors: { type: 'array', description: 'In the order of the recording', items: { type: 'object', properties: {
      action: { type: 'number', description: 'The number in [ ] in the log' },
      say: { type: 'string', description: '3 to 6 consecutive words copied exactly from the script: the action happens as the first of them is said' },
      until: { type: 'string', description: 'For a movement (trace, scroll, typing) only: the last words during which it is still moving, copied exactly' },
    }, required: ['action', 'say'], additionalProperties: false } },
    checks: { type: 'array', description: 'One entry per factual claim', items: { type: 'object', properties: { claim: str, verdict: { type: 'string', enum: ['confirmed', 'changed', 'removed'] }, source: { type: 'string', description: 'A page read (now or before the recording), or “screen” for what the recording itself shows' }, note: str }, required: ['claim', 'verdict'], additionalProperties: false } },
    min_words: { type: 'number', description: 'The least words the instructions ask for (only if they give a length)' },
    max_words: { type: 'number', description: 'The most words they allow (only if they give a length)' },
  }, required: ['script', 'anchors', 'checks'], additionalProperties: false } },
];

const one = (x) => String(x || '').replace(/\s+/g, ' ').trim();
const pauses = (script) => [...String(script).matchAll(/<\s*delay\s+(\d+(?:\.\d+)?)\s*(s|m)\s*>/gi)].reduce((n, m) => n + Number(m[1]) * (m[2] === 'm' ? 60 : 1), 0);

// the anchors against the script and the log -> { list: the timed action list, problems, short: steps with too few words for what moves in them }
export function checkAnchors(script, anchors, log) {
  const problems = []; const spoken = keys(script); const byId = new Map(log.actions.map((a) => [a.id, a]));
  const at = new Map(); let from = 0; let last = 0;
  for (const x of Array.isArray(anchors) ? anchors : []) {
    const a = byId.get(Number(x?.action)); if (!a) { problems.push(`There is no action [${x?.action}] in the log.`); continue; }
    if (a.id <= last) { problems.push(`Anchor of [${a.id}] is out of order: give them in the order of the recording, one per action.`); continue; }
    const phrase = keys(x.say); const p = phrase.length ? findPhrase(spoken, phrase, from) : -1;
    if (p < 0) { problems.push(`[${a.id}]: “${one(x.say)}” is not in the script after the words of the action before it.`); continue; }
    const tail = keys(x.until); const q = tail.length ? findPhrase(spoken, tail, p) : -1;
    if (tail.length && q < 0) problems.push(`[${a.id}]: its until “${one(x.until)}” is not in the script after its say.`);
    last = a.id; from = p + 1;
    at.set(a.id, { p, say: one(x.say), until: q >= 0 && MOVEMENTS.includes(a.kind) ? one(x.until) : '' });
  }
  const reveals = log.actions.filter((a) => a.text.includes('→ slide') && !at.has(a.id));
  if (reveals.length) problems.push(`These reveal something on a slide, so each needs its words: ${reveals.map((a) => `[${a.id}]`).join(' ')}.`);
  const unanchored = log.steps.filter((s) => s.ids.length && !s.ids.some((i) => at.has(i)));
  if (unanchored.length) problems.push(`No action of step ${unanchored.map((s) => s.n).join(', ')} has words: anchor at least what the viewer should see first there.`);
  // nothing just pops up: what is opened is announced, at the moment the pointer sets off for it
  const unsaid = log.actions.filter((a) => /^(open|create)\s/i.test(a.text) && !at.has(a.id));
  if (unsaid.length) problems.push(`These open something in front of the viewer, so say so as it happens (“Let's open VS Code”, “back to the slide”, “I'll make a new file”) and anchor it there: ${unsaid.map((a) => `[${a.id}] ${a.text.slice(0, 40)}`).join(' · ')}.`);
  // where the words run far beyond what happens on screen
  const marks = [...at.values()].map((v) => v.p).concat(spoken.length);
  marks.forEach((p, i) => { const prev = i ? marks[i - 1] : 0; if (p - prev > MAX_STILL) problems.push(`${p - prev} words pass with nothing happening on screen, from “…${spoken.slice(prev, prev + 8).join(' ')}…”. Anchor an action inside them, or shorten them.`); });
  // steps whose actions need more time than their words give
  const short = [];
  const firstWord = log.steps.map((s) => Math.min(...s.ids.filter((i) => at.has(i)).map((i) => at.get(i).p), Infinity));
  log.steps.forEach((s, i) => {
    if (!Number.isFinite(firstWord[i])) return;
    const next = firstWord.slice(i + 1).find(Number.isFinite) ?? spoken.length;
    const busy = s.ids.map((id) => byId.get(id)).filter(Boolean).reduce((n, a) => n + Math.max(0.4, a.end - a.at) + 0.4, 0);
    const need = Math.round(busy * 1.6);
    if (next - firstWord[i] < need) short.push(`step ${s.n} has ${next - firstWord[i]} words for about ${Math.round(busy)}s of actions (give it at least ${need})`);
  });
  const silent = log.actions.filter((a) => a.kind === 'type' && /[\p{L}\p{N}]{2}/u.test(a.text) && !at.has(a.id));
  if (silent.length) short.push(`these are typed with nothing said about them: ${silent.map((a) => `[${a.id}]`).join(' ')} (say in plain words what each line is for while it is typed; only a very tight word limit is a reason to cover several with one sentence)`);
  // a slide's animation and an app opening are always shown to their end: the next thing needs that much speech after its words began (delays
  // count), or it comes late
  const said = [0]; for (const part of String(script).split(/(<[^>]*>)/)) { if (part.startsWith('<')) said[said.length - 1] += pauses(part); else for (const _ of keys(part)) said.push(said[said.length - 1] + 1 / WORDS_PER_SECOND); }
  const tied = log.actions.filter((a) => at.has(a.id));
  tied.forEach((a, i) => {
    const next = tied[i + 1]; const opening = /^(open|create)\s/i.test(a.text); if (!next || !(opening || a.text.includes('→ slide'))) return;
    const between = log.actions.filter((x) => x.id > a.id && x.id < next.id).length * 0.4; // a Return or two that no words name
    const missing = Math.min(a.end - a.at, 6) + between - (said[at.get(next.id).p] - said[at.get(a.id).p]);
    if (missing > 0.2) short.push(`[${a.id}] is still ${opening ? 'opening' : 'appearing on the slide'} when the words of [${next.id}] come: put about ${Math.ceil(missing * WORDS_PER_SECOND)} more words between them`);
  });
  const list = log.actions.map((a) => actionLine({ at: a.at, end: a.end, text: a.text, say: at.get(a.id)?.say, until: at.get(a.id)?.until })).join('\n');
  return { list, anchored: at.size, problems, short };
}

// words as a person counts them: delay tags are not words
export const wordCount = (script) => String(script).replace(/<[^>]*>/g, ' ').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

export async function narrateRecording({ projectId, meta, emit, signal }, { safe, tool, node, own, done, model, effort, project }) {
  const cwd = projectDir(projectId);
  const log = parseLog(done);
  if (!log.actions.length || !log.steps.length) throw new Error('The “recorded actions” input holds no recording log: wire the Variable the Virtual Desktop Agent outputs on “actions” after recording from an action plan.');
  const video = safeJoin(cwd, log.video); if (!fs.existsSync(video)) throw new Error(`The recording “${log.video}” is not in the project's files.`);
  const pictures = log.pictures ? safeJoin(cwd, log.pictures) : null;
  meta.label = `screencast script (from the recording) · ${nodeTitle(node)}`;
  const skills = skillBlocks(project, (own.skills || []).map((r) => [r, false]));
  const system = [tool.recordedPrompt, skills.length && `## Your skill: these are additional instructions, follow them\n${skills.join('\n\n')}`].filter(Boolean).join('\n\n');
  const prompt = [
    own.prompt && `## Instructions\n${own.prompt}`,
    own.context && `## Material to work from\n${own.context}`,
    own.links.length && `## Links\n${own.links.join('\n')}`,
    `## The recording log\nThe video is ${Math.round(log.seconds)} seconds long before it is fitted to your speech.\n\n${done.replace(/^pictures:.*$/m, '')}`,
  ].filter(Boolean).join('\n\n');
  emit({ type: 'prompt', open: true, text: `----- task -----\n${prompt}` });

  const fetching = new Map(); const read = new Set();
  const given = new Set(addressesIn([own.prompt, own.context, done, ...own.links].join('\n')).map(pageKey)); // the log carries the facts checked before recording
  const onEvent = (e) => {
    if (e.type === 'tool' && e.name === 'WebFetch') fetching.set(e.id, e.input?.url);
    if (e.type === 'tool_result' && e.ok && fetching.has(e.id) && !/^REDIRECT DETECTED/i.test(String(e.full || e.preview || ''))) read.add(pageKey(fetching.get(e.id)));
    emit(e);
  };

  const image = (buf) => ({ type: 'image', data: buf.toString('base64'), mimeType: 'image/jpeg' });
  const looked = new Set();
  let accepted = null; let refused = ''; let warned = false;
  const limits = { min: 0, max: 0 }; // the length the instructions ask for, as the agent declared it
  const call = async (name, args) => {
    if (name === 'view_step') {
      const wanted = (Array.isArray(args?.steps) ? args.steps : []).map(Number).slice(0, PER_LOOK); const out = [];
      for (const n of wanted) {
        const s = log.steps.find((x) => x.n === n); const file = s?.picture && pictures ? path.join(pictures, `${Math.floor(s.picture)}.jpg`) : null;
        if (!file || !fs.existsSync(file)) { out.push({ type: 'text', text: `Step ${n} has no picture.` }); continue; }
        looked.add(n); out.push({ type: 'text', text: `Step ${n} · ${s.title}` }, image(fs.readFileSync(file)));
      }
      emit({ type: 'log', text: `Looked at the screenshots of steps ${wanted.join(', ')}.` });
      return out.length ? out : [{ type: 'text', text: 'Name the steps.' }];
    }
    if (name === 'view_frame') {
      const out = [];
      for (const t of (Array.isArray(args?.seconds) ? args.seconds : []).map(Number).filter(Number.isFinite).slice(0, PER_LOOK)) {
        const { stdout } = await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-ss', String(Math.max(0, Math.min(log.seconds - 0.05, t))), '-i', video, '-frames:v', '1', '-vf', 'scale=1280:-2', '-q:v', '4', '-f', 'mjpeg', 'pipe:1']);
        out.push({ type: 'text', text: `At ${t}s:` }, image(stdout));
      }
      return out.length ? out : [{ type: 'text', text: 'Give the seconds.' }];
    }
    if (name !== 'submit_script') throw new Error(`Unknown tool ${name}`);
    if (accepted) throw new Error('A script was already accepted: reply with one line.');
    const script = String(args?.script || '').trim();
    const checks = (Array.isArray(args?.checks) ? args.checks : []).map((c) => ({ claim: one(c?.claim), verdict: ['confirmed', 'changed', 'removed'].includes(c?.verdict) ? c.verdict : 'confirmed', source: one(c?.source), note: one(c?.note) })).filter((c) => c.claim);
    const problems = [];
    if (spokenWords(script).length < 5) problems.push('The script is missing.');
    limits.min = Number(args?.min_words) || limits.min; limits.max = Number(args?.max_words) || limits.max;
    const length = wordCount(script);
    if (limits.max && length > limits.max) problems.push(`The script has ${length} words and at most ${limits.max} are allowed: shorten it by at least ${length - limits.max} words (say less about each thing; keep every anchor's words).`);
    if (limits.min && length < limits.min) problems.push(`The script has ${length} words and at least ${limits.min} are asked for.`);
    const filler = script.match(FILLER); if (filler) problems.push(`The script has a filler sound (“${filler[0]}”): take out every hesitation.`);
    const address = script.match(RAW_ADDRESS); if (address) problems.push(`The script reads out a web address (“${address[0].slice(0, 60)}”): name the page instead.`);
    if (looked.size === 0) problems.push('You have not looked at any screenshot: view the steps whose outcome you talk about first.');
    const unread = checks.filter((c) => c.verdict !== 'removed' && !/^screen\b/i.test(c.source) && !read.has(pageKey(c.source)) && !given.has(pageKey(c.source)));
    if (!checks.length) problems.push('List a check for the claims in the script.');
    else if (unread.length) problems.push(`These claims name no page that was read, and are not marked “screen”:\n${unread.map((c) => `- ${c.claim} → ${c.source || '(no source)'}`).join('\n')}`);
    const fitted = checkAnchors(script, args?.anchors, log); problems.push(...fitted.problems);
    if (!problems.length && fitted.short.length && !warned) { warned = true; problems.push(`The picture would have to be hurried or jump here:\n- ${fitted.short.join('\n- ')}\nAdd words about what is on screen there, then hand in again (if a step really needs no more, hand in as it is).`); }
    if (problems.length) { refused = problems.join('\n'); emit({ type: 'log', text: `Script refused: ${refused}` }); throw new Error(`Not accepted.\n${refused}`); }
    accepted = { script, checks, list: fitted.list, anchored: fitted.anchored };
    const words = wordCount(script);
    return [{ type: 'text', text: `Accepted: ${words} words, about ${Math.round(words / WORDS_PER_SECOND + pauses(script))}s spoken. Reply with one short line.` }];
  };

  const server = await serveMcp({ tools: TOOLS, call });
  let failure = null;
  try {
    const agent = { cwd, addDirs: [], system, model, effort, signal, onEvent, mcpServers: { screencast: server.config }, allowedTools: ['WebSearch', 'WebFetch', ...TOOLS.map((t) => `mcp__screencast__${t.name}`)] };
    let sessionId = null;
    emit({ type: 'phase', phase: 'reading the recording and writing' });
    try { await runClaude({ ...agent, prompt, maxTurns: tool.maxTurns || 80, onSession: (s) => { sessionId = s; } }); } catch (e) { if (signal?.aborted) throw e; failure = e; }
    if (!accepted && sessionId) {
      emit({ type: 'log', text: 'No script was handed in: asking for it.' });
      try { await runClaude({ ...agent, resume: sessionId, prompt: 'Finish and call submit_script now.', maxTurns: 20 }); } catch (e) { if (signal?.aborted) throw e; failure = e; }
    }
  } finally { await server.close(); }
  if (signal?.aborted) throw new Error('cancelled');
  if (!accepted) throw new Error(failure?.message || (refused ? `No script was accepted: ${refused}` : 'The agent ended without handing in a script.'));

  const report = factReport(nodeTitle(node), accepted.checks, read.size);
  const scriptFile = `outputs/${safe}-screencast-${meta.id}.txt`; const reportFile = `outputs/${safe}-factcheck-${meta.id}.md`; const cuesFile = `outputs/${safe}-timed-actions-${meta.id}.txt`;
  fs.mkdirSync(path.join(cwd, 'outputs'), { recursive: true });
  for (const [file, text] of [[scriptFile, accepted.script], [reportFile, report], [cuesFile, accepted.list]]) { fs.writeFileSync(path.join(cwd, file), text); emit({ type: 'file', path: file, action: 'Output' }); }
  emit({ type: 'text', text: [accepted.script, accepted.list, report].join('\n\n'), final: true });
  const count = (v) => accepted.checks.filter((c) => c.verdict === v).length;
  return { scriptFile, reportFile, cuesFile, recorded: true, cues: accepted.anchored, shots: 0, claims: accepted.checks.length, changed: count('changed'), removed: count('removed'), pages: read.size, words: wordCount(accepted.script) };
}
