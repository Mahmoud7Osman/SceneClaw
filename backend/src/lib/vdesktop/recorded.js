// Record first, narrate afterwards: the two hand-offs of that order, both plain text so they can be read and corrected in their Variables.
//   the action plan   (Action Planner Agent -> Virtual Desktop Agent): what to do, step by step, and what the narration will explain there
//   the recorded log  (Virtual Desktop Agent -> Screencast Scripting Agent): what was really done, when in the video, what appeared, and a
//                     screenshot per step (in the run's folder)
import { clock } from './actions.js';

const one = (x) => String(x || '').replace(/\s+/g, ' ').trim();
const block = (x) => String(x || '').replace(/\r\n?/g, '\n').split('\n').map((l) => `  ${l.trimEnd()}`).join('\n'); // kept out of the line syntax

// ---- the plan
export function formatPlan({ title, setup, steps, facts }) {
  return [`# Action plan: ${one(title)}`,
    `## Set up before recording (not filmed)\n${String(setup || 'Nothing.').trim()}`,
    `## Steps\n\n${steps.map((s, i) => [`### ${i + 1}. ${one(s.title)}`, `Do: ${one(s.do)}`, s.expect && `Expect: ${one(s.expect)}`, s.tell && `Narration will cover: ${one(s.tell)}`].filter(Boolean).join('\n')).join('\n\n')}`,
    facts?.length && `## Facts checked (the narration may rely on these)\n${facts.map((f) => `- ${one(f.claim)} — ${one(f.source)}`).join('\n')}`,
  ].filter(Boolean).join('\n\n');
}
export function formatSlideBrief({ title, slides }) {
  return [`Make the slide deck of the screencast lesson “${one(title)}”. It is presented on camera while the lesson is recorded: each point appears on its own key press, and the lesson leaves the slides to practise and comes back, so keep this order of slides and points exactly. Keep it to what is listed; no extra slides.`,
    ...slides.map((s, i) => [`Slide ${i + 1}: ${one(s.title)}`, ...(s.points || []).map((p) => `  - ${one(p)}`), s.visual && `  Illustration: ${one(s.visual)}`].filter(Boolean).join('\n'))].join('\n\n');
}
// -> { cover: Map(step number -> what the narration will say there), facts: the section's lines }
export function planNotes(plan) {
  const cover = new Map(); let step = 0;
  for (const line of String(plan || '').split('\n')) {
    const h = line.match(/^###\s*(\d+)\./); if (h) { step = Number(h[1]); continue; }
    const c = line.match(/^Narration will cover:\s*(.*)$/); if (c && step) cover.set(step, c[1]);
  }
  const facts = String(plan || '').split(/^## Facts checked[^\n]*$/m)[1]?.split(/^## /m)[0]?.trim() || '';
  return { cover, facts };
}

// ---- the log
export const MOVEMENTS = ['trace', 'scroll', 'type', 'move', 'snippet', 'drag']; // what can be slowed or hurried to fit its words
// steps: [{ plan, title, did, saw, picture, ids }] · actions: [{ id, kind, at, end (seconds in the video), text }]
export function formatLog({ video, seconds, pictures, slides, asked = [], driven = false, steps, actions, facts, cover }) {
  const byId = new Map(actions.map((a) => [a.id, a]));
  const starts = steps.map((s) => Math.min(...s.ids.filter((i) => byId.has(i)).map((i) => byId.get(i).at), Infinity));
  return [`# Recorded actions\nvideo: ${video} (${seconds.toFixed(1)}s)\npictures: ${pictures}`,
    slides && `## The slides that were presented\n${slides}`,
    asked.some((m) => m.from === 'you') && `${driven ? '## What the person asked for while it was recorded\nThere was no plan: they told the recorder what to do as it went along.' : '## Changes the person asked for while it was recorded\nWhere these differ from what was planned, they win.'} They are for you only: never mention them, or this chat, in the narration.\n${asked.map((m) => `- ${m.after ? `after action ${m.after}` : 'before the first action'}, ${m.from === 'you' ? 'the person' : 'the recorder'}: ${one(m.text)}`).join('\n')}`,
    ...steps.map((s, i) => {
      const next = starts.slice(i + 1).find(Number.isFinite) ?? seconds;
      return [`## Step ${i + 1} · ${one(s.title) || `plan step ${s.plan}`}`,
        cover?.get(s.plan) && `planned to cover: ${one(cover.get(s.plan))}`,
        `did:\n${block(s.did)}`, `saw:\n${block(s.saw)}`, `picture: ${s.picture}`,
        Number.isFinite(starts[i]) && `footage: ${(next - starts[i]).toFixed(1)}s`,
        ...s.ids.map((id) => byId.get(id)).filter(Boolean).map((a) => `[${a.id}] ${clock(a.at)}-${clock(a.end)}  (${a.kind}) ${one(a.text)}`),
      ].filter(Boolean).join('\n');
    }),
    facts && `## Facts checked before the recording\n${facts}`,
  ].filter(Boolean).join('\n\n');
}
const seconds = (t) => t.split(':').reduce((n, x) => n * 60 + Number(x), 0);
const ACTION = /^\[(\d+)\]\s+(\d+(?::\d+)*(?:\.\d+)?)\s*-\s*(\d+(?::\d+)*(?:\.\d+)?)\s+\((\w+)\)\s+(.*)$/;
// -> { video, seconds, pictures, steps: [{ n, title, picture, footage, ids }], actions: [{ id, at, end, kind, text }] }
export function parseLog(raw) {
  const text = String(raw || '').replace(/\r\n?/g, '\n');
  const video = text.match(/^video:\s*(.*?)\s*\((\d+(?:\.\d+)?)s\)\s*$/m); const pictures = text.match(/^pictures:\s*(.+?)\s*$/m)?.[1] || '';
  const steps = []; const actions = []; let step = null;
  for (const line of text.split('\n')) {
    const h = line.match(/^## Step (\d+)\s*·?\s*(.*)$/); if (h) { steps.push(step = { n: Number(h[1]), title: h[2].trim(), picture: null, footage: 0, ids: [] }); continue; }
    if (/^## /.test(line)) { step = null; continue; }
    if (!step) continue;
    const p = line.match(/^picture:\s*(\d+)\s*$/); if (p) { step.picture = Number(p[1]); continue; }
    const f = line.match(/^footage:\s*(\d+(?:\.\d+)?)s/); if (f) { step.footage = Number(f[1]); continue; }
    const a = line.match(ACTION); if (a) { actions.push({ id: Number(a[1]), at: seconds(a[2]), end: seconds(a[3]), kind: a[4], text: a[5].trim() }); step.ids.push(Number(a[1])); }
  }
  return { video: video?.[1] || '', seconds: Number(video?.[2]) || 0, pictures, steps, actions: actions.sort((x, y) => x.at - y.at) };
}
