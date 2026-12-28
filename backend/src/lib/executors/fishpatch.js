// Fish Patched Generation (delay-patch): Fish Voice Clone plus <delay 5s> / <delay 1m> tags. Fish never sees those: the script is cut at them, each
// piece is spoken on its own (same voice, model and settings) and ffmpeg joins them with exactly that much silence (lib/delaypatch.js). With no delay
// tag it is Fish Voice Clone itself: one request, Fish's own audio saved untouched. Cost is per byte spoken, so cutting adds none.
// params: as fishclone  ->  { audio: 'videos/<file>', srt?, words?, voice, model, bytes, pieces?, delays? }
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import fishclone, { saveSpeech, unit, validVoice } from './fishclone.js';
import { fishSpeakTimed, fishError, sleep, FISH_MODELS, FISH_FORMATS } from '../fish.js';
import { splitDelays, joinParts, RATE } from '../delaypatch.js';
import { run } from '../vdesktop/desktop.js';

const AT_ONCE = 3; // pay-as-you-go allows 5 requests at a time
const TRIES = 5; // a long script is hundreds of requests: one dropped connection must not throw the others away
// worth asking again: no answer at all (the connection failed or broke off), too many requests, or Fish's own trouble. A refusal (bad key, no credit …) is not
const transient = (e) => !e.statusCode || e.statusCode === 429 || e.statusCode >= 500;

export default async function fishPatchExecutor(ctx) {
  const { projectId, meta, emit, signal } = ctx;
  const script = String(ctx.params.text || '').trim(); if (!script) throw new Error('The script is empty.');
  const plan = splitDelays(script); // a bad tag stops it here, before anything is paid for
  if (/\[\s*delay\b/i.test(script)) emit({ type: 'log', text: 'Note: [delay …] in square brackets is not a delay tag and is sent to Fish Audio as it is. Write <delay 5s>.' });
  if (!plan.delays) { emit({ type: 'log', text: 'No <delay …> tag: spoken in one go, as Fish Voice Clone does.' }); return fishclone(ctx); }
  if (!plan.pieces.length) throw new Error('There is nothing to speak: the script holds only tags.');
  const params = { ...ctx.params, node: ctx.params.node == null ? ctx.params.node : String(ctx.params.node).replace(/[^\w.-]/g, '_') }; // used in a file name
  const voice = String(params.voice || '').trim(); if (!voice) throw new Error('No voice ID: wire a Fish Voice Profile\'s Variable to its Voice input, or pick a voice in the panel.');
  if (!validVoice(voice)) throw new Error(`“${voice.slice(0, 40)}” is not a Fish Audio voice ID (it is a 32-character code like the one a Fish Voice Profile outputs).`);
  const model = FISH_MODELS.includes(params.model) ? params.model : 's3-pro'; const format = FISH_FORMATS.includes(params.format) ? params.format : 'mp3';
  const temperature = unit(params.temperature); const topP = unit(params.topP); const wantSrt = params.srt === true || params.srt === 'true';
  const bytes = plan.pieces.reduce((n, p) => n + Buffer.byteLength(p.text, 'utf8'), 0);
  const silent = plan.pieces.reduce((n, p) => n + p.before, plan.after);
  meta.label = 'speech · Fish Audio (delay patch)';
  emit({ type: 'phase', phase: 'speaking' });
  emit({ type: 'log', text: `${plan.delays} delay tag${plan.delays === 1 ? '' : 's'} (${+silent.toFixed(2)}s of silence in all): ${plan.pieces.length} piece${plan.pieces.length === 1 ? '' : 's'} to speak with Fish Audio ${model}, voice ${voice}` });
  emit({ type: 'log', text: `${bytes} UTF-8 bytes${model === 's3-pro' ? ` ≈ $${(bytes / 1e6 * 15).toFixed(4)} (s3-pro: $15 per million bytes)` : ' (s3-pro-free: no charge, fair-use limits)'}` });

  // every piece as WAV (no second round of lossy compression), a few at a time; one failing stops the others
  const stop = new AbortController(); const onAbort = () => stop.abort(); signal?.addEventListener('abort', onAbort, { once: true });
  const speak = async (piece, i) => {
    for (let attempt = 1; ; attempt++) {
      try {
        const r = await fishSpeakTimed({ text: piece.text, voice, model, format: 'wav', temperature, topP, signal: stop.signal });
        if (!r.audio.length) throw new Error('Fish Audio returned no audio.');
        if (wantSrt && !r.words.length) throw new Error('Fish Audio returned the audio but no word timings, so there is no SRT.');
        emit({ type: 'log', text: `piece ${i + 1}/${plan.pieces.length} spoken: “${piece.text.slice(0, 80)}${piece.text.length > 80 ? '…' : ''}”` });
        return r;
      } catch (e) {
        if (stop.signal.aborted || !transient(e) || attempt >= TRIES) throw e;
        emit({ type: 'log', text: `piece ${i + 1}/${plan.pieces.length}: ${fishError(e)} (try ${attempt + 1} of ${TRIES} in ${2 * attempt}s)` });
        await sleep(2000 * attempt, stop.signal);
      }
    }
  };
  const spokenPieces = []; let next = 0;
  try {
    await Promise.all(Array.from({ length: Math.min(AT_ONCE, plan.pieces.length) }, async () => {
      while (next < plan.pieces.length && !stop.signal.aborted) { const i = next++; try { spokenPieces[i] = await speak(plan.pieces[i], i); } catch (e) { const first = !stop.signal.aborted; stop.abort(); if (first) throw new Error(`Piece ${i + 1} of ${plan.pieces.length}: ${fishError(e)}`); } }
    }));
  } catch (e) { if (signal?.aborted) throw new Error('cancelled'); throw e; } finally { signal?.removeEventListener('abort', onAbort); }
  if (signal?.aborted) throw new Error('cancelled');

  emit({ type: 'phase', phase: 'joining with the delays' });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sceneclaw-fish-'));
  let audio; let words; let seconds;
  try {
    const parts = [];
    for (const [i, r] of spokenPieces.entries()) {
      const wav = path.join(tmp, `${i}.wav`); const raw = path.join(tmp, `${i}.pcm`); fs.writeFileSync(wav, r.audio);
      await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', '-i', wav, '-f', 's16le', '-ar', String(RATE), '-ac', '1', raw], { signal });
      parts.push({ ...plan.pieces[i], pcm: fs.readFileSync(raw), words: r.words });
    }
    const joined = joinParts(parts, plan.after); words = joined.words; seconds = joined.pcm.length / 2 / RATE;
    const all = path.join(tmp, 'all.pcm'); const out = path.join(tmp, `out.${format}`); fs.writeFileSync(all, joined.pcm);
    await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', '-f', 's16le', '-ar', String(RATE), '-ac', '1', '-i', all, ...(format === 'mp3' ? ['-c:a', 'libmp3lame', '-b:a', '192k'] : ['-c:a', 'pcm_s16le']), out], { signal });
    audio = fs.readFileSync(out);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }

  const { rel, srt } = saveSpeech({ projectId, params, format, audio, words: wantSrt ? words : null, emit });
  emit({ type: 'text', text: `Spoken with Fish Audio in ${plan.pieces.length} pieces with ${plan.delays} delay${plan.delays === 1 ? '' : 's'}, ${seconds.toFixed(1)}s in all, saved as ${rel} (Files → Media).${srt ? ` Word-level SRT: ${srt} (Files → Transcripts).` : ''}`, final: true });
  return { audio: rel, voice, model, bytes, pieces: plan.pieces.length, delays: plan.delays, ...(srt ? { srt, words: words.length } : {}) };
}
