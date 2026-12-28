import React, { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from './Icon.jsx';
import './addmenu.css';
import { api } from '../lib/api.js';
import { toast } from '../lib/notify.jsx';
import { NODE_DRAG, setDrag } from '../lib/dragNode.js';
import { presetTypeLabel, presetLabel, presetHint } from './NodePresets.jsx';
import { TONE } from '../lib/nodeTone.js';
import { MOVE } from '../lib/nodeSection.js';
import { useSteady } from '../lib/steady.js';
import { ATTACH_ICON, ATTACH_LABEL, ATTACH_HINT, isAttachment, isTerminal, nodeTitle } from '../lib/graph.js';
import { ask, askText } from '../lib/ask.jsx';

const SECTIONS = [
  { id: 'timeline', label: 'Timeline', icon: 'film', color: '#7c5cff', hint: 'The chain from Start to Finish' },
  { id: 'logic', label: 'Logic', icon: 'swap', color: '#f97316', hint: 'Triggers, delays, variables, conditions and shell commands: they drive other nodes' },
  { id: 'agents', label: 'Agents', icon: 'spark', color: '#e879f9', hint: 'Claude does the work: writes, researches, decides or makes something from what you attach' },
  { id: 'toolbox', label: 'Toolbox', icon: 'flask', color: '#2dd4bf', hint: 'Independent tools with fixed steps: inputs in, outputs out' },
  { id: 'fish', label: 'Fish Audio', icon: 'mic', color: '#06b6d4', hint: 'Fish Audio voices through its API (needs your API key): clone a voice from samples, speak a script with it, and add pause / delivery tags to the script' },
  { id: 'mcp', label: 'MCP / HTTP', icon: 'plug', color: '#38bdf8', hint: 'Talk to the outside: webhooks in and out, and an MCP server for AI clients' },
  { id: 'attach', label: 'Sub-nodes', icon: 'clipboard', color: '#fbbf24', hint: 'Inputs for a node (prompt, context, background track...): select a node first' },
  { id: 'annotation', label: 'Annotation', icon: 'edit', color: '#ff5c7a', hint: 'Draw on the canvas · saved with the project, not rendered' },
  { id: 'global', label: 'Global Nodes', icon: 'archive', color: '#a78bfa', hint: 'Everything you saved to Global: nodes, node groups, SceneClaw clips and templates. Manage them here (rename, delete, share, import)' },
];
const ITEMS = [
  { s: 'annotation', type: 'text', icon: 'T', label: 'Text', hint: 'Click on the canvas and type', kw: 'annotation annotate paint draw note label text write' },
  { s: 'annotation', type: 'rect', icon: '▭', label: 'Rectangle', hint: 'Drag to draw a box', kw: 'annotation annotate paint draw rectangle box square shape' },
  { s: 'annotation', type: 'circle', icon: '◯', label: 'Circle', hint: 'Drag to draw a circle or ellipse', kw: 'annotation annotate paint draw circle ellipse oval shape' },
  { s: 'annotation', type: 'reroute', icon: '⤳', label: 'Rerouter', hint: 'A junction to tidy wires: drawing only, not part of the workflow logic', kw: 'rerouter reroute reroute wire cable management tidy junction route connection' },
  { s: 'annotation', type: 'pen', icon: 'edit', label: 'Pen', hint: 'Draw freehand', kw: 'annotation annotate paint draw pen freehand pencil sketch' },
  { s: 'timeline', type: 'video', icon: 'play', label: 'Video node', hint: 'A part of a video or audio file', kw: 'video audio media clip footage scene source mp3 wav' },
  { s: 'timeline', type: 'manim', icon: '∑', label: 'Manim node', hint: 'A video node animated with Manim (Python): same sub-nodes as a Video node', kw: 'manim animation math python 3blue1brown diagram algorithm explainer' },
  { s: 'timeline', type: 'three', icon: 'cube', label: 'ThreeD Video Node', hint: 'A video node whose picture is a real-time 3D scene (react-three-fiber, GLB models): same sub-nodes as a Video node', kw: '3d three d threed video node three.js r3f glb model scene camera webgl blender poly haven' },
  { s: 'timeline', type: 'hyperframes', icon: 'globe', label: 'Hyperframe Video Node', hint: 'A video node whose overlay is a HyperFrames composition (HTML, CSS, GSAP), written by the Hyperframe Agent: same sub-nodes as a Video node', kw: 'hyperframe hyperframes html css gsap motion graphics kinetic typography web overlay heygen video node' },
  { s: 'timeline', type: 'transition', icon: 'swap', label: 'Transition node', hint: 'Between two video nodes', kw: 'transition fade slide wipe flip cut' },
  { s: 'toolbox', type: 'agentnode', icon: 'bot', label: 'Agent', hint: 'A general Claude agent: a Skill node = its instructions and everything it needs; Task, Model and Effort in → its answer out (a text Variable)', kw: 'agent claude llm ai assistant prompt instructions skill task model effort haiku sonnet opus system prompt' },
  { s: 'toolbox', type: 'slidegen', icon: 'grid', label: 'Slide Generation Agent', hint: 'A Task (and a Prompt with general instructions) → an animated slide deck in an Assets node, checked slide by slide. See it in a Preview Screen; a Virtual Desktop Agent can present it', kw: 'slide slides deck presentation powerpoint ppt keynote hyperframe hyperframes agent explain lecture' },
  { s: 'toolbox', type: 'vdesktop', icon: 'monitor', label: 'Virtual Desktop Agent', hint: 'Records a browser on a private virtual screen, doing what the narration’s transcript says, word for word (or a Prompt’s task). Recording + timed action list out (no voice)', kw: 'virtual desktop agent screen record recording browser computer use tutorial demo how to walkthrough click type scroll website xvfb screencast transcript' },
  { s: 'toolbox', type: 'planner', icon: 'pen', label: 'Action Planner Agent', hint: 'Record first, narrate afterwards: researches, checks the claims and writes the actions a Virtual Desktop Agent performs (and, if you enable slides, a brief for them)', kw: 'action planner plan agent research actions record first narrate afterwards screencast tutorial lesson' },
  { s: 'toolbox', type: 'screencast', icon: 'pen', label: 'Screencast Scripting Agent', hint: 'A draft script and/or instructions in → a voiceover that can be performed on screen, with every claim checked online. Links and code are named, not read out, and go to the recorder on their own port', kw: 'screencast scripting script agent narration voiceover writer screen recording fact check verify research web search virtual desktop' },
  { s: 'toolbox', type: 'actionsync', icon: 'timer', label: 'Action Sync', hint: 'Recording + action list + any speech (Fish Audio, VoiceBox, upload) → one video where each action happens when its words are said', kw: 'action sync synchronize narration voice over speech align timing screen recording virtual desktop freeze cut transcript' },
  { s: 'toolbox', type: 'wpm', icon: 'chart', label: 'WPM Calculator', hint: 'A speech (Media) + its Transcript → how many words a minute the voice speaks (a number)', kw: 'wpm calculator words per minute speaking rate speed voice pace transcript media' },
  { s: 'toolbox', type: 'scriptwriter', icon: 'pen', label: 'Script Writer Agent', hint: 'Prompt and Context in → narration script out (a Variable)', kw: 'script writer narration narrator write text claude voiceover' },
  { s: 'toolbox', type: 'voicebox', icon: 'volume', label: 'VoiceBox', hint: 'Script in → speech → Media node', kw: 'voice voicebox narration narrator speech tts audio script' },
  { s: 'toolbox', type: 'voiceboxpatch', icon: 'volume', label: 'VoiceBox (delay-patch)', hint: 'VoiceBox plus <delay 5s> / <delay 1m> tags: exact silences, joined locally', kw: 'voice voicebox delay patch patched pause silence wait seconds minutes speech tts narration' },
  { s: 'toolbox', type: 'strsplit', icon: 'swap', label: 'String Splitter', hint: 'Splits a text into a List like Python\'s text.split("…"): the separator disappears, nothing is trimmed. Text + separator in, a List Variable out', kw: 'string splitter split separator delimiter list python cut divide tokens csv' },
  { s: 'toolbox', type: 'repeat', icon: 'swap', label: 'Repeat', hint: 'A while loop: Evaluate condition runs a Comparison Operator (wire its True back to Condition); while it is true, Do fires and the loop waits for what it started; when false, On Finish fires', kw: 'repeat while loop condition comparison evaluate do until iterate' },
  { s: 'toolbox', type: 'listiter', icon: 'swap', label: 'List Iterator', hint: 'Goes through a List Variable item by item: each item is put into a Variable, then Next fires. Break stops it, Continue skips ahead, On Finish fires after the last item', kw: 'list iterator loop for each foreach repeat iterate array items next break continue' },
  { s: 'toolbox', type: 'mapiter', icon: 'swap', label: 'Map Iterator', hint: 'Goes through a Map Variable rule by rule: the key and the value are put into two Variables, then Next fires. Break stops it, Continue skips ahead, On Finish fires after the last rule', kw: 'map iterator loop for each foreach repeat iterate dictionary key value pairs next break continue' },
  { s: 'toolbox', type: 'strtransform', icon: 'swap', label: 'String Transformer', hint: 'A text Variable + a Map Variable (key → value rules) in → the text with every key replaced, into a Variable. Match case is off by default', kw: 'string transformer replace find substitute map dictionary key value pronunciation alias phoneme rename abbreviation text regex search' },
  { s: 'toolbox', type: 'fishhealth', icon: 'check', label: 'Fish Audio Health Check', hint: 'Checks the Fish Audio API key and gives the API credit left, as a number Variable. The key can come from a text Variable; On Fail fires if the key is rejected', kw: 'fish audio health check balance credit api key status wallet account test' },
  { s: 'toolbox', type: 'fishprofile', icon: 'mic', label: 'Fish Voice Profile', hint: 'Audio samples (Media nodes) in → a voice on your Fish Audio account → its voice ID out, as a Variable', kw: 'fish audio voice profile clone cloning samples voice id reference instant voice model train' },
  { s: 'toolbox', type: 'fishclone', icon: 'volume', label: 'Fish Voice Clone', hint: 'A script + a Fish voice ID in → speech in that voice → a Media node', kw: 'fish audio voice clone speech tts narration narrator generate script speak s3 pro' },
  { s: 'toolbox', type: 'fishpatch', icon: 'volume', label: 'Fish Patched Generation (delay-patch)', hint: 'Fish Voice Clone plus <delay 5s> / <delay 1m> tags: exact silences Fish Audio cannot make, joined locally', kw: 'fish audio delay patch patched pause silence wait seconds minutes speech tts narration voice clone' },
  { s: 'toolbox', type: 'fishscript', icon: 'type', label: 'Fish Scripting Agent', hint: 'A script (Variable) + extra instructions in → the same script with Fish Audio tags ([break], <slow>…) out, as a Variable', kw: 'fish audio scripting agent script tags pause break long-break slow delay emotion whisper emphasis narration pacing' },
  { s: 'toolbox', type: 'transcribe', icon: 'transcript', label: 'Transcribe', hint: 'Media in → Transcript node out', kw: 'transcribe transcript cohere transcribe 2 speech to text subtitles words' },
  { s: 'toolbox', type: 'research', icon: 'search', label: 'Research Agent', hint: 'Prompt and links in → Context node out', kw: 'research web search links facts notes' },
  { s: 'toolbox', type: 'webcontext', icon: 'globe', label: 'Web Context Agent', hint: 'Link (+ prompt) in → notes from the page, as a Context node', kw: 'web context browser website page link read scrape info facts notes' },
  { s: 'toolbox', type: 'pptx', icon: 'chart', label: 'Presentation Parser → Video Nodes', hint: '.pptx in → a chain of Video nodes (slide picture + notes), beside the timeline', kw: 'presentation parser video nodes powerpoint pptx ppt slides deck presentation keynote notes' },
  { s: 'toolbox', type: 'pptemplate', icon: 'palette', label: 'Presentation as Template', hint: 'Presentation in → an Assets node with its logos and visuals (no duplicates) + one Examples node per slide picture', kw: 'presentation template powerpoint pptx ppt odp keynote slides deck logo logos visuals images extract assets brand branding examples screenshots' },
  { s: 'toolbox', type: 'webapp', icon: 'globe', label: 'Web Interface', hint: 'A professional dashboard page that gives this project buttons, inputs, results and previews from any device, with its own menu pages', kw: 'web interface application app page website frontend form button ui interface mobile phone dashboard remote control http server inputs' },
  { s: 'toolbox', type: 'inwebhook', icon: 'inbox', label: 'Incoming Webhook', hint: 'Receives JSON (and files as base64) from outside and feeds the sub-nodes you wire its outputs to', kw: 'incoming webhook http api request post receive trigger inbox endpoint' },
  { s: 'toolbox', type: 'previewscreen', icon: 'media', label: 'Preview Screen', hint: 'A small TV on the canvas: plays the Remotion live preview, or whatever you wire into its input (a Media / Assets node: video, audio, image). Its right port shows the same on a Web Interface page', kw: 'preview screen tv monitor player play watch listen video audio live remotion' },
  { s: 'toolbox', type: 'framepuller', icon: 'image', label: 'Single-Frame Puller', hint: 'One frame of the video as a picture, at a % of its length (0% first frame, 100% last). Input: Finish → Preview or a Video node; output: an image', kw: 'single frame puller still screenshot thumbnail image picture grab capture percent first last frame remotion' },
  { s: 'toolbox', type: 'base64enc', icon: 'file', label: 'Base64 Encoder', hint: 'A Media / Assets / Transcript / Context node in → JSON {type, data (base64)} into a Variable', kw: 'base64 encode encoder json blob bytes serialize text string file' },
  { s: 'toolbox', type: 'base64dec', icon: 'file', label: 'Base64 Decoder', hint: 'A Variable holding JSON {type, data (base64)} in → a Media / Assets / Transcript / Context node', kw: 'base64 decode decoder json blob bytes deserialize text string file' },
  { s: 'toolbox', type: 'chromakey', icon: 'palette', label: 'Chroma Key', hint: 'Green screen: tune once, many media in → Preview (live) and Render (burned transparent video) outputs per media', kw: 'chroma key green screen greenscreen keying remove background color similarity smoothness spill video effect filter' },
  { s: 'toolbox', type: 'mediasplit', icon: 'scissors', label: 'Media Splitter', hint: 'One media in + timings like (0-30) → one clip per split, each into a Media node', kw: 'media splitter split cut trim clip segments timings seconds ffmpeg' },
  { s: 'toolbox', type: 'mediamerge', icon: 'link', label: 'Media Merger', hint: 'Several Media nodes in → ONE merged media out, with a fixed gap (seconds) between each', kw: 'media merger merge join concatenate combine stitch append audio video clips together gap delay pause' },
  { s: 'toolbox', type: 'transmod', icon: 'transcript', label: 'Transcript One-Way Modulator', hint: 'A transcript in + a whole-number Modulation Value → a coarser transcript with the same timing: every N cues merged into one (word-by-word + 5 = 5-word cues; sentences + 2 = two sentences per cue)', kw: 'transcript one-way modulator modulation modulate merge group combine words sentences cues srt word by word coarser sentence subtitle regroup' },
  { s: 'toolbox', type: 'mediainject', icon: 'timer', label: 'Media Injector Agent', hint: 'A Transcript (SRT) with <delay N> tags in → the same media with those pauses inserted + its shifted transcript; an agent can place the pauses for you', kw: 'media injector inject insert pause pauses delay delays silence gap breath break transcript srt timing ffmpeg agent' },
  { s: 'toolbox', type: 'transcriptsplit', icon: 'scissors', label: 'Transcript Splitter Agent', hint: 'An agent suggests chapters for a transcript (or select IN/OUT yourself) → one Transcript node per split, on the same file', kw: 'transcript splitter split chapters agent cut select in out mark segments' },
  { s: 'toolbox', type: 'outwebhook', icon: 'upload', label: 'Outgoing Webhook', hint: 'Sends an HTTP request when triggered (e.g. by Finish → Preview / Render), with project data like $$project$$ and the latest video', kw: 'outgoing webhook http api request post send notify slack n8n zapier make callback video' },
  { s: 'toolbox', type: 'startup', icon: 'spark', label: 'Startup Trigger', hint: 'Fires On Finish automatically each time this project is opened (one chain at a time)', kw: 'startup trigger start open load boot init auto begin project opened' },
  { s: 'toolbox', type: 'truevalue', icon: 'check', label: 'True', hint: 'A Variable of type true/false that holds true (shown green). Same input and give ports as a Variable', kw: 'true boolean yes on constant variable' },
  { s: 'toolbox', type: 'falsevalue', icon: 'x', label: 'False', hint: 'A Variable of type true/false that holds false (shown red). Same input and give ports as a Variable', kw: 'false boolean no off constant variable' },
  { s: 'toolbox', type: 'variable', icon: 'box', label: 'Variable', hint: 'A value (text, number, true/false, choice or file) that locks to the input you wire it to; can be set by a webhook or MCP tool', kw: 'variable value constant text number boolean true false data' },
  { s: 'toolbox', type: 'setvalue', icon: 'pen', label: 'Set Value', hint: 'A value typed into the node (text, number, true / false, choice, file) → into a Variable when triggered', kw: 'set value constant hardcoded fixed literal text number boolean choice file string variable' },
  { s: 'toolbox', type: 'randomnumber', icon: 'swap', label: 'Random Number', hint: 'A random whole number between min and max (both included) → into a Variable', kw: 'random number rng dice roll between min max integer chance' },
  { s: 'toolbox', type: 'arithmetic', icon: 'plus', label: 'Arithmetic Operator', hint: 'Whole-number Variables in → + − × ÷ → the result into a Variable', kw: 'arithmetic operator math calculate add subtract multiply divide plus minus times sum integer number counter' },
  { s: 'toolbox', type: 'compare', icon: 'swap', label: 'Comparison Operator', hint: 'Compares Variables of the same type → fires True or False', kw: 'comparison compare operator condition if else equal greater less true false branch logic' },
  { s: 'toolbox', type: 'delay', icon: 'timer', label: 'Delay', hint: 'Waits X seconds / minutes / hours in the background, then fires On Finish: for loops and timed chains', kw: 'delay wait timer sleep pause loop repeat interval schedule cron every' },
  { s: 'toolbox', type: 'shellcmd', icon: 'terminal', label: 'Run Shell Command', hint: 'Runs a shell command when triggered (command typed in the node, or wired in); On Finish / On Fail by exit code', kw: 'run shell command bash terminal script exec execute cli sh process' },
  { s: 'toolbox', type: 'mcpserver', icon: 'plug', label: 'MCP Server', hint: 'Turns this project into an MCP server that AI clients (Claude, …) can use', kw: 'mcp server model context protocol ai agent claude expose serve api' },
  { s: 'toolbox', type: 'glbmaker', icon: 'cube', label: 'GLB Agent', hint: 'Prompt, Context, Examples in → an animated .glb (Blender) as an Assets node', kw: 'glb maker blender 3d model animation gltf mesh object' },
  { s: 'toolbox', type: 'templategen', icon: 'flask', label: 'Template Generator Agent', hint: 'Takes what a Video node takes → a previewable Template node with an example scene of X seconds', kw: 'template generator generate example remotion scene sample reference' },
  { s: 'toolbox', type: 'recorder', icon: 'record', label: 'Recorder', hint: 'Record audio and/or video with your mic and camera → saved to Files → Videos', kw: 'recorder record recording microphone mic camera webcam audio video capture voice' },
  { s: 'toolbox', type: 'autocut', icon: 'scissors', label: 'Autocut Agent', hint: 'Media + word transcript in → proposes cuts (fillers, false starts, and anything you tell it to cut by saying “Autocut agent, …”) → you approve → trimmed media', kw: 'autocut cut trim filler uh um ah silence remove edit' },
  ...[
    ['prompt', 'prompt text instruction describe command'], ['context', 'context background info notes text paste images screenshot links urls'],
    ['media', 'media audio video file source mp3 mp4 wav input'], ['transcript', 'transcript srt subtitles words text'],
    ['examples', 'examples images references photos pictures'], ['assets', 'assets logo files images'], ['brand', 'brand colors fonts logo palette style guidelines'],
    ['skill', 'skill skills md markdown instructions recipe'], ['music', 'background track music audio song soundtrack'], ['sfx', 'sound pack effect effects sfx audio sensory uisfx'], ['template', 'template remotion code paste clip sceneclaw saved scene reuse as is verbatim tsx'],
    ['mcptool', 'mcp tool server ai agent claude parameter expose function'],
  ].map(([type, kw]) => ({ s: 'attach', type, icon: ATTACH_ICON[type], label: ATTACH_LABEL[type], hint: ATTACH_HINT[type], kw })),
];
const ALL = ITEMS.map((t) => ({ ...t, s: MOVE[t.type] || t.s }));
const base = (f) => String(f || '').split('/').pop();
const haystack = (n) => [nodeTitle(n), isAttachment(n) ? ATTACH_LABEL[n.type] : n.type, n.data?.text, n.data?.videoFile, n.data?.file, ...(n.data?.files || []).map(base), n.data?.style, n.data?.transcriptFile].filter(Boolean).join(' ').toLowerCase();
const matches = (text, q) => q.toLowerCase().split(/\s+/).filter(Boolean).every((t) => text.includes(t));
const Plus = () => (<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.5v11M2.5 8h11" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>);

// One card. memo + the steady `on` functions: moving to another card redraws the two that change, not the whole list.
const Card = memo(function Card({ i, active, c, icon, title, sub, tag, cls = '', q, drag, on }) {
  return (<button data-i={i} {...(drag ? { draggable: true, onDragStart: (e) => on.dragStart(e, i), onDragEnd: on.dragEnd } : {})} className={`nl-card ${active ? 'active' : ''} ${cls}`} style={{ '--c': c, '--i': i }} role="menuitem" onPointerMove={() => on.over(i)} onFocus={() => on.over(i)} onClick={() => on.run(i)}>
    <span className="nl-tile"><Icon name={icon} size={21} /></span><span className="nl-txt">{tag && <i>{tag}</i>}<b><Hit text={title} q={q} /></b><small>{sub}</small></span></button>);
});
const REACH = 200; // px around a card in which the pointer's light can touch it (the CSS gradients end at ~160)

// The "+ Nodes" button (bottom-left of the canvas). Sections: Timeline, Toolbox, Sub-nodes (attachments), Annotation; search spans all of them.
// where an element sits inside a (positioned) box, ignoring transforms, so a running entrance animation does not shift the result
const offsetIn = (el, box) => { let x = 0, y = 0; for (let e = el; e && e !== box; e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop; } return { x, y, w: el.offsetWidth, h: el.offsetHeight }; };
const putOver = (mark, el, box) => { if (!mark) return; if (!el) { mark.style.opacity = 0; return; } const o = offsetIn(el, box); mark.style.opacity = 1; for (const k of ['x', 'y', 'w', 'h']) mark.style.setProperty(`--${k}`, `${o[k]}px`); };
// the searched words, underlined in a card's name
const Hit = ({ text, q }) => { const w = q.trim().split(/\s+/).filter(Boolean).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')); if (!w.length) return text; return String(text).split(new RegExp(`(${w.join('|')})`, 'ig')).map((x, k) => (k % 2 ? <mark key={k}>{x}</mark> : x)); };

export default function AddMenu({ onAdd, onAnnotate, selectedLabel, nodes = [], onFocus, onAddPreset, onAddClip, onAddTemplate, onManagePresets, onSharePreset }) {
  const [open, setOpen] = useState(false); const [q, setQ] = useState(''); const [tab, setTab] = useState('timeline'); const [active, setActive] = useState(0);
  const ref = useRef(); const pop = useRef(); const input = useRef(); const [dragging, setDragging] = useState(false); const [glob, setGlob] = useState({ presets: null, clips: null });
  const body = useRef(); const stage = useRef(); const glide = useRef(); const rail = useRef(); const pill = useRef(); const byKey = useRef(false); const lightRaf = useRef(0); const [dir, setDir] = useState(1);
  const close = () => { setOpen(false); setQ(''); };
  const goTab = (id) => { const at = (x) => SECTIONS.findIndex((s) => s.id === x); setDir(at(id) < at(tab) ? -1 : 1); setTab(id); setQ(''); if (body.current) body.current.scrollTop = 0; };
  useEffect(() => {
    const h = (e) => !ref.current?.contains(e.target) && !pop.current?.contains(e.target) && !e.target.closest?.('.ask') && close(); // a question asked from here belongs to it
    const k = (e) => {
      if (e.key === 'Escape' && !document.querySelector('.ask')) close();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen(true); setTimeout(() => input.current?.focus(), 0); }
    };
    window.addEventListener('pointerdown', h, true); window.addEventListener('mousedown', h, true); window.addEventListener('keydown', k);
    return () => { window.removeEventListener('pointerdown', h, true); window.removeEventListener('mousedown', h, true); window.removeEventListener('keydown', k); };
  }, []);
  const loadGlob = () => { api.presets().then((presets) => setGlob((g) => ({ ...g, presets }))).catch(() => setGlob((g) => ({ ...g, presets: [] }))); api.clips().then((clips) => setGlob((g) => ({ ...g, clips }))).catch(() => setGlob((g) => ({ ...g, clips: [] }))); };
  useEffect(() => { if (open) { setTimeout(() => input.current?.focus(), 0); loadGlob(); } }, [open]);
  // managing a saved node right on its row: rename, delete (and share, for nodes and groups)
  const manage = {
    rename: async (x) => { const n = await askText('Rename', { value: x.raw.name, ok: 'Rename' }); if (n && n.trim()) { try { await (x.kind === 'preset' ? api.renamePreset(x.raw.id, n.trim()) : api.renameClip(x.raw.id, n.trim())); loadGlob(); } catch (e) { toast('Could not rename', e.message, 'error'); } } },
    del: async (x) => { if (!(await ask(`Delete “${x.t.label}” from Global?`, { text: 'Nodes already added from it are not affected.', ok: 'Delete', danger: true }))) return; try { await (x.kind === 'preset' ? api.deletePreset(x.raw.id) : api.deleteClip(x.raw.id)); toast('Deleted', x.t.label); loadGlob(); } catch (e) { toast('Could not delete', e.message, 'error'); } },
    share: (x) => { close(); onSharePreset?.(x.raw); },
  };
  useEffect(() => setActive(0), [q, tab]);

  const searching = !!q.trim();
  const items = useMemo(() => ALL.filter((t) => (searching ? matches(`${t.label} ${t.hint} ${t.kw}`.toLowerCase(), q) : t.s === tab)), [q, tab]);
  const found = useMemo(() => (searching ? nodes.filter((n) => matches(haystack(n), q)).slice(0, 6) : []), [q, nodes]);
  // everything saved to Global, as rows: node presets, SceneClaw clips, saved templates
  const globals = useMemo(() => {
    const row = (g, group, icon, label, hint, pick, kw = '', raw = null, kind = '') => ({ g, group, raw, kind, t: { s: 'global', icon, label, hint, kw, pick } });
    const all = [
      ...(glob.presets || []).map((p) => row(p.id, 'Nodes and node groups', p.type === 'group' ? 'copy' : 'archive', presetLabel(p), presetHint(p), (at) => onAddPreset?.(p, at), p.type, p, 'preset')),
      ...(glob.clips || []).filter((c) => !c.template).map((c) => row(c.id, 'SceneClaw clips', 'film', c.name, `${c.type} · ${c.durationSec}s`, (at) => onAddClip?.(c, at), '', c, 'clip')),
      ...(glob.clips || []).filter((c) => c.template).map((c) => row(c.id, 'Saved templates', 'puzzle', c.name, c.static ? 'static template' : `template · ${c.durationSec}s`, (at) => onAddTemplate?.(c, at), '', c, 'clip')),
    ];
    return searching ? all.filter((x) => matches(`${x.t.label} ${x.t.hint} ${x.group} ${x.t.kw}`.toLowerCase(), q)) : tab === 'global' ? all : [];
  }, [glob, q, tab, searching]);
  const list = [...items.map((t) => ({ kind: 'add', t })), ...globals.map((x) => ({ kind: 'global', t: x.t })), ...found.map((n) => ({ kind: 'node', n }))];
  const run = (it) => { if (!it) return; close(); if (it.kind === 'add') (it.t.s === 'annotation' ? onAnnotate(it.t.type) : onAdd(it.t.type)); else if (it.kind === 'global') it.t.pick(); else onFocus(it.n.id); };
  // the arrows move by position on screen (the list has two columns); PageUp / PageDown switch the section
  const step = (dx, dy) => {
    const box = stage.current; if (!box) return; const all = [...box.querySelectorAll('[data-i]')].map((el) => ({ i: Number(el.dataset.i), ...offsetIn(el, box) })); const c = all.find((o) => o.i === active); if (!c) { setActive(0); return; }
    const to = all.filter((o) => (dy ? (dy > 0 ? o.y >= c.y + c.h - 2 : o.y + o.h <= c.y + 2) : Math.abs(o.y - c.y) < 6 && (o.x - c.x) * dx > 0)).sort((m, n) => (Math.abs(m.y - c.y) - Math.abs(n.y - c.y)) || (Math.abs(m.x - c.x) - Math.abs(n.x - c.x)))[0];
    if (to) { byKey.current = true; setActive(to.i); }
  };
  const onKey = (e) => {
    const go = { ArrowDown: [0, 1], ArrowUp: [0, -1], ...(searching ? {} : { ArrowLeft: [-1, 0], ArrowRight: [1, 0] }) }[e.key]; // while there is text, left / right belong to the text cursor
    if (go) { e.preventDefault(); step(...go); }
    else if (e.key === 'PageDown' || e.key === 'PageUp') { e.preventDefault(); const n = SECTIONS.length; const at = SECTIONS.findIndex((x) => x.id === tab); goTab(SECTIONS[(at + (e.key === 'PageDown' ? 1 : n - 1)) % n].id); }
    else if (e.key === 'Enter') { e.preventDefault(); run(list[active]); }
  };
  // the highlight and the section pill sit over the active card / section; CSS makes them glide there
  const place = () => {
    const el = stage.current?.querySelector(`[data-i="${active}"]`); putOver(glide.current, el, stage.current); putOver(pill.current, searching ? null : rail.current?.querySelector('.on'), rail.current);
    if (byKey.current && el) { byKey.current = false; el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  };
  const placeRef = useRef(place); placeRef.current = place;
  useLayoutEffect(() => { if (open) place(); });
  useEffect(() => { if (!open || !stage.current) return undefined; const ro = new ResizeObserver(() => placeRef.current()); ro.observe(stage.current); return () => { ro.disconnect(); cancelAnimationFrame(lightRaf.current); lightRaf.current = 0; }; }, [open]);
  // the light around the pointer: the cards near it get its position relative to themselves, so the edges of the neighbours light up too. The ones it cannot reach are
  // left alone (moved out of the light once). Everything is measured here, where the layout is up to date, and only written in the frame.
  const light = (e) => { if (lightRaf.current || !body.current) return; const { clientX: x, clientY: y } = e; const b = body.current;
    const cards = [...b.querySelectorAll('.nl-card')].map((el) => { const o = el.getBoundingClientRect(); return [el, x - o.left, y - o.top, x > o.left - REACH && x < o.right + REACH && y > o.top - REACH && y < o.bottom + REACH]; });
    lightRaf.current = requestAnimationFrame(() => { lightRaf.current = 0;
      for (const [el, mx, my, near] of cards) { if (!near && !el._near) continue; el._near = near; el.style.setProperty('--mx', near ? `${mx}px` : '-400px'); el.style.setProperty('--my', near ? `${my}px` : '-400px'); } b.dataset.lit = ''; }); };
  const unlight = () => { cancelAnimationFrame(lightRaf.current); lightRaf.current = 0; if (body.current) delete body.current.dataset.lit; };
  const color = (s) => SECTIONS.find((x) => x.id === s)?.color;
  const cur = SECTIONS.find((x) => x.id === tab); const count = (id) => (id === 'global' ? (glob.presets?.length || 0) + (glob.clips?.length || 0) : ALL.filter((t) => t.s === id).length);
  // drag a row onto the canvas: the drawer fades out of the way, the drop is handled by the canvas (App.jsx)
  const on = useSteady().fns('cards', { over: (i) => { if (i !== active) setActive(i); }, run: (i) => run(list[i]),
    dragStart: (e, i) => { const { t } = list[i]; e.dataTransfer.setData(NODE_DRAG, t.type || t.label); e.dataTransfer.effectAllowed = 'copy'; setDrag({ run: (at) => (t.pick ? t.pick(at) : onAdd(t.type, at)) }); setTimeout(() => setDragging(true), 0); },
    dragEnd: (e) => { setDrag(null); setDragging(false); if (e.dataTransfer?.dropEffect !== 'none') close(); } }); // a cancelled drag (Esc, or dropped outside the canvas) keeps the drawer open
  const nodeIcon = (n) => (isAttachment(n) ? ATTACH_ICON[n.type] : n.type === 'transition' ? 'swap' : isTerminal(n) ? (n.type === 'start' ? 'play' : 'stop') : 'play'); const nodeKind = (n) => (isAttachment(n) ? ATTACH_LABEL[n.type] : n.type);
  const card = (i, key, props) => <Card key={key} i={i} active={i === active} q={q} on={on} {...props} />;
  const row = (t, i, cls) => card(i, t.type || t.label, { c: TONE[t.type]?.c || color(t.s), icon: TONE[t.type]?.icon || t.icon, title: t.label, sub: t.hint, tag: searching && t.s !== 'global' ? SECTIONS.find((x) => x.id === t.s)?.label : '', cls, drag: t.s !== 'annotation' });
  const groups = [...new Set(globals.map((x) => x.group))];

  // the detail strip shows the card you are on, with its whole description
  const now = list[active]; const spot = !now ? null : now.kind === 'node' ? { c: '#a3a3ad', icon: nodeIcon(now.n), title: nodeTitle(now.n), text: `Already on the canvas (${nodeKind(now.n)}): go to it.${now.n.data?.text ? ` ${now.n.data.text.slice(0, 200)}` : ''}`, wires: '' }
    : { c: TONE[now.t.type]?.c || color(now.t.s), icon: TONE[now.t.type]?.icon || now.t.icon, title: now.t.label, text: now.t.hint, wires: now.t.s === 'annotation' ? '' : now.t.s === 'attach' ? 'out' : 'in out' };
  const sectionCount = (id) => (!searching ? count(id) : id === 'global' ? globals.length : items.filter((t) => t.s === id).length);

  return (<div className="am" ref={ref}>
    <button className={`am-btn ${open ? 'open' : ''}`} onClick={() => (open ? close() : setOpen(true))} aria-haspopup="menu" aria-expanded={open} title="Add nodes (Ctrl+K)"><Plus /> Nodes</button>
    {open && createPortal(<div className={`nl${dragging ? ' dragging' : ''}`} role="menu" ref={pop} style={{ '--nc': spot?.c || cur.color, '--sc': cur.color }}>
      <div className="nl-search">
        <Icon name="search" size={19} />
        <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} placeholder="Search nodes, tools and saved nodes…" aria-label="Search" />
        {q && <button className="ghost mini" onClick={() => { setQ(''); input.current?.focus(); }} title="Clear the search">Clear</button>}
        <button className="nl-ic" onClick={close} title="Close (Esc)" aria-label="Close"><Icon name="x" size={14} /></button>
      </div>
      <div className="nl-main">
        <div className="nl-rail" role="tablist" aria-label="Sections" ref={rail}><span className="nl-pill" ref={pill} />
          {SECTIONS.map((x) => { const n = sectionCount(x.id); const on = !searching && tab === x.id; return (<button key={x.id} role="tab" aria-selected={on} aria-label={x.label} title={x.label} className={`${on ? 'on' : ''} ${searching && !n ? 'none' : ''}`} style={{ '--c': x.color }} onClick={(e) => { goTab(x.id); if (e.detail) input.current?.focus(); }}><Icon name={x.icon} size={18} /><span className="nl-rlabel">{x.label}</span><em>{n}</em></button>); })}</div>
        <div className="nl-body" ref={body} onPointerMove={light} onPointerLeave={unlight}><div className="nl-stage" ref={stage} style={{ '--dir': dir }}>
          <span className="nl-glide" ref={glide} />
          <React.Fragment key={searching ? 'search' : tab}>
            {!searching && <div className="nl-head"><h3>{cur.label}</h3><p>{cur.hint}</p></div>}
            {!searching && tab === 'global' && <button className="nl-import" onClick={() => { close(); onManagePresets?.(); }}><Icon name="download" size={15} /> Manage Global nodes · import a .json / .zip…</button>}
            {items.length > 0 && <div className="nl-grid">{items.map((t) => row(t, list.findIndex((x) => x.t === t)))}</div>}
            {groups.map((g) => (<React.Fragment key={g}><div className="nl-group">{g}</div><div className="nl-grid">{globals.filter((x) => x.group === g).map((x) => (<div className="nl-cell" key={g + x.g}>{row(x.t, list.findIndex((y) => y.t === x.t), 'saved')}
              <div className="nl-acts">
                {x.kind === 'preset' && <button className="nl-ic" title="Share as a .json / .zip file" onClick={() => manage.share(x)}><Icon name="upload" size={14} /></button>}
                <button className="nl-ic" title="Rename" onClick={() => manage.rename(x)}><Icon name="edit" size={14} /></button>
                <button className="nl-ic danger" title="Delete from Global" onClick={() => manage.del(x)}><Icon name="trash" size={14} /></button></div></div>))}</div></React.Fragment>))}
            {!searching && tab === 'global' && glob.presets && glob.clips && !globals.length && <div className="nl-empty"><b>Nothing saved to Global yet</b>Right-click a node (or a selection of nodes) and choose “Save to Global”.</div>}
            {searching && found.length > 0 && <><div className="nl-group">On the canvas</div><div className="nl-grid">{found.map((n) => card(list.findIndex((x) => x.n === n), n.id, { c: '#a3a3ad', icon: nodeIcon(n), title: nodeTitle(n), sub: `${nodeKind(n)}${n.data?.text ? ` · ${n.data.text.slice(0, 40)}` : ''}` }))}</div></>}
            {searching && !list.length && <div className="nl-empty"><b>Nothing matches “{q}”</b>Try a shorter word, or pick a section on the left.</div>}
          </React.Fragment>
        </div></div>
      </div>
      {spot && <div className="nl-spot">
        <div className="nl-wired" aria-hidden="true">{['in', 'out'].filter((w) => spot.wires.includes(w)).map((w) => <React.Fragment key={w}><span className={`nl-wire ${w}`} /><span className={`nl-port ${w}`} /></React.Fragment>)}<span className="nl-tile" key={spot.title}><Icon name={spot.icon} size={27} /></span></div>
        <div className="nl-info" key={`t-${spot.title}`}><b>{spot.title}</b><p>{spot.text}</p></div></div>}
      <div className="nl-foot">
        <span>{searching ? (selectedLabel ? `Sub-nodes are added to “${selectedLabel}”` : 'Sub-nodes need a selected node') : tab === 'annotation' ? 'Pick a tool, then draw on the canvas (Esc to finish)' : tab === 'global' ? 'Click a saved node to add it to this project' : tab === 'attach' ? (selectedLabel ? `Added as a sub-node of “${selectedLabel}”` : 'Select a node first: sub-nodes belong to a node') : tab === 'timeline' ? (selectedLabel ? `Inserted after “${selectedLabel}”` : 'Select a node to insert after it') : tab === 'mcp' ? 'Placed freely on the canvas · an MCP Tool attaches to a selected MCP Server' : 'Placed freely on the canvas, outside the timeline'}</span>
        <span className="nl-keys"><span><kbd>↵</kbd>{now?.kind === 'node' ? 'go to it' : 'add'}</span><span><kbd>↑</kbd><kbd>↓</kbd>move</span><span><kbd>PgUp</kbd><kbd>PgDn</kbd>section</span><span>or drag onto the canvas</span></span>
      </div>
    </div>, document.body)}
  </div>);
}
