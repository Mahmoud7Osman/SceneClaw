// What the delay-patch nodes make of a script's delay tags (the same rules as the backend's lib/delaypatch.js)
export const DELAY_TAG = /<\s*\/?\s*delay\b[^<>]*>?/gi; const DELAY_OK = /^<\s*delay\s+(\d+(?:\.\d+)?|\.\d+)\s*([sm])\s*\/?>$/i;
export function delaysIn(script) {
  let seconds = 0; let count = 0;
  for (const tag of String(script || '').match(DELAY_TAG) || []) { const m = tag.match(DELAY_OK); const s = m ? Number(m[1]) * (m[2].toLowerCase() === 'm' ? 60 : 1) : 3600; if (s >= 3600) return { bad: tag }; seconds += s; count++; }
  return { count, seconds: +seconds.toFixed(2) };
}
