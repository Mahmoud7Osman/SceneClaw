// ToolBox → Slide Generation Agent. Task (a text Variable, or typed in its panel) + the Prompt / Context / Skill / Assets attached below -> one slide
// deck file (lib/deck), delivered by the engine into an Assets node. The agent writes decks/<node>.html and must LOOK at every slide through its
// check_deck tool; the app checks the final file itself and sends it back while a slide has errors or was changed after the agent last saw it.
// Run again, it revises the deck it has (when the task or instructions ask for changes to it).
// params: { node, task?, model?, effort? }  ->  { deck: { file: 'assets/<name>.deck.html', title, slides } }
import fs from 'node:fs';
import path from 'node:path';
import { getTool } from '../toolbox.js';
import { getProject, projectDir } from '../storage.js';
import { effective, nodeTitle, refPath } from '../graph.js';
import { skillBlocks } from '../context.js';
import { runClaude, pickEffort } from '../claude.js';
import { config } from '../../config.js';
import { serveMcp } from '../vdesktop/mcp.js';
import { compileDeck, checkDeck, outlineFrom, withOutline, isDeck, DECK_EXT } from '../deck/index.js';

const PER_CALL = 8;  // slide pictures returned by one check
const ROUNDS = 2;    // times the deck is sent back to the agent after it said it was done
const TOOL = { name: 'check_deck', description: `Compile the deck file, play it in a browser and report what is wrong, with a picture of each slide as it looks when everything has appeared (at most ${PER_CALL} per call). Without "slides": the ones you have not seen in their current state.`, inputSchema: { type: 'object', properties: { slides: { type: 'array', items: { type: 'integer' }, description: 'Slide numbers to show (1 = first)' } }, additionalProperties: false } };
const slug = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60);
const stopIf = (signal) => { if (signal?.aborted) throw new Error('cancelled'); };

export default async function slidegenExecutor({ projectId, meta, params, emit, signal }) {
  const safe = params.node == null ? '' : String(params.node).replace(/[^\w.-]/g, '_'); // used in a file name
  const tool = getTool('slidegen'); if (!tool) throw new Error('Slide Generation Agent definition is missing (backend/toolbox/slidegen.json)');
  const project = getProject(projectId); const node = project.nodes.find((n) => n.id === params.node && n.type === 'slidegen'); if (!node) throw new Error('Slide Generation Agent node not found.');
  const cwd = projectDir(projectId);
  const own = effective(project, node, 'tool:slidegen', true);
  const task = String(params.task ?? node.data?.task ?? '').trim();
  if (!task && !own.prompt && !own.context) throw new Error('Nothing to make: type a Task (or wire a text Variable to it), or attach a Prompt node.');
  const model = tool.models.some((m) => m.id === params.model) ? params.model : tool.models.some((m) => m.id === node.data?.model) ? node.data.model : tool.defaultModel;
  const effort = pickEffort(params.effort ?? node.data?.effort);
  meta.model = model; meta.label = `slides · ${nodeTitle(node)}`;
  emit({ type: 'phase', phase: 'building-context' });

  const sourceRel = `decks/${safe}.html`; const source = path.join(cwd, sourceRel); fs.mkdirSync(path.dirname(source), { recursive: true });
  const revising = fs.existsSync(source);
  const given = [...(own.assets || [])].filter((r) => !isDeck(r)).filter((r) => { const f = refPath(cwd, r); const ok = f && fs.existsSync(f); if (!ok) emit({ type: 'log', text: `Attached file “${r}” is not there: the agent does not get it.` }); return ok; });
  const skills = skillBlocks(project, (own.skills || []).map((r) => [r, false]));
  const system = [tool.systemPrompt, skills.length && `## Your skill: these are additional instructions, follow them\n${skills.join('\n\n')}`].filter(Boolean).join('\n\n');
  const prompt = [
    task && `## Task\n${task}`,
    own.prompt && `## Instructions\n${own.prompt}`,
    own.context && `## Background\n${own.context}`,
    own.links.length && `## Links given with the task\n${own.links.join('\n')}`,
    given.length && `## Pictures and files you may use (write these paths exactly)\n${given.map((r) => `- ${r}${r.startsWith('global/') ? `  (to look at it, read ${refPath(cwd, r)})` : ''}`).join('\n')}`,
    `## Your deck\nWrite it to ${sourceRel}.${revising ? ' An earlier version is already there: read it first. If the task or instructions ask for changes to it, make them and keep the rest; if they describe a different deck, write it anew.' : ''}`,
  ].filter(Boolean).join('\n\n');
  emit({ type: 'prompt', open: true, text: `----- task -----\n${prompt}` });
  emit({ type: 'log', text: `Model: ${model}${effort ? ` · effort: ${effort}` : ''}${revising ? ' · revising the deck it has' : ''}` });

  const seen = new Set(); // pictures the agent has been shown (by content): a slide it changed since is not one of them
  const check = async () => {
    const built = await compileDeck(cwd, sourceRel);
    if (!built.html) return { html: null, errors: built.problems, slides: [] };
    const played = await checkDeck(cwd, built.html, { signal });
    return { html: built.html, errors: [...built.problems, ...played.errors], slides: played.slides };
  };
  const report = (r) => {
    const lines = [...r.errors.map((e) => `ERROR: ${e}`)];
    r.slides.forEach((s, i) => { for (const e of s.errors) lines.push(`ERROR slide ${i + 1}: ${e}`); for (const w of s.warnings) lines.push(`warning slide ${i + 1}: ${w}`); });
    return `${r.slides.length} slide${r.slides.length === 1 ? '' : 's'}. ${lines.length ? `\n${lines.join('\n')}` : 'No problems found by the automatic checks: now judge the pictures.'}`;
  };
  const call = async (name, args) => {
    if (name !== TOOL.name) throw new Error(`Unknown tool ${name}`);
    const r = await check();
    const unseen = r.slides.map((s, i) => i + 1).filter((n) => !seen.has(r.slides[n - 1].hash));
    const asked = Array.isArray(args?.slides) && args.slides.length ? args.slides.map(Number).filter((n) => n >= 1 && n <= r.slides.length) : unseen;
    const show = asked.slice(0, PER_CALL); const content = [{ type: 'text', text: report(r) }];
    for (const n of show) { seen.add(r.slides[n - 1].hash); content.push({ type: 'text', text: `Slide ${n}:` }, { type: 'image', data: r.slides[n - 1].picture.toString('base64'), mimeType: 'image/jpeg' }); }
    const left = r.slides.map((s, i) => i + 1).filter((n) => !seen.has(r.slides[n - 1].hash));
    if (left.length) content.push({ type: 'text', text: `Not yet seen as they are now: slides ${left.join(', ')}. Call check_deck again to see them.` });
    emit({ type: 'log', text: `Checked ${r.slides.length} slides: ${r.errors.length + r.slides.reduce((k, s) => k + s.errors.length, 0)} errors, ${r.slides.reduce((k, s) => k + s.warnings.length, 0)} warnings; looked at ${show.join(', ') || 'none'}.` });
    return content;
  };

  const server = await serveMcp({ tools: [TOOL], call });
  let final = null; let failure = null;
  try {
    const under = (dir, ...tools) => tools.map((t) => `${t}(//${dir.replace(/^\/+/, '')}/**)`);
    const global = given.some((r) => r.startsWith('global/'));
    const agent = { cwd, addDirs: global ? [config.globalDir] : [], system, model, effort, signal, onEvent: emit, mcpServers: { deck: server.config },
      allowedTools: ['WebSearch', 'WebFetch', ...under(cwd, 'Read'), ...under(path.join(cwd, 'decks'), 'Write', 'Edit'), ...(global ? under(config.globalDir, 'Read') : []), 'mcp__deck__check_deck'] };
    let sessionId = null; let ask = prompt;
    emit({ type: 'phase', phase: 'thinking' });
    for (let round = 0; ; round++) {
      try { await runClaude({ ...agent, prompt: ask, resume: sessionId || undefined, maxTurns: round ? 20 : tool.maxTurns || 40, onSession: (s) => { sessionId = s; } }); failure = null; }
      catch (e) { if (signal?.aborted) throw e; failure = e; }
      stopIf(signal);
      if (!fs.existsSync(source)) throw failure || new Error('The agent ended without writing the deck.');
      emit({ type: 'phase', phase: 'checking every slide' });
      final = await check(); stopIf(signal);
      const broken = final.errors.length || final.slides.some((s) => s.errors.length);
      const unseen = final.slides.map((s, i) => i + 1).filter((n) => !seen.has(final.slides[n - 1].hash));
      if (!broken && final.slides.length && !unseen.length) break;
      if (round >= ROUNDS || !sessionId) {
        const why = broken ? report(final) : `the agent did not look at slides ${unseen.join(', ')} after changing them`;
        throw new Error(`The deck is not good enough to deliver (its file is ${sourceRel}; run again to let the agent continue):\n${why}${failure ? `\n${failure.message}` : ''}`);
      }
      emit({ type: 'log', text: broken ? 'The deck still has problems: sending it back.' : `Slides ${unseen.join(', ')} were not looked at in their final state: sending it back.` });
      ask = `The deck is not finished.\n${report(final)}\n${unseen.length ? `You have not seen slides ${unseen.join(', ')} as they are now.` : ''}\nFix what is wrong, then call check_deck until there are no errors and you have looked at every slide.`;
      emit({ type: 'phase', phase: 'thinking' });
    }
  } finally { await server.close(); }

  const title = (final.html.match(/<title>([^<]*)<\/title>/i)?.[1] || final.slides[0]?.title || 'Slides').trim().slice(0, 80);
  const html = withOutline(final.html, outlineFrom(title, final.slides));
  // the deck keeps its file name from run to run (what points at it keeps working); a new one never takes another file's name
  let file = node.data?.deck;
  if (!file || !isDeck(file) || !file.startsWith('assets/') || !refPath(cwd, file)) {
    const stem = slug(title) || `slides-${safe}`; file = `assets/${stem}${DECK_EXT}`;
    for (let n = 2; fs.existsSync(path.join(cwd, file)); n++) file = `assets/${stem}-${n}${DECK_EXT}`;
  }
  const out = refPath(cwd, file); fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, html);
  emit({ type: 'file', path: file, action: 'Slides' });
  const warnings = final.slides.flatMap((s, i) => s.warnings.map((w) => `slide ${i + 1}: ${w}`));
  if (warnings.length) emit({ type: 'log', text: `The agent looked at these and left them:\n${warnings.join('\n')}` });
  const deck = { file, title, slides: final.slides.length };
  emit({ type: 'text', text: `${title}: ${deck.slides} slides in ${file}.\n${final.slides.map((s, i) => `${i + 1}. ${s.title || '(untitled)'}${s.steps ? ` (${s.steps} points)` : ''}`).join('\n')}`, final: true });
  return { deck };
}
