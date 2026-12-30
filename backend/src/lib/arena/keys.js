// The keys and the other settings of the game. Kept in this browser only (localStorage), so they are still there the next time.
export const ACTIONS = [
  ['forward', 'Move forward', ['KeyW', 'ArrowUp']], ['back', 'Move back', ['KeyS', 'ArrowDown']], ['left', 'Move left', ['KeyA', 'ArrowLeft']], ['right', 'Move right', ['KeyD', 'ArrowRight']],
  ['rope', 'Rope: click to throw it or let go, hold to be pulled', ['Space', 'KeyQ']], ['jump', 'Jump (in the jet: faster)', ['ShiftLeft']],
  ['shoot', 'Shoot', ['Mouse0']], ['aim', 'Aim (hold it)', ['Mouse2']], ['weapons', 'Choose a weapon (hold it)', ['KeyE']], ['axe', 'Pickaxe, and back to the weapon', ['KeyF']], ['slow', 'Time travel: only you still move', ['KeyC']],
  ['gun0', 'Take the blaster', ['Digit1']], ['gun1', 'Take the rocket launcher', ['Digit2']], ['gun2', 'Take the sniper rifle', ['Digit3']], ['gun3', 'Take the scatter gun', ['Digit4']], ['gun4', 'Take the rocket swarm', ['Digit5']], ['gun5', 'Take the black hole', ['Digit6']], ['gun6', 'Take the agent thrower', ['Digit7']], ['gun7', 'Take the rope gun', ['Digit8']], ['gun8', 'Take the portal gun', ['Digit9']], ['full', 'Full screen', ['KeyG']], ['pause', 'Pause', ['KeyP']],
];
// What the picture is made of: everything that can be left out to make the game faster [id, name, what it is]
export const LOOKS = [
  ['glow', 'Glow', 'The light around everything bright'], ['smooth', 'Smooth edges', 'Off: a simpler way, a little rougher'], ['screens', 'Screens on the towers', 'The nodes, your texts, pictures, chat and live screens'],
  ['far', 'The city around', 'The towers, the wall of light and the airships outside'], ['wet', 'Wet streets', 'The city stands upside down in the road'], ['tv', 'Your video on the TVs', 'The latest render plays in the rooms. Off: only a picture of it'], ['signs', 'Holograms and signs', 'Neon words and pictures, the fish and the crab of light'], ['traffic', 'Traffic', 'Flying cars, lights and search beams'], ['sparks', 'All sparks and smoke', 'Off: only a few of them'], ['motion', 'Speed effects', 'Shaking, speed lines and the wider view'],
];
const HEAVY = ['tv', 'wet', 'glow', 'smooth', 'signs', 'traffic', 'sparks'];
export const choose = (picture) => { settings.picture = picture; settings.sharp = picture === 'low' ? 60 : 100; for (const [id] of LOOKS) if (HEAVY.includes(id)) settings[id] = picture !== 'low'; keep(); };
const NAME = 'sc-arena', fresh = () => ({ keys: Object.fromEntries(ACTIONS.map(([id, , k]) => [id, [k[0] || '', k[1] || '']])), version: 4, mouse: 1, invert: false, sound: true, music: true, picture: 'auto', sharp: 100, limit: 60, fps: false, hard: 'normal', ...Object.fromEntries(LOOKS.map(([id]) => [id, true])) });
export const settings = fresh();
try {
  const s = JSON.parse(localStorage.getItem(NAME)) || {}, code = (c) => typeof c === 'string' && c.length < 30;
  if (!(s.version >= 2) && s.keys) { // kept before there were weapons: E, F and C did something else then. Keys that were never changed get the new ones; a changed key stays, unless the action has another one
    for (const [id, was] of [['rope', 'Mouse2,KeyE'], ['down', 'KeyC,'], ['shoot', 'Mouse0,KeyF']]) if (String(s.keys[id]) === was) delete s.keys[id];
    for (const code of ['KeyE', 'KeyF', 'KeyC']) for (const k of Object.values(s.keys)) if (Array.isArray(k) && k.includes(code)) { if (k.filter(Boolean).length > 1) k[k.indexOf(code)] = ''; else for (const n of Object.values(settings.keys)) if (n[0] === code) n[0] = ''; }
  }
  if (!(s.version >= 3) && s.keys) { for (const k of Object.values(s.keys)) if (Array.isArray(k)) for (const i of [0, 1]) if (['Space', 'Mouse2', 'KeyQ', 'KeyE'].includes(k[i])) k[i] = ''; delete s.keys.jump; delete s.keys.down; s.keys.rope = ['Space', 'KeyQ']; s.keys.aim = ['Mouse2', '']; } // the rope is on Space and the right click aims, also for who played before
  if (!(s.version >= 4) && Array.isArray(s.keys?.weapons) && s.keys.weapons.includes('KeyF')) { for (const k of Object.values(s.keys)) if (Array.isArray(k)) for (const i of [0, 1]) if (k[i] === 'KeyE') k[i] = ''; s.keys.weapons[s.keys.weapons.indexOf('KeyF')] = 'KeyE'; } // E opens the weapons, F is the pickaxe's; keys of one's own choice stay
  for (const [id] of ACTIONS) { const k = s.keys?.[id]; if (Array.isArray(k)) settings.keys[id] = [0, 1].map((i) => (code(k[i]) ? k[i] : '')); }
  if (s.keys) for (const [id] of ACTIONS) if (!s.keys[id]) settings.keys[id] = settings.keys[id].map((c) => (Object.entries(settings.keys).some(([n, k]) => n !== id && s.keys[n] && k.includes(c)) ? '' : c)); // an action that is new since then does not take a key that already does something
  if (s.mouse >= .2 && s.mouse <= 3) settings.mouse = s.mouse; for (const b of ['invert', 'sound', 'music', 'fps', ...LOOKS.map(([id]) => id)]) if (typeof s[b] === 'boolean') settings[b] = s[b]; if (['auto', 'high', 'low'].includes(s.picture)) settings.picture = s.picture; if (s.sharp >= 40 && s.sharp <= 100) settings.sharp = s.sharp; if ([30, 60].includes(s.limit)) settings.limit = s.limit; if (['easy', 'normal', 'hard'].includes(s.hard)) settings.hard = s.hard;
} catch { /* nothing kept, or storage is blocked */ }
export const keep = () => { try { localStorage.setItem(NAME, JSON.stringify(settings)); } catch { /* storage is blocked: they last until the game closes */ } };
export const resetKeys = () => { settings.keys = fresh().keys; keep(); };

// One key does one thing: giving it to an action takes it away from the other one. Gives back the name of that other action, or ''.
export function assign(id, slot, code) {
  let from = ''; for (const [a, name] of ACTIONS) for (const i of [0, 1]) if (settings.keys[a][i] === code && !(a === id && i === slot)) { settings.keys[a][i] = ''; if (a !== id) from = name; }
  settings.keys[id][slot] = code; keep(); return from;
}

let layout = null; navigator.keyboard?.getLayoutMap?.().then((m) => { layout = m; }).catch(() => {}); // what is printed on this keyboard (KeyW is "Z" on a French one)
const WORDS = { Mouse0: 'Left click', Mouse1: 'Middle click', Mouse2: 'Right click', Mouse3: 'Mouse back', Mouse4: 'Mouse forward', Space: 'Space', ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift', ControlLeft: 'Left Ctrl', ControlRight: 'Right Ctrl', AltLeft: 'Left Alt', AltRight: 'Right Alt', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };
export const label = (code) => (!code ? '–' : WORDS[code] || layout?.get(code)?.toUpperCase() || code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num '));
export const first = (id) => label(settings.keys[id].find(Boolean));

const down = new Set(); export const touch = { x: 0, y: 0, held: new Set() };
export const press = (code) => { down.add(code); return ACTIONS.find(([id]) => settings.keys[id].includes(code))?.[0] || ''; };
export const release = (code) => down.delete(code);
export const letGo = () => { down.clear(); touch.held.clear(); touch.x = touch.y = 0; };
export const held = (id) => touch.held.has(id) || settings.keys[id].some((c) => c && down.has(c));
