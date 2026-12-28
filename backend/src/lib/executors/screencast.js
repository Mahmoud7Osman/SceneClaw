// ToolBox → Screencast Scripting Agent. A draft script and/or instructions -> a voiceover to record a screencast to: every step in it is something
// that happens on screen (the Virtual Desktop Agent later records it word for word), and nothing is claimed blindly: the agent searches the web,
// READS the pages, and hands the script in with a check for every claim. A hand-in that names a page the agent did not read is refused.
//   inputs   Script (text, optional: a draft to verify and make recordable) · Prompt / Context / Transcript / Skill nodes
//   outputs  script (a text Variable, for the voice) · the cue sheet: links to open and code to type, which the voice never reads out (a text
//            Variable on “cues”, for the recorder; vdesktop/cues.js), with the shots: what is on screen during each phrase · the fact check (outputs/<node>-factcheck-<run>.md, also shown on the node)
// params: { node, model?, effort? }  ->  { scriptFile, reportFile, cuesFile?, cues, claims, changed, removed, pages }
import fs from 'node:fs';
import path from 'node:path';
import { getTool } from '../toolbox.js';
import { getProject, projectDir } from '../storage.js';
import { skillBlocks } from '../context.js';
import { effective, nodeTitle, recordingLog, isWired } from '../graph.js';
import { runClaude, pickEffort } from '../claude.js';
import { serveMcp } from '../vdesktop/mcp.js';
import { spokenWords } from '../vdesktop/actions.js';
import { checkCues, formatCues, addressesIn, RAW_ADDRESS } from '../vdesktop/cues.js';
import { onPath } from '../vdesktop/desktop.js';
import { recorderApps, describeApp, addedNote } from '../vdesktop/recorder.js';
import { narrateRecording } from './narrate.js';

const VERDICTS = ['confirmed', 'changed', 'removed'];
// two addresses of the same page: scheme, "www.", a trailing slash and the #fragment do not matter
export const pageKey = (url) => { try { const u = new URL(String(url).trim()); return `${u.hostname.replace(/^www\./, '')}${u.pathname.replace(/\/+$/, '')}${u.search}`; } catch { return ''; } };

const one = (x) => String(x || '').replace(/\s+/g, ' ').trim();
// hesitation sounds a voice would read out as such (the script is meant to sound human, not hesitant)
export const FILLER = /(?<![\p{L}\p{N}])(u+m+|u+h+(?:[- ]oh)?|e+r+m+|h+m+|m{2,}|a+m{2,}|a+h+m+)(?![\p{L}\p{N}])/iu;

export function factReport(title, checks, pages) {
  const of = (v) => checks.filter((c) => c.verdict === v);
  const list = (v, head) => of(v).length && `## ${head}\n${of(v).map((c) => `- ${c.claim}${c.note ? ` — ${c.note}` : ''}${c.source ? `\n  ${c.source}` : ''}`).join('\n')}`;
  return [`# Fact check · ${title}`, `${checks.length} claims: ${of('confirmed').length} confirmed, ${of('changed').length} changed, ${of('removed').length} removed. ${pages} pages read.`,
    list('changed', 'Changed (the source said otherwise)'), list('removed', 'Removed (could not be confirmed)'), list('confirmed', 'Confirmed')].filter(Boolean).join('\n\n');
}

const SUBMIT = {
  name: 'submit_script', description: 'Hand in the finished script together with the check of every claim.',
  inputSchema: { type: 'object', properties: {
    script: { type: 'string', description: 'The whole voiceover, spoken words only: no web addresses, no code' },
    cues: { type: 'array', description: 'The screen plan, in the order of the script: every shot, every link to open and every piece of text to type exactly', items: { type: 'object', properties: {
      kind: { type: 'string', enum: ['shot', 'link', 'code'] },
      name: { type: 'string', description: 'link and code only: what the script calls it, e.g. "Claude docs"; for code, the file it goes into (cart.py) or "terminal" for a command' },
      say: { type: 'string', description: 'A few consecutive words copied exactly from the script, where this starts' },
      until: { type: 'string', description: 'A few consecutive words copied exactly from the script: the last words during which this is still moving (required for a shot)' },
      do: { type: 'string', description: 'shot only: what happens on screen, e.g. "scroll to the pricing table" or "trace under the free plan row"' },
      url: { type: 'string', description: 'link only: the full address, of a page you read or one the user gave' },
      text: { type: 'string', description: 'code only: exactly what is typed, with its indentation and line breaks' },
    }, required: ['kind', 'say'], additionalProperties: false } },
    checks: { type: 'array', description: 'One entry for every factual claim and every on-screen label or path you looked up', items: { type: 'object', properties: {
      claim: { type: 'string' }, verdict: { type: 'string', enum: VERDICTS, description: 'confirmed = the source says so; changed = you corrected it to what the source says; removed = you could not confirm it and took it out' },
      source: { type: 'string', description: 'Address of the page you read with WebFetch (required unless removed)' }, note: { type: 'string', description: 'For changed / removed: what was wrong or missing' },
    }, required: ['claim', 'verdict'], additionalProperties: false } },
  }, required: ['script', 'checks'], additionalProperties: false },
};

export default async function screencastExecutor(ctx) {
  const { projectId, meta, params, emit, signal } = ctx;
  const safe = params.node == null ? '' : String(params.node).replace(/[^\w.-]/g, '_'); // used in a file name
  const tool = getTool('screencast'); if (!tool) throw new Error('Screencast Scripting Agent definition is missing (backend/toolbox/screencast.json)');
  const project = getProject(projectId); const node = project.nodes.find((n) => n.id === params.node && n.type === 'screencast'); if (!node) throw new Error('Screencast Scripting Agent node not found.');
  const cwd = projectDir(projectId);
  const own = effective(project, node, 'tool:screencast', true);
  const recording = recordingLog(project, node); // the screen is already filmed: the script is written from what happened there (narrate.js), no draft
  if (!recording && isWired(project, node, 'done')) throw new Error('There is no recording yet: the Variable wired to “Recorded actions” is empty. Run the Virtual Desktop Agent first.');
  const draft = String(node.data?.script || '').trim();
  if (!recording && !draft && !own.prompt && !own.context) throw new Error('Nothing to write from: wire or type a script, or attach a Prompt node saying what to show.');
  const model = tool.models.some((m) => m.id === params.model) ? params.model : tool.models.some((m) => m.id === node.data?.model) ? node.data.model : tool.defaultModel;
  const effort = pickEffort(params.effort ?? node.data?.effort);
  meta.model = model; meta.label = `screencast script · ${nodeTitle(node)}`;
  emit({ type: 'phase', phase: 'building-context' });
  if (recording) return narrateRecording(ctx, { safe, tool, node, own, done: recording, model, effort, project });
  const skills = skillBlocks(project, (own.skills || []).map((r) => [r, false]));
  const system = [tool.systemPrompt, skills.length && `## Your skill: these are additional instructions, follow them\n${skills.join('\n\n')}`].filter(Boolean).join('\n\n');
  const apps = recorderApps(project, node);
  const prompt = [
    draft && `## Draft script (check it and make it recordable)\n${draft}`,
    own.prompt && `## Instructions\n${own.prompt}`,
    own.context && `## Material to work from\n${own.context}`,
    own.links.length && `## Links\n${own.links.join('\n')}`,
    apps.length && `## The recorder also has\nBesides the web browser: ${apps.map(describeApp).join(', ')}. Bring ${apps.length === 1 ? 'it' : 'them'} in only if the draft or instructions are about that; say the switch in words ("let's open a terminal"), and check every command you have it type.`,
    // the recorder runs `claude` with the person's own sign-in (vdesktop/desktop.js): a script that does not know it stages a login screen instead
    addedNote(apps),
    apps.includes('terminal') && onPath('claude') && 'In that terminal, `claude` (Claude Code) is ALREADY SIGNED IN with the person\'s own account. Write what is done with it as really happening: type claude, give it the task in plain words, show what it does and what it asks before it does it. Do not write a login or first-run scene, do not have other commands stand in for its work, and do not say you are not signing in, unless the instructions ask for exactly that.',
  ].filter(Boolean).join('\n\n');
  emit({ type: 'prompt', open: true, text: `----- task -----\n${prompt}` });

  // what was really searched and read, taken from the agent's own tool calls (not from what it says it did)
  const fetching = new Map(); const read = new Set(); let searches = 0;
  const given = new Set(addressesIn([draft, own.prompt, own.context, ...own.links].join('\n')).map(pageKey));
  const onEvent = (e) => {
    if (e.type === 'tool' && e.name === 'WebSearch') searches++;
    if (e.type === 'tool' && e.name === 'WebFetch') fetching.set(e.id, e.input?.url);
    if (e.type === 'tool_result' && e.ok && fetching.has(e.id) && !/^REDIRECT DETECTED/i.test(String(e.full || e.preview || ''))) read.add(pageKey(fetching.get(e.id)));
    emit(e);
  };

  let done = null; let refused = '';
  const submit = async (name, args) => {
    if (name !== 'submit_script') throw new Error(`Unknown tool ${name}`);
    if (done) throw new Error('A script was already accepted: reply with one line.');
    const script = String(args?.script || '').trim();
    const checks = (Array.isArray(args?.checks) ? args.checks : []).map((c) => ({ claim: one(c?.claim), verdict: VERDICTS.includes(c?.verdict) ? c.verdict : 'confirmed', source: one(c?.source), note: one(c?.note) })).filter((c) => c.claim);
    const problems = [];
    if (spokenWords(script).length < 5) problems.push('The script is missing.');
    const filler = script.match(FILLER); if (filler) problems.push(`The script has a filler sound (“${filler[0]}”): take out every hesitation such as um, uh, mmm or hmm.`);
    const address = script.match(RAW_ADDRESS); if (address) problems.push(`The script reads out a web address (“${address[0].slice(0, 60)}”): name what is being opened instead (“I'm gonna open the pricing page link”) and put the address in cues.`);
    const sheet = checkCues(script, args?.cues, (url) => read.has(pageKey(url)) || given.has(pageKey(url))); problems.push(...sheet.problems);
    if (!read.size) problems.push('Nothing was verified online yet: search with WebSearch, then read pages with WebFetch.');
    else if (!searches) problems.push('You read pages but never searched: check the claims with WebSearch too (newer or contradicting information), then hand in again.');
    if (!checks.length) problems.push('List a check for every claim in the script.');
    const unread = checks.filter((c) => c.verdict !== 'removed' && !read.has(pageKey(c.source)));
    if (unread.length && read.size) problems.push(`These claims name no page you read with WebFetch. Read a page that says it, or take the claim out:\n${unread.map((c) => `- ${c.claim} → ${c.source || '(no source)'}`).join('\n')}`);
    if (problems.length) { refused = problems.join('\n'); emit({ type: 'log', text: `Script refused: ${refused}` }); throw new Error(`Not accepted.\n${refused}`); }
    done = { script, checks, cues: sheet.cues };
    return [{ type: 'text', text: 'Accepted. Reply with one short line.' }];
  };

  const server = await serveMcp({ tools: [SUBMIT], call: submit });
  let failure = null;
  try {
    // no file access at all (addDirs: [] and no file tools): this agent reads the open web
    const agent = { cwd, addDirs: [], system, model, effort, signal, onEvent, mcpServers: { screencast: server.config }, allowedTools: ['WebSearch', 'WebFetch', 'mcp__screencast__submit_script'] };
    let sessionId = null;
    emit({ type: 'phase', phase: 'checking facts and writing' });
    try { await runClaude({ ...agent, prompt, maxTurns: tool.maxTurns || 80, onSession: (s) => { sessionId = s; } }); } catch (e) { if (signal?.aborted) throw e; failure = e; }
    if (!done && sessionId) {
      emit({ type: 'log', text: 'No script was handed in: asking for it.' });
      try { await runClaude({ ...agent, resume: sessionId, prompt: 'Finish your checks and call submit_script now.', maxTurns: 20 }); } catch (e) { if (signal?.aborted) throw e; failure = e; }
    }
  } finally { await server.close(); }
  if (signal?.aborted) throw new Error('cancelled');
  if (!done) throw new Error(failure?.message || (refused ? `No script passed the fact check: ${refused}` : 'The agent ended without handing in a script.'));

  const report = factReport(nodeTitle(node), done.checks, read.size);
  const scriptFile = `outputs/${safe}-screencast-${meta.id}.txt`; const reportFile = `outputs/${safe}-factcheck-${meta.id}.md`;
  fs.mkdirSync(path.join(cwd, 'outputs'), { recursive: true });
  fs.writeFileSync(path.join(cwd, scriptFile), done.script); fs.writeFileSync(path.join(cwd, reportFile), report);
  emit({ type: 'file', path: scriptFile, action: 'Output' }); emit({ type: 'file', path: reportFile, action: 'Output' });
  const sheet = formatCues(done.cues); const cuesFile = sheet ? `outputs/${safe}-cues-${meta.id}.md` : undefined;
  if (sheet) { fs.writeFileSync(path.join(cwd, cuesFile), sheet); emit({ type: 'file', path: cuesFile, action: 'Output' }); }
  const items = done.cues.filter((c) => c.kind !== 'shot').length;
  emit({ type: 'text', text: [done.script, sheet, report].filter(Boolean).join('\n\n'), final: true });
  const count = (v) => done.checks.filter((c) => c.verdict === v).length;
  return { scriptFile, reportFile, cuesFile, cues: items, shots: done.cues.length - items, claims: done.checks.length, changed: count('changed'), removed: count('removed'), pages: read.size };
}
