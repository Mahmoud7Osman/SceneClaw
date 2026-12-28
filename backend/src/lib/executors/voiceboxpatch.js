// VoiceBox (delay-patch): the VoiceBox node plus <delay 5s> / <delay 1m> tags. VoiceBox never sees those: the script is cut at them, each piece is
// generated on its own (same voice and settings, through POST /generate so nothing is spoken out of order), and ffmpeg joins them with exactly that
// much silence (lib/delaypatch.js). With no delay tag it is the VoiceBox node itself.
// params: as speech.js  ->  { output, audio: '<videos|assets>/<file>', generation?, pieces?, delays? }
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import speech, { waitForGeneration, narrationFile } from './speech.js';
import { projectDir, getProject } from '../storage.js';
import { VOICEBOX, restProfiles, profileEngine, unloadModels, generate, cancelGeneration, deleteGeneration, defaultProfileId } from '../voicebox.js';
import { splitDelays, joinParts } from '../delaypatch.js';
import { run } from '../vdesktop/desktop.js';

export default async function voiceboxPatchExecutor(ctx) {
  const { projectId, meta, emit, signal } = ctx;
  const params = { ...ctx.params, node: ctx.params.node == null ? ctx.params.node : String(ctx.params.node).replace(/[^\w.-]/g, '_'), importAudio: true }; // node is used in file names
  const script = String(params.text || '').trim(); if (!script) throw new Error('The script is empty.');
  const plan = splitDelays(script); // a bad tag stops it here, before anything is generated
  if (!plan.delays) { emit({ type: 'log', text: 'No <delay …> tag: spoken in one go, as the VoiceBox node does.' }); return speech({ ...ctx, params }); }
  if (!plan.pieces.length) throw new Error('There is nothing to speak: the script holds only tags.');

  const profiles = await restProfiles();
  let profile;
  if (params.profile) { profile = profiles.find((p) => p.name === params.profile); if (!profile) throw new Error(`Voicebox has no voice profile named "${params.profile}".`); }
  else { const id = await defaultProfileId(); profile = profiles.find((p) => p.id === id); if (!profile) throw new Error('Voicebox has no default voice set: pick a voice on this node.'); }
  const engine = profileEngine(profile) || (profile.voice_type === 'preset' ? 'qwen_custom_voice' : 'qwen');
  const instruct = engine === 'qwen_custom_voice' ? String(params.instruct || '').trim() : ''; // tone / emotion exists only there
  const cwd = projectDir(projectId);
  const silent = plan.pieces.reduce((n, p) => n + p.before, plan.after);
  meta.label = 'speech · Voicebox (delay patch)';
  emit({ type: 'phase', phase: 'speaking' });
  emit({ type: 'log', text: `${plan.delays} delay tag${plan.delays === 1 ? '' : 's'} (${+silent.toFixed(2)}s of silence in all): ${plan.pieces.length} piece${plan.pieces.length === 1 ? '' : 's'} to generate with Voicebox, voice “${profile.name}” (${engine})${instruct ? `, tone: ${instruct}` : ''}` });

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sceneclaw-vb-'));
  const generations = []; let rel; let seconds;
  try {
    const parts = []; let rate = null;
    for (const [i, piece] of plan.pieces.entries()) { // one at a time: it is one local GPU
      if (signal?.aborted) throw new Error('cancelled');
      const { id } = await generate({ profileId: profile.id, text: piece.text, language: profile.language, engine, instruct });
      if (!id) throw new Error(`Piece ${i + 1}: Voicebox returned no generation id.`);
      generations.push(id);
      emit({ type: 'log', text: `piece ${i + 1}/${plan.pieces.length}: “${piece.text.slice(0, 80)}${piece.text.length > 80 ? '…' : ''}”` });
      try { await waitForGeneration(id, { emit, signal }); }
      catch (e) { if (signal?.aborted) await cancelGeneration(id).catch(() => {}); throw signal?.aborted ? e : new Error(`Piece ${i + 1} of ${plan.pieces.length}: ${e.message}`); }
      const r = await fetch(`${VOICEBOX.base}/audio/${id}`, { headers: VOICEBOX.headers, signal });
      if (!r.ok) throw new Error(`Piece ${i + 1}: could not download the audio (HTTP ${r.status})`);
      const file = path.join(tmp, `${i}`); const raw = path.join(tmp, `${i}.pcm`); fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
      rate ||= Number(String((await run('ffprobe', ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=sample_rate', '-of', 'csv=p=0', file], { signal })).stdout).trim()) || 24000; // Voicebox's own rate is kept
      await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', '-i', file, '-f', 's16le', '-ar', String(rate), '-ac', '1', raw], { signal });
      parts.push({ ...piece, pcm: fs.readFileSync(raw), words: [] });
    }
    emit({ type: 'phase', phase: 'joining with the delays' });
    const joined = joinParts(parts, plan.after, rate); seconds = joined.pcm.length / 2 / rate;
    const all = path.join(tmp, 'all.pcm'); fs.writeFileSync(all, joined.pcm);
    const out = path.join(tmp, 'out.wav');
    await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', '-f', 's16le', '-ar', String(rate), '-ac', '1', '-i', all, '-c:a', 'pcm_s16le', out], { signal });
    const dir = ['videos', 'assets'].includes(params.importTo) ? params.importTo : (getProject(projectId).settings?.voice?.importTo === 'assets' ? 'assets' : 'videos');
    rel = narrationFile({ cwd, node: params.node, emit, dir, name: params.fileName, ext: 'wav' });
    fs.copyFileSync(out, path.join(cwd, rel));
    emit({ type: 'file', path: rel, action: 'Audio' });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
    if (params.unloadAfter) { // free the GPU for transcription / rendering; Voicebox reloads the model on its next use
      try { const u = await unloadModels(); emit({ type: 'log', text: u.length ? `unloaded from memory: ${u.join(', ')}` : 'No Voicebox model was loaded.' }); }
      catch (e) { emit({ type: 'log', text: `could not unload Voicebox models: ${e.message}` }); }
    }
  }
  if (params.deleteAfter) { // only now that the joined audio is saved
    let gone = 0; for (const id of generations) { try { await deleteGeneration(id); gone++; } catch (e) { emit({ type: 'log', text: `could not delete a piece from Voicebox: ${e.message}` }); } }
    emit({ type: 'log', text: `deleted ${gone} of ${generations.length} pieces from Voicebox storage` });
  }
  const output = `outputs/${params.node}-speech-${meta.id}.md`;
  fs.writeFileSync(path.join(cwd, output), `# Spoken in Voicebox (with delays)\n\nVoice profile: **${profile.name}**\n\n${script}\n`);
  emit({ type: 'file', path: output, action: 'Output' });
  emit({ type: 'text', text: `Spoken in Voicebox in ${plan.pieces.length} pieces with ${plan.delays} delay${plan.delays === 1 ? '' : 's'}, ${seconds.toFixed(1)}s in all, saved as ${rel} (Files → ${rel.startsWith('videos/') ? 'Media' : 'Assets'}).`, final: true });
  return { output, audio: rel, pieces: plan.pieces.length, delays: plan.delays };
}
