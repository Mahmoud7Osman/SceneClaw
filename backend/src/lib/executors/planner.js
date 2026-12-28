// ToolBox → Action Planner Agent. The first step of a record-first screencast: a draft and/or instructions -> the actions to perform (for the
// Virtual Desktop Agent) and a brief for the slide deck it presents (for the Slide Generation Agent). No narration is written here: the
// Screencast Scripting Agent writes it afterwards, from what was really recorded.
//   inputs   Draft (text, optional: counts only while it is wired) · Enable Slides (off by default) · Prompt / Context / Skill nodes
//   outputs  the action plan (a text Variable) · with Enable Slides, the slide brief (a text Variable on “slides”)
// params: { node, model?, effort? }  ->  { planFile, slidesFile, steps, slides, pages }
import fs from 'node:fs';
import path from 'node:path';
import { getTool } from '../toolbox.js';
import { getProject, projectDir } from '../storage.js';
import { skillBlocks } from '../context.js';
import { effective, nodeTitle, plannerDraft, slidesEnabled } from '../graph.js';
import { runClaude, pickEffort } from '../claude.js';
import { serveMcp } from '../vdesktop/mcp.js';
import { appOf, onPath, canPlaceWindows } from '../vdesktop/desktop.js';
import { recorderApps, describeApp, addedNote } from '../vdesktop/recorder.js';
import { formatPlan, formatSlideBrief } from '../vdesktop/recorded.js';
import { addressesIn } from '../vdesktop/cues.js';
import { pageKey } from './screencast.js';

const str = { type: 'string' };
const SUBMIT = { // with Enable Slides on; without it, see submitTool
  name: 'submit_plan', description: 'Hand in the finished plan.',
  inputSchema: { type: 'object', properties: {
    title: str,
    setup: { type: 'string', description: 'Files (with their made-up contents) and folders the recorder creates off camera before the video starts' },
    steps: { type: 'array', items: { type: 'object', properties: { title: str, do: str, expect: str, tell: { type: 'string', description: 'What the narration explains here' } }, required: ['title', 'do', 'tell'], additionalProperties: false } },
    slides: { type: 'array', items: { type: 'object', properties: { title: str, points: { type: 'array', items: str }, visual: str }, required: ['title'], additionalProperties: false } },
    facts: { type: 'array', description: 'Every fact the narration may state, each with the page you read that says it', items: { type: 'object', properties: { claim: str, source: str }, required: ['claim', 'source'], additionalProperties: false } },
  }, required: ['title', 'setup', 'steps', 'slides', 'facts'], additionalProperties: false },
};

// Enable Slides off: nothing the agent reads mentions slides, neither its instructions (their <slides>…</slides> parts) nor the form it hands in
const submitTool = (withSlides) => {
  if (withSlides) return SUBMIT;
  const { slides, ...properties } = SUBMIT.inputSchema.properties;
  return { ...SUBMIT, inputSchema: { ...SUBMIT.inputSchema, properties, required: SUBMIT.inputSchema.required.filter((k) => k !== 'slides') } };
};
export const plannerPrompt = (tool, withSlides) => (withSlides ? tool.systemPrompt.replace(/<\/?slides>/g, '') : [tool.systemPrompt.replace(/<slides>[\s\S]*?<\/slides>/g, ''), tool.desktopPrompt].filter(Boolean).join('\n\n'));
const listed = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : l[0]);

export default async function plannerExecutor({ projectId, meta, params, emit, signal }) {
  const safe = params.node == null ? '' : String(params.node).replace(/[^\w.-]/g, '_'); // used in a file name
  const tool = getTool('planner'); if (!tool) throw new Error('Action Planner Agent definition is missing (backend/toolbox/planner.json)');
  const project = getProject(projectId); const node = project.nodes.find((n) => n.id === params.node && n.type === 'planner'); if (!node) throw new Error('Action Planner Agent node not found.');
  const cwd = projectDir(projectId);
  const draft = plannerDraft(project, node); // '' = none wired: then nothing the agent reads mentions a draft
  const withSlides = slidesEnabled(node);
  const own = effective(project, node, 'tool:planner', true);
  if (!draft && !own.prompt && !own.context) throw new Error('Nothing to plan from: wire a draft, or attach a Prompt node saying what to show.');
  const model = tool.models.some((m) => m.id === params.model) ? params.model : tool.models.some((m) => m.id === node.data?.model) ? node.data.model : tool.defaultModel;
  const effort = pickEffort(params.effort ?? node.data?.effort);
  meta.model = model; meta.label = `action plan · ${nodeTitle(node)}`;
  emit({ type: 'phase', phase: 'building-context' });
  const skills = skillBlocks(project, (own.skills || []).map((r) => [r, false]));
  const system = [plannerPrompt(tool, withSlides), draft && tool.draftPrompt, skills.length && `## Your skill: these are additional instructions, follow them\n${skills.join('\n\n')}`].filter(Boolean).join('\n\n');
  const apps = recorderApps(project, node);
  const prompt = [
    draft && `## Draft script\n${draft}`,
    own.prompt && `## Instructions (given for the finished video)\n${own.prompt}`,
    own.context && `## Background\n${own.context}`,
    own.links.length && `## Links\n${own.links.join('\n')}`,
    `## The recorder's computer\n${listed(['A web browser', ...apps.map(describeApp), ...(withSlides ? ['the slide deck you describe'] : [])])}.${apps.includes('terminal') && onPath('claude') ? ' `claude` (Claude Code) typed in the terminal is ALREADY SIGNED IN and really works: no login or first-run scene.' : ''}`,
    `It can: open a page, click, drag (a slider, text to select), scroll, trace the pointer under text, type, press keys, switch between ${listed(['the browser', ...(apps.length ? apps.map((a) => appOf(a).label) : ['other windows']), ...(withSlides ? ['the slides'] : [])])}. Its home folder is empty; the files of \`setup\` are created there from the contents you give before the video starts, and commands needed to set up are run and cut out.${apps.includes('editor') ? ' VS Code always has the folder ~/project open and cannot be pointed at another one, so the lesson’s project is ~/project (a file meant for the folder above it is ~/… ); a file is opened there from the Explorer, or created with its New File button, and VS Code’s typing help is off (indentation is typed).' : ''}${apps.includes('terminal') ? ' The terminal opens in the home folder.' : ''} Plan nothing that needs anything else.`,
    canPlaceWindows() && 'Two windows can stand side by side (left and right, half the screen each or for example 40/60): plan that where the viewer has to see both at once, such as code next to the page it makes or a command next to the file it changes, and say when one of them fills the screen again. Otherwise one window fills the screen, because its text is easier to read.',
    addedNote(apps),
  ].filter(Boolean).join('\n\n');
  emit({ type: 'prompt', open: true, text: `----- task -----\n${prompt}` });

  // what was really read, taken from the agent's own tool calls
  const fetching = new Map(); const read = new Set();
  const given = new Set(addressesIn([draft, own.prompt, own.context, ...own.links].join('\n')).map(pageKey));
  const onEvent = (e) => {
    if (e.type === 'tool' && e.name === 'WebFetch') fetching.set(e.id, e.input?.url);
    if (e.type === 'tool_result' && e.ok && fetching.has(e.id) && !/^REDIRECT DETECTED/i.test(String(e.full || e.preview || ''))) read.add(pageKey(fetching.get(e.id)));
    emit(e);
  };

  let done = null; let refused = '';
  const submit = async (name, args) => {
    if (name !== 'submit_plan') throw new Error(`Unknown tool ${name}`);
    if (done) throw new Error('A plan was already accepted: reply with one line.');
    const steps = (Array.isArray(args?.steps) ? args.steps : []).filter((s) => String(s?.do || '').trim());
    const slides = (withSlides && Array.isArray(args?.slides) ? args.slides : []).filter((s) => String(s?.title || '').trim());
    const facts = (Array.isArray(args?.facts) ? args.facts : []).filter((f) => String(f?.claim || '').trim());
    const problems = [];
    if (steps.length < 3) problems.push('The plan needs its steps (each with title, do and tell).');
    if (!read.size) problems.push('Nothing was verified online yet: search with WebSearch, then read pages with WebFetch.');
    const unread = facts.filter((f) => !read.has(pageKey(f.source)) && !given.has(pageKey(f.source)));
    if (!facts.length) problems.push('List the facts the narration may state, each with the page you read.');
    else if (unread.length) problems.push(`These facts name no page you read with WebFetch. Read a page that says it, or drop the fact:\n${unread.map((f) => `- ${f.claim} → ${f.source || '(no source)'}`).join('\n')}`);
    if (problems.length) { refused = problems.join('\n'); emit({ type: 'log', text: `Plan refused: ${refused}` }); throw new Error(`Not accepted.\n${refused}`); }
    done = { title: String(args.title || 'Screencast'), setup: String(args.setup || ''), steps, slides, facts };
    return [{ type: 'text', text: 'Accepted. Reply with one short line.' }];
  };

  const server = await serveMcp({ tools: [submitTool(withSlides)], call: submit });
  let failure = null;
  try {
    const agent = { cwd, addDirs: [], system, model, effort, signal, onEvent, mcpServers: { planner: server.config }, allowedTools: ['WebSearch', 'WebFetch', 'mcp__planner__submit_plan'] };
    let sessionId = null;
    emit({ type: 'phase', phase: 'researching and planning' });
    try { await runClaude({ ...agent, prompt, maxTurns: tool.maxTurns || 80, onSession: (s) => { sessionId = s; } }); } catch (e) { if (signal?.aborted) throw e; failure = e; }
    if (!done && sessionId) {
      emit({ type: 'log', text: 'No plan was handed in: asking for it.' });
      try { await runClaude({ ...agent, resume: sessionId, prompt: 'Finish your checks and call submit_plan now.', maxTurns: 20 }); } catch (e) { if (signal?.aborted) throw e; failure = e; }
    }
  } finally { await server.close(); }
  if (signal?.aborted) throw new Error('cancelled');
  if (!done) throw new Error(failure?.message || (refused ? `No plan was accepted: ${refused}` : 'The agent ended without handing in a plan.'));

  const plan = formatPlan(done); const brief = done.slides.length ? formatSlideBrief(done) : '';
  const planFile = `outputs/${safe}-plan-${meta.id}.md`; const slidesFile = brief ? `outputs/${safe}-slidebrief-${meta.id}.md` : undefined;
  fs.mkdirSync(path.join(cwd, 'outputs'), { recursive: true });
  fs.writeFileSync(path.join(cwd, planFile), plan); emit({ type: 'file', path: planFile, action: 'Output' });
  if (brief) { fs.writeFileSync(path.join(cwd, slidesFile), brief); emit({ type: 'file', path: slidesFile, action: 'Output' }); }
  emit({ type: 'text', text: [plan, brief && `---\n${brief}`].filter(Boolean).join('\n\n'), final: true });
  return { planFile, slidesFile, steps: done.steps.length, slides: done.slides.length, pages: read.size };
}
