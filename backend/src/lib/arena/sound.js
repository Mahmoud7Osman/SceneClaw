// Every sound is made here, by the browser: there are no sound files.
import { settings } from './keys.js';
let ac = null, pitch = 1, out, fx, outer, wall, thick = 0, bus, music, noise, motor, timer = 0, at = 0, beat = 0, heat = 0;
const now = () => ac.currentTime, R = Math.random;
export function start() {
  if (ac) { ac.resume(); return; } const AC = window.AudioContext; if (!AC) return;
  ac = new AC(); out = ac.createDynamicsCompressor(); out.threshold.value = -16; out.ratio.value = 8; const all = ac.createGain(); all.gain.value = .5; out.connect(all); all.connect(ac.destination);
  fx = ac.createGain(); music = ac.createGain(); fx.connect(out); outer = ac.createGain(); wall = { f: ac.createBiquadFilter(), g: ac.createGain() }; wall.f.type = 'lowpass'; wall.f.frequency.value = 20000; outer.connect(wall.f); music.connect(wall.f); wall.f.connect(wall.g); wall.g.connect(out); bus = fx; thick = 0; /* what happens outside, and the music, come through the wall */ noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = R() * 2 - 1;
  motor = { o: ac.createOscillator(), f: ac.createBiquadFilter(), g: ac.createGain() }; motor.o.type = 'sawtooth'; motor.o.frequency.value = 60; motor.f.type = 'lowpass'; motor.f.frequency.value = 420; motor.g.gain.value = 0; motor.o.connect(motor.f); motor.f.connect(motor.g); motor.g.connect(fx); motor.o.start();
  levels(); at = now() + .1; timer = setInterval(play, 60);
}
export const levels = () => { if (!ac) return; for (const g of [fx, outer]) g.gain.setTargetAtTime(settings.sound ? .8 : 0, now(), .05); music.gain.setTargetAtTime(settings.music ? .34 : 0, now(), .2); };
export const hush = () => ac?.suspend(); export const wake = () => ac?.resume();
export const stop = () => { clearInterval(timer); ac?.close(); ac = null; };
export const bend = (k) => { pitch = k; }; // slow motion: everything sounds deeper and longer
export const level = () => (ac ? 'far sounds ' + wall.g.gain.value.toFixed(2) + ', up to ' + wall.f.frequency.value.toFixed(0) + ' Hz' : 'no sound');
export const muffle = (k) => { if (!ac || Math.abs(k - thick) < .02 && (k || !thick)) return; thick = k; wall.f.frequency.setTargetAtTime(20000 * .021 ** k, now(), .12); wall.g.gain.setTargetAtTime(1 - .66 * k, now(), .12); }; // SceneClaw is in a building. 0: at an open door or outside, 1: deep inside
export const mood = (h) => { heat = h; }; // how much is going on: 0 climbing .. 3 the last round

export const engine = (k) => { if (!ac) return; motor.g.gain.setTargetAtTime(k ? .1 + k * .14 : 0, now(), .1); motor.o.frequency.setTargetAtTime(48 + k * 74, now(), .15); motor.f.frequency.setTargetAtTime(260 + k * 900, now(), .15); };

const env = (g, t, peak, len, up = .004) => { g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + up); g.gain.exponentialRampToValueAtTime(.0001, t + len); };
function tone(type, a, b, len, peak, o = {}) { a *= pitch; b *= pitch; len /= pitch; const t = (o.t || now()), v = ac.createOscillator(), g = ac.createGain(); v.type = type; v.frequency.setValueAtTime(a, t); v.frequency.exponentialRampToValueAtTime(Math.max(20, b), t + len); env(g, t, peak, len, o.up); let last = v; if (o.low) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(o.low, t); f.frequency.exponentialRampToValueAtTime(Math.max(60, o.low * .3), t + len); f.Q.value = o.q || 1; v.connect(f); last = f; } last.connect(g); g.connect(o.to || bus); v.start(t); v.stop(t + len + .05); }
function hiss(a, b, len, peak, o = {}) { a *= pitch; b *= pitch; len /= pitch; const t = o.t || now(), s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise; f.type = o.type || 'lowpass'; f.frequency.setValueAtTime(a, t); f.frequency.exponentialRampToValueAtTime(b, t + len); f.Q.value = o.q || .8; env(g, t, peak, len, o.up); s.connect(f); f.connect(g); g.connect(o.to || bus); s.start(t, R() * .4, len + .05); }
const SOUNDS = {
  hang: () => { tone('sine', 900, 160, .5, .22); hiss(5000, 300, .5, .16, { type: 'bandpass' }); }, free: () => { tone('sine', 180, 1000, .3, .2); hiss(400, 7000, .4, .3, { type: 'bandpass', up: .05 }); },
  shot: () => { tone('square', 1500 + R() * 120, 320, .11, .1); hiss(6000, 1500, .06, .06, { type: 'highpass' }); }, hit: () => { tone('triangle', 900, 1500, .07, .16); hiss(3000, 900, .06, .1); }, rope: () => { hiss(900, 5200, .22, .2, { type: 'bandpass', q: 2 }); tone('triangle', 300, 900, .18, .1); },
  grab: () => { tone('triangle', 520, 190, .12, .28); hiss(2600, 500, .08, .2); }, snap: () => { tone('sawtooth', 1200, 90, .28, .22); hiss(7000, 700, .25, .3); }, jump: () => tone('triangle', 210, 420, .14, .16), land: () => { tone('sine', 130, 45, .2, .4); hiss(500, 120, .14, .22); },
  hurt: () => { tone('sawtooth', 240, 70, .32, .25, { low: 1400 }); hiss(1600, 200, .2, .25); }, charge: () => tone('sawtooth', 110, 1100, 1, .1, { up: .7, low: 3000 }), beam: () => { tone('sawtooth', 170, 130, .62, .24, { low: 2600 }); tone('square', 85, 70, .62, .16); hiss(3000, 1800, .6, .14, { type: 'bandpass' }); },
  honk: () => { for (const f of [392, 494]) tone('sawtooth', f, f * .98, .34, .09, { low: 2200, up: .02 }); }, clank: () => { tone('square', 340, 90, .12, .12); tone('triangle', 1250, 500, .16, .1); }, wheels: () => tone('sawtooth', 620, 380, .3, .06, { low: 1800 }),
  axe: () => { hiss(900, 3800, .16, .2, { type: 'bandpass', up: .03 }); const t = now() + .3 / pitch; tone('triangle', 1900, 2350, .5, .1, { t }); tone('sine', 3100, 3000, .6, .05, { t }); hiss(3800, 900, .1, .16, { t, type: 'bandpass' }); }, swing: () => hiss(700, 2600, .17, .24, { type: 'bandpass', up: .06 }), chop: () => { tone('square', 260, 70, .1, .2); tone('triangle', 1700, 1250, .22, .12); hiss(3200, 500, .09, .3); },
  boom: () => { tone('sine', 120, 28, .9, .7); hiss(2400, 70, .95, .7); }, missile: () => hiss(500, 2400, .7, .26, { type: 'bandpass', up: .12 }), rifle: () => { tone('sawtooth', 700, 40, .32, .4, { low: 5000 }); hiss(9000, 300, .5, .6); }, aim: () => tone('sine', 1300, 1900, .3, .07),
  rocket: () => { tone('sine', 150, 40, .35, .5); hiss(700, 3600, .9, .4, { type: 'bandpass', up: .03 }); }, snipe: () => { tone('sawtooth', 900, 50, .28, .34, { low: 6000 }); hiss(9000, 400, .45, .5); tone('sine', 170, 40, .3, .5); }, scatter: () => { tone('square', 420, 60, .2, .3, { low: 3000 }); hiss(5200, 300, .28, .55); }, swarm: () => { hiss(900, 4200, .4, .22, { type: 'bandpass', up: .02 }); tone('triangle', 500, 900, .1, .08); }, orb: () => { tone('sine', 260, 90, .4, .35); tone('sawtooth', 90, 200, .35, .1, { low: 900 }); }, hole: () => { tone('sine', 34, 62, 3, .55, { up: .5 }); tone('sawtooth', 52, 38, 3, .16, { up: .6, low: 420 }); }, shut: () => { tone('sine', 70, 900, .3, .25); hiss(400, 5000, .3, .3); },
  victory: () => { [392, 392, 523, 659, 784].forEach((f, i) => { const t = now() + [0, .16, .32, .48, .7][i], l = i === 4 ? 1.9 : .3; for (const k of [1, 1.004, .5]) tone('sawtooth', f * k, f * k, l, k === .5 ? .12 : .1, { t, up: .02, low: 3400 }); }); [523, 659].forEach((f) => tone('sawtooth', f, f, 1.9, .07, { t: now() + .7, up: .03, low: 2600 })); tone('sine', 90, 30, 1.1, .6); }, firework: () => { hiss(1400, 180, .7, .3); tone('sine', 120, 45, .4, .3); hiss(6000, 3000, .9, .09, { up: .12 }); }, whistle: () => tone('sine', 500, 1500, .6, .035), gift: () => [660, 880, 1100, 1320].forEach((f, i) => tone('triangle', f, f, .26, .15, { t: now() + i * .06 })), pick: () => tone('square', 1100, 1300, .04, .05), take: () => { hiss(2600, 900, .07, .2); tone('triangle', 340, 520, .1, .2); }, slow: () => { tone('sine', 520, 60, .9, .4); hiss(3000, 120, .9, .25); }, fast: () => { tone('sine', 70, 500, .5, .3); hiss(200, 3200, .5, .2); },
  lift: () => { tone('triangle', 90, 190, .9, .16, { up: .25 }); tone('sine', 380, 520, .5, .05, { up: .1 }); }, ding: () => { tone('sine', 1175, 1175, .7, .13); tone('sine', 880, 880, .9, .1, { t: now() + .14 }); }, tv: () => { tone('sine', 5200, 2400, .12, .04); tone('square', 90, 60, .08, .08); },
  tie: () => { tone('triangle', 260, 1040, .16, .22); tone('square', 90, 60, .1, .14); }, knot: () => { tone('triangle', 700, 240, .14, .3); tone('sine', 1400, 1400, .3, .08, { t: now() + .06 }); }, gate: () => { tone('sine', 140, 620, .4, .34); tone('sawtooth', 70, 310, .35, .09, { low: 1600 }); tone('sine', 930, 1240, .5, .06, { t: now() + .1 }); }, pass: () => { tone('sine', 700, 180, .22, .3); tone('sine', 180, 820, .3, .24, { t: now() + .1 }); },
  travel: () => { tone('sine', 900, 38, 1.1, .5); tone('sawtooth', 440, 55, 1, .12, { low: 2600 }); [1760, 1318, 880, 659].forEach((f, i) => tone('sine', f, f * .5, .5, .07, { t: now() + i * .09 })); }, back: () => { tone('sine', 40, 760, .55, .4); tone('sawtooth', 60, 520, .5, .1, { low: 2400, up: .3 }); tone('sine', 95, 34, .5, .5, { t: now() + .5 }); },
  empty: () => [0, .16, .34].forEach((s, i) => tone('sawtooth', 130 - i * 30, 50, .14, .24, { t: now() + s, low: 900 })), low: () => tone('square', 880, 880, .09, .07),
  life: () => [520, 660, 880].forEach((f, i) => tone('triangle', f, f, .22, .16, { t: now() + i * .07 })), rise: () => { tone('sawtooth', 55, 220, 1.6, .22, { up: 1.1, low: 1800 }); hiss(200, 4000, 1.6, .2, { up: 1.2, type: 'bandpass' }); }, dead: () => { tone('sawtooth', 330, 30, 1.5, .34, { low: 2200 }); hiss(3000, 60, 1.3, .4); }, won: () => [262, 330, 392, 523, 659, 784].forEach((f, i) => tone('sawtooth', f, f, .9, .12, { t: now() + i * .11, low: 3200 })),
};
const OUTSIDE = new Set(['boom', 'missile', 'rifle', 'charge', 'beam', 'honk', 'wheels', 'whistle', 'firework', 'hole', 'shut', 'rise', 'aim']);
const lately = {}; // a hundred hits in one moment are three sounds, not a hundred
export const sfx = (n, far = OUTSIDE.has(n)) => { if (!ac || !settings.sound || ac.state !== 'running') return; const l = lately[n] ||= { t: -1, n: 0 }, t = now(); if (t - l.t > .04) { l.t = t; l.n = 0; } if (++l.n <= 3) { bus = far ? outer : fx; SOUNDS[n](); bus = fx; } };

const BASS = [0, 0, 12, 0, 0, 7, 0, 10, 0, 0, 12, 0, 3, 3, 10, 7], ROOT = [41.2, 41.2, 32.7, 36.7]; // E, E, C, D
function play() { // the notes of the next moments
  if (!ac || ac.state !== 'running') return; if (at < now() - .3) at = now() + .05;
  while (at < now() + .16) {
    const s = beat % 16, bar = Math.floor(beat / 16), root = ROOT[Math.floor(bar / 2) % 4], len = 60 / (104 + heat * 8) / 4 / pitch;
    if (settings.music) {
      if (heat || s % 4 === 0) tone('sawtooth', root * 2 ** (BASS[s] / 12), root * 2 ** (BASS[s] / 12), len * 1.1, .3, { t: at, to: music, low: 380 + heat * 260 + 260 * Math.sin(beat / 20), q: 6 });
      if (heat && s % 4 === 0) tone('sine', 140, 38, .2, .8, { t: at, to: music }); if (heat && s % 8 === 4) hiss(5200, 1100, .16, .34, { t: at, to: music, type: 'bandpass' }); if (heat > 1 && s % 2) hiss(9000, 7000, .035, .12, { t: at, to: music, type: 'highpass' });
      if (s === 0 && bar % 2 === 0) for (const k of [4, 4.757, 5.993]) tone('sawtooth', root * k, root * k * 1.002, len * 30, .045, { t: at, to: music, up: len * 8, low: 900 });
      if (heat > 1 && [0, 3, 6, 10, 13].includes(s)) tone('square', root * 8 * 2 ** ([0, 3, 7, 10, 12][(s + bar) % 5] / 12), root * 8, len * 1.6, .035, { t: at, to: music, low: 2400 });
    }
    at += len; beat++;
  }
}
