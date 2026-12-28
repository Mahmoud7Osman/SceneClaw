// How a hand moves: one curve per kind of movement and a little chance in each, so that no two look the same. k = 0..1 of the time, the result
// 0..1 of the way. All of them start at 0, end at exactly 1 and never go backwards, so a movement still takes the time it was given.
export const between = (a, b) => a + Math.random() * (b - a);
const TAU = 2 * Math.PI;

// Movements start fast and slow down into where they are going: 1 - (1 - t)^p, with p picked anew each time.
export function easeOut(p = between(2, 3)) {
  return (k) => 1 - Math.max(0, 1 - k) ** p;
}
// the same for something that lasts (a scroll, a trace under a line), with a few uneven surges on the way: time itself runs unevenly, as
// k plus a sine (`waves` of them, depth < 1 so it never stops)
export function uneven(waves, p, depth = between(0.2, 0.4)) {
  const n = Math.max(1, Math.round(waves)); const phase = between(0, TAU); const curve = easeOut(p);
  return (k) => curve(k + depth * (Math.sin(TAU * n * k + phase) - Math.sin(phase)) / (TAU * n));
}
// the small unsteadiness of a hand, in pixels: two slow sines, nothing at both ends
export function tremor(size = between(0.8, 1.8)) {
  const a = between(2, 4); const b = between(5, 8); const p = between(0, TAU); const q = between(0, TAU);
  return (k) => size * Math.sin(Math.PI * k) * (Math.sin(TAU * a * k + p) + 0.5 * Math.sin(TAU * b * k + q));
}
// The pauses between the keys of a text, in seconds, adding up to `total`: each word starts quickly and slows toward its end, with a breath
// after it, a longer one after a new line, and indentation run through.
export function keyGaps(text, total) {
  const weights = [];
  for (const token of String(text).match(/\S+|\s+/gu) || []) {
    const chars = [...token]; const space = /^\s/.test(token);
    chars.forEach((c, i) => {
      let w = chars.length > 1 ? 0.55 + 0.9 * (i / (chars.length - 1)) : 1;
      if (space) w = c === '\n' ? 3 : i ? 0.3 : 1.8;
      else if (/[.,;:!?)\]}]/.test(c)) w *= 1.4;
      weights.push(w * between(0.6, 1.45));
    });
  }
  const sum = weights.reduce((n, w) => n + w, 0) || 1;
  return weights.map((w) => (w * total) / sum);
}
