// The colour of every node type, shared by the “+ Nodes” drawer and the canvas.
// per-node colour + icon (falls back to the section's colour / the node's own icon): True is green, False red, and so on
export const TONE = {
  truevalue: { c: '#22c55e', icon: 'check' }, falsevalue: { c: '#ef4444', icon: 'x' }, variable: { c: '#38bdf8', icon: 'box' }, setvalue: { c: '#fbbf24', icon: 'pen' },
  randomnumber: { c: '#e879f9', icon: 'star' }, arithmetic: { c: '#facc15', icon: 'plus' }, compare: { c: '#60a5fa', icon: 'sliders' }, repeat: { c: '#fb923c', icon: 'refresh' },
  listiter: { c: '#2dd4bf', icon: 'list' }, mapiter: { c: '#22d3ee', icon: 'grid' }, strtransform: { c: '#a78bfa', icon: 'type' }, strsplit: { c: '#f472b6', icon: 'scissors' },
  // timeline
  video: { c: '#7c5cff' }, manim: { c: '#3b82f6' }, three: { c: '#14b8a6' }, hyperframes: { c: '#f43f5e' }, transition: { c: '#f59e0b' },
  // agents + toolbox
  transmod: { c: '#a3e635' }, agentnode: { c: '#e879f9' }, slidegen: { c: '#fb7185' }, vdesktop: { c: '#22d3ee' }, screencast: { c: '#2dd4bf' }, planner: { c: '#c084fc' }, wpm: { c: '#94a3b8' }, actionsync: { c: '#0ea5e9' }, scriptwriter: { c: '#f472b6' }, voicebox: { c: '#fb923c' }, voiceboxpatch: { c: '#fdba74' }, research: { c: '#60a5fa' }, webcontext: { c: '#38bdf8' }, templategen: { c: '#a78bfa' },
  glbmaker: { c: '#2dd4bf' }, autocut: { c: '#f87171' }, transcriptsplit: { c: '#fbbf24' }, mediainject: { c: '#34d399' }, transcribe: { c: '#818cf8' },
  pptx: { c: '#fb7185' }, pptemplate: { c: '#c084fc' }, previewscreen: { c: '#22d3ee' }, framepuller: { c: '#4ade80' }, base64enc: { c: '#94a3b8' }, base64dec: { c: '#cbd5e1' },
  chromakey: { c: '#22c55e' }, mediasplit: { c: '#f97316' }, mediamerge: { c: '#06b6d4' }, recorder: { c: '#ef4444' },
  // fish audio
  fishhealth: { c: '#4ade80' }, fishprofile: { c: '#06b6d4' }, fishclone: { c: '#8b5cf6' }, fishpatch: { c: '#a78bfa' }, fishscript: { c: '#f472b6' },
  // mcp / http
  inwebhook: { c: '#38bdf8' }, outwebhook: { c: '#fb923c' }, webapp: { c: '#a78bfa' }, mcpserver: { c: '#2dd4bf' },
  // sub-nodes
  prompt: { c: '#fbbf24' }, context: { c: '#60a5fa' }, media: { c: '#f472b6' }, transcript: { c: '#818cf8' }, examples: { c: '#34d399' }, assets: { c: '#fb923c' }, brand: { c: '#e879f9' },
  skill: { c: '#facc15' }, music: { c: '#a78bfa' }, sfx: { c: '#22d3ee' }, template: { c: '#2dd4bf' }, mcptool: { c: '#38bdf8' },
  // annotation
  text: { c: '#f1f5f9' }, rect: { c: '#60a5fa' }, circle: { c: '#f472b6' }, reroute: { c: '#fbbf24' }, pen: { c: '#ff5c7a' },
  delay: { c: '#f59e0b', icon: 'timer' }, shellcmd: { c: '#4ade80', icon: 'terminal' }, startup: { c: '#34d399', icon: 'play' },
};

// Canvas: React Flow puts the node type in the wrapper's class name, so each type gets its colour as --c (used by canvas-nodes.css).
const CANVAS = { ...Object.fromEntries(Object.entries(TONE).map(([t, v]) => [t, v.c])), start: '#34d399', finish: '#f472b6' };
const ENGINES = ['manim', 'three', 'hyperframes']; // a Video node drawn by another engine keeps the type "video"
export const toneOf = (n) => (ENGINES.includes(n?.data?.engine) ? CANVAS[n.data.engine] : CANVAS[n?.type]) || '#8b6cff';
export function installNodeTones() {
  if (document.getElementById('node-tones')) return;
  const el = document.createElement('style'); el.id = 'node-tones';
  el.textContent = Object.entries(CANVAS).map(([t, c]) => `.react-flow__node-${t}{--c:${c}}`).join('') + ENGINES.map((e) => `.react-flow__node:has(> .video-node.${e}){--c:${CANVAS[e]}}`).join('');
  document.head.append(el);
}
