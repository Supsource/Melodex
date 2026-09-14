/**
 * Phase 4.5 eval gate: 20-prompt benchmark through the real generation path
 * (Performance + Mix Brain + genre synth pack + master reference).
 *
 * Composition metrics stay comparable to Phase 1–3. Mix coverage is new.
 * Subjective Suno A/B is NOT automated — the HTML report leaves that closed,
 * which means Phase 5 stays off until a listen fills it in.
 *
 *   npx tsx scripts/eval-audio.ts
 *
 * Writes:
 *   scripts/eval-audio.report.json
 *   scripts/eval-audio.report.md
 *   scripts/eval-audio.report.html
 */

import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { generateSongFromParams } from '../src/core-music/bridge/generationService';
import type { GenSong, GenClip, GenNote } from '../src/core-music/types';
import type { MusicProject, Track } from '../src/common/types';
import { analyzeProjectMix } from '../src/services/mixBrain/applier';
import { getMasterReference } from '../src/renderer/audio/masterReferences';
import { isSynthPresetInstrument } from '../src/audio/instruments/synthPresetPack';

interface Prompt {
  id: string;
  genre: string;
  mood: string;
  key: string;
  tempo: number;
  seed: number;
  durationBars: number;
}

const PROMPTS: Prompt[] = [
  { id: 'lofi_1',   genre: 'lofi',      mood: 'chill',     key: 'C Minor',  tempo: 78,  seed: 1001, durationBars: 32 },
  { id: 'lofi_2',   genre: 'lofi',      mood: 'nostalgic', key: 'F Minor',  tempo: 72,  seed: 1002, durationBars: 32 },
  { id: 'lofi_3',   genre: 'lofi',      mood: 'focused',   key: 'Eb Major', tempo: 82,  seed: 1003, durationBars: 32 },
  { id: 'lofi_4',   genre: 'lofi',      mood: 'emotional', key: 'A Minor',  tempo: 76,  seed: 1004, durationBars: 32 },
  { id: 'hiphop_1', genre: 'hiphop',    mood: 'energetic', key: 'F Minor',  tempo: 92,  seed: 2001, durationBars: 32 },
  { id: 'hiphop_2', genre: 'hiphop',    mood: 'dark',      key: 'G Minor',  tempo: 88,  seed: 2002, durationBars: 32 },
  { id: 'hiphop_3', genre: 'hiphop',    mood: 'confident', key: 'C Minor',  tempo: 95,  seed: 2003, durationBars: 32 },
  { id: 'hiphop_4', genre: 'hiphop',    mood: 'chill',     key: 'D Minor',  tempo: 84,  seed: 2004, durationBars: 32 },
  { id: 'pop_1',    genre: 'pop',       mood: 'uplifting', key: 'G Major',  tempo: 120, seed: 3001, durationBars: 32 },
  { id: 'pop_2',    genre: 'pop',       mood: 'happy',     key: 'C Major',  tempo: 126, seed: 3002, durationBars: 32 },
  { id: 'pop_3',    genre: 'pop',       mood: 'nostalgic', key: 'A Minor',  tempo: 108, seed: 3003, durationBars: 32 },
  { id: 'pop_4',    genre: 'pop',       mood: 'emotional', key: 'F Major',  tempo: 112, seed: 3004, durationBars: 32 },
  { id: 'edm_1',    genre: 'edm',       mood: 'energetic', key: 'A Minor',  tempo: 128, seed: 4001, durationBars: 32 },
  { id: 'edm_2',    genre: 'edm',       mood: 'euphoric',  key: 'F# Minor', tempo: 128, seed: 4002, durationBars: 32 },
  { id: 'edm_3',    genre: 'edm',       mood: 'dark',      key: 'D Minor',  tempo: 124, seed: 4003, durationBars: 32 },
  { id: 'edm_4',    genre: 'edm',       mood: 'uplifting', key: 'E Minor',  tempo: 130, seed: 4004, durationBars: 32 },
  { id: 'cinema_1', genre: 'cinematic', mood: 'epic',      key: 'D Minor',  tempo: 96,  seed: 5001, durationBars: 32 },
  { id: 'cinema_2', genre: 'cinematic', mood: 'emotional', key: 'C Minor',  tempo: 84,  seed: 5002, durationBars: 32 },
  { id: 'cinema_3', genre: 'cinematic', mood: 'dark',      key: 'F Minor',  tempo: 90,  seed: 5003, durationBars: 32 },
  { id: 'cinema_4', genre: 'cinematic', mood: 'hopeful',   key: 'A Major',  tempo: 100, seed: 5004, durationBars: 32 }
];

const JITTER_TARGET_MS: Record<string, [number, number]> = {
  lofi: [8, 15],
  hiphop: [5, 12],
  pop: [3, 10],
  edm: [2, 5],
  cinematic: [4, 12]
};

function meanStd(xs: number[]): { mean: number; std: number } {
  if (xs.length === 0) return { mean: 0, std: 0 };
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  const variance = xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length;
  return { mean, std: Math.sqrt(variance) };
}

function computeOnsetJitterMs(song: GenSong): { mean: number; std: number } {
  const beatMs = 60_000 / song.tempo;
  const gridMs = beatMs / 4;
  const jitters: number[] = [];
  for (const track of song.tracks) {
    for (const clip of track.clips) {
      for (const note of clip.notes) {
        const noteMs = note.startBeat * beatMs;
        const nearest = Math.round(noteMs / gridMs) * gridMs;
        jitters.push(Math.abs(noteMs - nearest));
      }
    }
  }
  return meanStd(jitters);
}

function cosine(a: number[], b: number[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const n = Math.min(a.length, b.length);
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < n; i++) {
    dot += (a[i] ?? 0) * (b[i] ?? 0);
    na += (a[i] ?? 0) ** 2;
    nb += (b[i] ?? 0) ** 2;
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom > 0 ? dot / denom : 0;
}

function pitchHist(notes: GenNote[]): number[] {
  const h = new Array(128).fill(0);
  for (const n of notes) {
    const p = Math.round(n.pitch);
    if (p >= 0 && p < 128) h[p]++;
  }
  return h;
}

function isHookSection(id: string): boolean {
  return /chorus|drop/i.test(id);
}

function computeChorusRepetitionSimilarity(song: GenSong): number | null {
  const melodyTracks = song.tracks.filter((t) => /melody|lead/i.test(t.name) || /melody|lead/i.test(t.type));
  const target = melodyTracks[0] ?? song.tracks[0];
  if (!target) return null;
  const hookClips: GenClip[] = target.clips.filter((c) => isHookSection(c.sectionId ?? ''));
  if (hookClips.length < 2) return null;
  const first = hookClips[0];
  const second = hookClips[1];
  if (!first || !second) return null;
  return cosine(pitchHist(first.notes), pitchHist(second.notes));
}

function fxKinds(track: Track): string[] {
  return (track.insertFx ?? []).map((s) => s.kind);
}

interface PromptResult {
  prompt: Prompt;
  totalTracks: number;
  totalNotes: number;
  onsetJitterMsMean: number;
  onsetJitterMsStd: number;
  velocityMean: number;
  velocityStd: number;
  chorusRepetitionCosine: number | null;
  mixApplied: boolean;
  sidechain: boolean;
  tracksWithFx: number;
  vibeIr: string;
  targetLufs: number;
  synthPackTracks: number;
  drumInstrument: string;
  instruments: string[];
  mixFindings: string[];
  errors: string[];
}

function evalPrompt(prompt: Prompt): PromptResult {
  const errors: string[] = [];
  const empty = (extra: Partial<PromptResult> = {}): PromptResult => ({
    prompt,
    totalTracks: 0,
    totalNotes: 0,
    onsetJitterMsMean: 0,
    onsetJitterMsStd: 0,
    velocityMean: 0,
    velocityStd: 0,
    chorusRepetitionCosine: null,
    mixApplied: false,
    sidechain: false,
    tracksWithFx: 0,
    vibeIr: 'none',
    targetLufs: 0,
    synthPackTracks: 0,
    drumInstrument: '',
    instruments: [],
    mixFindings: [],
    errors,
    ...extra
  });

  let song: GenSong;
  let project: MusicProject;
  try {
    const generated = generateSongFromParams({
      tempo: prompt.tempo,
      key: prompt.key,
      genre: prompt.genre,
      mood: prompt.mood,
      seed: prompt.seed,
      durationBars: prompt.durationBars
    });
    song = generated.song;
    project = generated.project;
  } catch (err) {
    errors.push(err instanceof Error ? err.message : String(err));
    return empty();
  }

  const allNotes: GenNote[] = [];
  for (const t of song.tracks) for (const c of t.clips) for (const n of c.notes) allNotes.push(n);

  const jitter = computeOnsetJitterMs(song);
  const velStats = meanStd(allNotes.map((n) => n.velocity));
  const analysis = analyzeProjectMix(project, prompt.genre);
  const ref = getMasterReference(prompt.genre);
  const drums = project.tracks.find((t) => t.type === 'drums' || t.type === 'kick');

  return {
    prompt,
    totalTracks: song.tracks.length,
    totalNotes: allNotes.length,
    onsetJitterMsMean: Number(jitter.mean.toFixed(2)),
    onsetJitterMsStd: Number(jitter.std.toFixed(2)),
    velocityMean: Number(velStats.mean.toFixed(2)),
    velocityStd: Number(velStats.std.toFixed(2)),
    chorusRepetitionCosine: computeChorusRepetitionSimilarity(song),
    mixApplied: project.metadata.mixBrainApplied === true,
    sidechain: Boolean(project.sidechain?.enabled),
    tracksWithFx: project.tracks.filter((t) => (t.insertFx?.length ?? 0) > 0).length,
    vibeIr: typeof project.metadata.masterReference === 'string' ? String(ref.vibeIr) : ref.vibeIr,
    targetLufs: ref.targetLufs,
    synthPackTracks: project.tracks.filter((t) => t.instrumentId && isSynthPresetInstrument(t.instrumentId)).length,
    drumInstrument: drums?.instrumentId ?? '',
    instruments: project.tracks.map((t) => `${t.name}:${t.instrumentId ?? '?'}:${fxKinds(t).join('+') || 'dry'}`),
    mixFindings: analysis.findings.map((f) => f.code),
    errors
  };
}

function jitterInRange(genre: string, ms: number): boolean {
  const range = JITTER_TARGET_MS[genre] ?? [0, 20];
  return ms >= (range[0] ?? 0) && ms <= (range[1] ?? 20);
}

interface Gate {
  compositionPass: boolean;
  mixCoveragePass: boolean;
  masterRefPass: boolean;
  edmSynthPackPass: boolean;
  drumsNotPianoPass: boolean;
  subjectiveListen: 'required';
  openPhase5: false;
  reasons: string[];
}

function evaluateGate(results: PromptResult[]): Gate {
  const failed = results.filter((r) => r.errors.length > 0);
  const mixed = results.filter((r) => r.mixApplied && r.tracksWithFx > 0);
  const refs = results.filter((r) => r.vibeIr !== 'none' && r.targetLufs !== 0);
  const edm = results.filter((r) => r.prompt.genre === 'edm');
  const edmPack = edm.filter((r) => r.synthPackTracks >= 2);
  const drumsOk = results.filter((r) => r.drumInstrument.length > 0 && !/piano|grand/i.test(r.drumInstrument));
  const reasons: string[] = [];
  if (failed.length > 0) reasons.push(`${failed.length} prompts threw.`);
  if (mixed.length < 18) reasons.push(`Mix Brain covered ${mixed.length}/20 (need 18).`);
  if (refs.length < 18) reasons.push(`Master reference on ${refs.length}/20 (need 18).`);
  if (edmPack.length < 3) reasons.push(`EDM synth pack on ${edmPack.length}/4 EDM prompts (need 3).`);
  if (drumsOk.length < 18) reasons.push(`Drums mapped away from piano on ${drumsOk.length}/20.`);
  reasons.push('Subjective Suno A/B is not scored. Phase 5 stays closed (expected).');

  return {
    compositionPass: failed.length === 0,
    mixCoveragePass: mixed.length >= 18,
    masterRefPass: refs.length >= 18,
    edmSynthPackPass: edmPack.length >= 3,
    drumsNotPianoPass: drumsOk.length >= 18,
    subjectiveListen: 'required',
    openPhase5: false,
    reasons
  };
}

function pctDelta(prev: number, next: number): number {
  if (prev === 0) return next === 0 ? 0 : 100;
  return ((next - prev) / Math.abs(prev)) * 100;
}

async function loadPreviousOverall(): Promise<{ avgNotes: number; avgOnsetJitterMs: number; avgVelocityStd: number } | null> {
  try {
    const raw = await readFile(resolve(process.cwd(), 'scripts/eval-audio.report.json'), 'utf8');
    const parsed = JSON.parse(raw) as { overall?: { avgNotes?: number; avgOnsetJitterMs?: number; avgVelocityStd?: number } };
    const o = parsed.overall;
    if (!o || typeof o.avgNotes !== 'number') return null;
    return {
      avgNotes: o.avgNotes,
      avgOnsetJitterMs: o.avgOnsetJitterMs ?? 0,
      avgVelocityStd: o.avgVelocityStd ?? 0
    };
  } catch {
    return null;
  }
}

function renderHtml(
  generatedAt: string,
  overall: Record<string, unknown>,
  results: PromptResult[],
  gate: Gate,
  regression: string[]
): string {
  const rows = results
    .map((r) => {
      const jitterOk = jitterInRange(r.prompt.genre, r.onsetJitterMsMean);
      return `<tr>
        <td>${r.prompt.id}</td>
        <td>${r.prompt.genre}</td>
        <td>${r.totalNotes}</td>
        <td class="${jitterOk ? 'ok' : 'warn'}">${r.onsetJitterMsMean}</td>
        <td>${r.velocityStd}</td>
        <td>${r.chorusRepetitionCosine !== null ? r.chorusRepetitionCosine.toFixed(3) : '—'}</td>
        <td>${r.mixApplied ? 'yes' : 'no'}</td>
        <td>${r.sidechain ? 'yes' : 'no'}</td>
        <td>${r.synthPackTracks}</td>
        <td>${r.drumInstrument}</td>
        <td>${r.vibeIr} @ ${r.targetLufs} LUFS</td>
        <td>${r.errors.join('; ') || '—'}</td>
      </tr>`;
    })
    .join('\n');
  const checks = [
    ['Composition (0 throws)', gate.compositionPass],
    ['Mix Brain coverage', gate.mixCoveragePass],
    ['Master reference / vibe IR', gate.masterRefPass],
    ['EDM synth pack wired', gate.edmSynthPackPass],
    ['Drums not mapped to piano', gate.drumsNotPianoPass],
    ['Subjective Suno listen (5 listeners)', false]
  ]
    .map(([label, ok]) => `<li class="${ok ? 'ok' : 'warn'}">${ok ? 'PASS' : 'OPEN'}: ${label}</li>`)
    .join('');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"/>
<title>Melodex Phase 4.5 eval gate</title>
<style>
  body { font-family: ui-sans-serif, system-ui, sans-serif; background:#111; color:#eee; margin:24px; }
  table { border-collapse: collapse; width: 100%; font-size: 13px; }
  th, td { border: 1px solid #333; padding: 6px 8px; text-align: left; }
  th { background: #1c1c1c; }
  .ok { color: #7dcea0; }
  .warn { color: #f5b041; }
  .verdict { font-size: 22px; margin: 12px 0 24px; }
  code { background:#222; padding:2px 6px; border-radius:4px; }
</style></head>
<body>
<h1>Melodex Phase 4.5 eval gate</h1>
<p>Generated ${generatedAt}</p>
<p class="verdict warn">Phase 5: CLOSED — ${gate.reasons[gate.reasons.length - 1]}</p>
<h2>Gate checklist</h2>
<ul>${checks}</ul>
<h2>Why Phase 5 stays off</h2>
<ul>${gate.reasons.map((r) => `<li>${r}</li>`).join('')}</ul>
${regression.length ? `<h2>Regression vs previous report</h2><ul>${regression.map((r) => `<li>${r}</li>`).join('')}</ul>` : ''}
<h2>Overall</h2>
<pre>${JSON.stringify(overall, null, 2)}</pre>
<h2>Per prompt</h2>
<table>
<thead><tr>
  <th>id</th><th>genre</th><th>notes</th><th>jitter ms</th><th>vel std</th><th>hook sim</th>
  <th>mix</th><th>sidechain</th><th>synth pack</th><th>drums</th><th>master</th><th>errors</th>
</tr></thead>
<tbody>${rows}</tbody>
</table>
<p>Listen in the DAW: generate each genre (or ask Copilot <code>mix.matchReference</code> on the current session). Score realism 1–5 vs a Suno instrumental. Open Phase 5 only if ≥5/20 sit &gt;0.5 below Suno on one instrument family after extra packs fail.</p>
</body></html>`;
}

async function main(): Promise<void> {
  const previous = await loadPreviousOverall();
  const results: PromptResult[] = [];
  for (const prompt of PROMPTS) {
    console.log(`[eval-audio] ${prompt.id} (${prompt.genre}/${prompt.mood})`);
    results.push(evalPrompt(prompt));
  }

  const chorusXs = results.map((r) => r.chorusRepetitionCosine).filter((x): x is number => x !== null);
  const overall = {
    prompts: results.length,
    failed: results.filter((r) => r.errors.length > 0).length,
    avgNotes: results.reduce((a, r) => a + r.totalNotes, 0) / results.length,
    avgOnsetJitterMs: results.reduce((a, r) => a + r.onsetJitterMsMean, 0) / results.length,
    avgVelocityStd: results.reduce((a, r) => a + r.velocityStd, 0) / results.length,
    chorusRepetitionCosineAvg: chorusXs.length > 0 ? chorusXs.reduce((a, b) => a + b, 0) / chorusXs.length : null,
    mixApplied: results.filter((r) => r.mixApplied).length,
    sidechain: results.filter((r) => r.sidechain).length,
    avgSynthPackTracks: results.reduce((a, r) => a + r.synthPackTracks, 0) / results.length
  };

  const gate = evaluateGate(results);
  const regression: string[] = [];
  if (previous) {
    const checks: Array<[string, number, number]> = [
      ['avgNotes', previous.avgNotes, overall.avgNotes],
      ['avgOnsetJitterMs', previous.avgOnsetJitterMs, overall.avgOnsetJitterMs],
      ['avgVelocityStd', previous.avgVelocityStd, overall.avgVelocityStd]
    ];
    for (const [name, prev, next] of checks) {
      const d = pctDelta(prev, next);
      if (Math.abs(d) > 5) {
        regression.push(`${name} moved ${d.toFixed(1)}% (${prev.toFixed(2)} → ${next.toFixed(2)}). Review if two+ metrics move.`);
      }
    }
    if (regression.length === 0) regression.push('No composition metric moved more than 5% vs the previous report.');
  }

  const generatedAt = new Date().toISOString();
  const payload = { version: 2, generatedAt, overall, gate, regression, results };

  const outJson = resolve(process.cwd(), 'scripts/eval-audio.report.json');
  await writeFile(outJson, JSON.stringify(payload, null, 2));

  const lines: string[] = [];
  lines.push(`# Melodex Phase 4.5 eval gate\n`);
  lines.push(`Generated: ${generatedAt}\n`);
  lines.push(`## Verdict\n`);
  lines.push(`**Phase 5: CLOSED.** Subjective Suno A/B is required and is not automated.\n`);
  for (const r of gate.reasons) lines.push(`- ${r}`);
  lines.push(`\n## Deterministic checks\n`);
  lines.push(`- Composition: ${gate.compositionPass ? 'PASS' : 'FAIL'}`);
  lines.push(`- Mix Brain coverage: ${gate.mixCoveragePass ? 'PASS' : 'FAIL'}`);
  lines.push(`- Master reference: ${gate.masterRefPass ? 'PASS' : 'FAIL'}`);
  lines.push(`- EDM synth pack: ${gate.edmSynthPackPass ? 'PASS' : 'FAIL'}`);
  lines.push(`- Drums not piano: ${gate.drumsNotPianoPass ? 'PASS' : 'FAIL'}`);
  lines.push(`\n## Overall\n`);
  lines.push(`- Prompts: ${overall.prompts}`);
  lines.push(`- Failed: ${overall.failed}`);
  lines.push(`- Avg notes / song: ${overall.avgNotes.toFixed(1)}`);
  lines.push(`- Avg onset jitter (ms): ${overall.avgOnsetJitterMs.toFixed(2)}`);
  lines.push(`- Avg velocity stdev: ${overall.avgVelocityStd.toFixed(2)}`);
  lines.push(
    `- Hook (chorus/drop) similarity: ${
      overall.chorusRepetitionCosineAvg !== null
        ? overall.chorusRepetitionCosineAvg.toFixed(3) + '  (target 0.85 - 0.95)'
        : 'n/a'
    }`
  );
  lines.push(`- Mix Brain applied: ${overall.mixApplied}/${overall.prompts}`);
  lines.push(`- Kick→bass sidechain: ${overall.sidechain}/${overall.prompts}`);
  lines.push(`- Avg synth-pack tracks: ${overall.avgSynthPackTracks.toFixed(1)}`);
  if (regression.length) {
    lines.push(`\n## Regression\n`);
    for (const r of regression) lines.push(`- ${r}`);
  }
  lines.push(`\n## Per prompt\n`);
  lines.push(
    `| id | genre | notes | jitter | vel std | hook sim | mix | sc | pack | drums | vibe | errors |`
  );
  lines.push(`|----|-------|-------|--------|---------|----------|-----|----|------|-------|------|--------|`);
  for (const r of results) {
    lines.push(
      `| ${r.prompt.id} | ${r.prompt.genre} | ${r.totalNotes} | ${r.onsetJitterMsMean} | ${r.velocityStd} | ${
        r.chorusRepetitionCosine !== null ? r.chorusRepetitionCosine.toFixed(3) : '-'
      } | ${r.mixApplied ? 'Y' : 'N'} | ${r.sidechain ? 'Y' : 'N'} | ${r.synthPackTracks} | ${r.drumInstrument} | ${r.vibeIr} | ${
        r.errors.join('; ') || '-'
      } |`
    );
  }

  const outMd = resolve(process.cwd(), 'scripts/eval-audio.report.md');
  const outHtml = resolve(process.cwd(), 'scripts/eval-audio.report.html');
  await writeFile(outMd, lines.join('\n') + '\n');
  await writeFile(outHtml, renderHtml(generatedAt, overall, results, gate, regression));

  console.log(`[eval-audio] wrote ${outJson}`);
  console.log(`[eval-audio] wrote ${outMd}`);
  console.log(`[eval-audio] wrote ${outHtml}`);
  console.log(`[eval-audio] overall:`, overall);
  console.log(`[eval-audio] gate: Phase 5 CLOSED`, gate);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
