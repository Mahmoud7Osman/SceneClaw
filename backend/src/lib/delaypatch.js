// <delay 5s> / <delay 1m>: an exact pause the speech engines do not offer, made here (Fish Patched Generation and VoiceBox delay-patch). The script is cut
// at these tags (which the engine never sees), each piece is spoken on its own, and the pieces are joined with that much silence. Every other tag stays
// in the text. Audio is handled as raw 16-bit mono PCM (ffmpeg decodes and encodes), so a delay is exact to the sample.
export const RATE = 44100;
const DELAY = /<\s*\/?\s*delay\b[^<>]*>/gi; // anything that looks like a delay tag: a bad one is an error, never text to be spoken
const GOOD = /^<\s*delay\s+(\d+(?:\.\d+)?|\.\d+)\s*([sm])\s*\/?>$/i;
const PAIR = /<\s*(\/?)\s*(whisper|emphasis|soft|fast|slow|stress|forceful)\s*>/gi;
const PAUSE = String.raw`\[[^\]\n]*(?:break|pause)[^\]\n]*\]`;
const PAUSE_FIRST = new RegExp(String.raw`^\s*(?:<[^<>]*>\s*)*${PAUSE}`, 'i'); const PAUSE_LAST = new RegExp(String.raw`${PAUSE}[\s.!?…]*(?:<\/[^<>]*>[\s.!?…]*)*$`, 'i');
const spoken = (t) => /[\p{L}\p{N}]/u.test(t.replace(/\[[^\]\n]*\]|<[^<>]*>/g, ' '));

export function delaySeconds(tag) {
  const m = String(tag).trim().match(GOOD);
  if (!m) throw new Error(`“${String(tag).slice(0, 30)}” is not a delay tag. Write seconds as <delay 5s> or minutes as <delay 1m> (hours are not supported).`);
  const sec = Number(m[1]) * (m[2].toLowerCase() === 'm' ? 60 : 1);
  if (sec >= 3600) throw new Error(`“${tag}” is an hour or more: a delay must be shorter than that.`);
  return sec;
}

// a paired tag (<slow> … </slow>) that a delay falls inside is closed before the cut and opened again after it
function balance(pieces) {
  let open = [];
  for (const p of pieces) {
    const before = open.map((t) => `<${t}>`).join('');
    for (const [, slash, name] of p.text.matchAll(PAIR)) { const t = name.toLowerCase(); if (!slash) open.push(t); else if (open.includes(t)) open.splice(open.lastIndexOf(t), 1); }
    p.text = before + p.text + [...open].reverse().map((t) => `</${t}>`).join('');
  }
  return pieces;
}

// -> { pieces: [{ before: seconds of silence, text, pauseFirst, pauseLast }], after: seconds at the end, delays: how many tags }
export function splitDelays(script) {
  const text = String(script || ''); const tags = [...text.matchAll(DELAY)];
  const waits = tags.map((m) => delaySeconds(m[0])); // every tag is checked before anything is sent
  const parts = []; let at = 0; for (const m of tags) { parts.push(text.slice(at, m.index)); at = m.index + m[0].length; } parts.push(text.slice(at));
  if (parts.some((p) => /<\s*\/?\s*delay\b/i.test(p))) throw new Error('A delay tag is not closed: write it as <delay 5s>.');
  const pieces = []; let wait = 0; let carry = '';
  parts.forEach((part, i) => {
    const words = part.trim();
    if (spoken(words)) { pieces.push({ before: wait, text: carry + words }); wait = 0; carry = ''; }
    else if (words) carry += `${words} `; // only tags (a [calm], a [break]): they go with what is said next
    if (i < waits.length) wait += waits[i];
  });
  if (carry && pieces.length) pieces[pieces.length - 1].text += ` ${carry.trim()}`;
  balance(pieces);
  for (const p of pieces) { p.pauseFirst = PAUSE_FIRST.test(p.text); p.pauseLast = PAUSE_LAST.test(p.text); }
  return { pieces, after: wait, delays: tags.length };
}

// how much near-silence (samples) is at the start and at the end, in steps of 10 ms
function quiet(pcm, rate) {
  const n = pcm.length >> 1; const step = Math.round(rate / 100);
  const loud = (from) => { for (let i = from; i < Math.min(n, from + step); i++) if (Math.abs(pcm.readInt16LE(i * 2)) > 200) return true; return false; };
  let head = 0; while (head < n && !loud(head)) head += step;
  let tail = n; while (tail > 0 && !loud(Math.max(0, tail - step))) tail -= step;
  return { head: Math.min(head, n), tail: Math.max(0, n - tail) };
}

// rate: the pcm's sample rate. parts: [{ pcm, words: [{word,start,end}], before, pauseFirst, pauseLast }] -> { pcm, words, gaps: [seconds of quiet at each delay] }
// Next to a delay, the silence the engine happens to leave at a clip's edge is cut down to a short margin that counts as part of the delay, so the pause
// heard is the one written. A [break] written next to a delay is asked for, so it stays, and the delay comes on top of it.
export function joinParts(parts, after = 0, rate = RATE) {
  const MARGIN = Math.round(rate * 0.06); const out = []; const words = []; const gaps = []; let length = 0; let margin = 0; // margin: kept quiet before the next silence
  const silence = (seconds, around) => { const n = Math.max(0, Math.round(seconds * rate) - around); out.push(Buffer.alloc(n * 2)); length += n; gaps.push(seconds); };
  parts.forEach((p, i) => {
    const next = i + 1 < parts.length ? parts[i + 1].before : after;
    const q = quiet(p.pcm, rate); const total = p.pcm.length >> 1;
    const lead = p.before > 0 && !p.pauseFirst ? Math.max(0, q.head - MARGIN) : 0; const trail = next > 0 && !p.pauseLast ? Math.max(0, q.tail - MARGIN) : 0;
    if (p.before > 0) silence(p.before, margin + (p.pauseFirst ? 0 : q.head - lead));
    const clip = p.pcm.subarray(lead * 2, Math.max(lead, total - trail) * 2); const begin = length / rate; const end = (length + (clip.length >> 1)) / rate;
    const place = (t) => Math.min(end, Math.max(begin, begin + t - lead / rate));
    for (const w of p.words) words.push({ word: w.word, start: place(w.start), end: place(w.end) });
    out.push(clip); length += clip.length >> 1;
    margin = p.pauseLast ? 0 : q.tail - trail;
  });
  if (after > 0) silence(after, margin);
  return { pcm: Buffer.concat(out), words, gaps };
}
