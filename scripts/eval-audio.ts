/**
 * Phase 1 (eval framework): run a fixed 20-prompt benchmark against the
 * current Melodex build and print deterministic metrics.
 *
 * This is the regression harness described in section 9 of the plan. It runs
 * headlessly (no Electron GUI) by driving `generateSong` from
 * `src/core-music/generator/SongGenerator.ts` for each prompt, then computing
 * musical-side metrics on the generated notes:
 *
 *  - noteCount / trackCount
 *  - onsetVariance          — jitter around quantized grid (ms at bpm)
 *  - averageVelocity + stdev — dynamic range proxy
 *  - chorusRepetitionCosine  — how similar chorus 1 and chorus 2 melody note
 *                              sequences are (target: 0.85 - 0.95, not 1.0)
 *
 * Audio-side metrics (LUFS, spectral balance, true-peak) require an offline
 * render and are stubbed for a follow-up phase. This first pass gates the
 * *composition* layer, which is where Phase 1's biggest wins live.
 *
 * Run:
 *   npx tsx scripts/eval-audio.ts
 *
 * Writes:
 *   scripts/eval-audio.report.json  (raw metrics for regression comparison)
 *   scripts/eval-audio.report.md    (human-readable summary)
 */

import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

// The generator ships as pure TS with no Electron / DOM dependencies, so we
// can import it directly under tsx.
import { generateSong } from '../src/core-music/generator/SongGenerator';
import type { GenSong, GenClip, GenNote } from '../src/core-music/types';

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

// ---------------------------------------------------------------------------
// Metrics
// ---------------------------------------------------------------------------

function meanStd(xs: number[]): { mean: number; std: number } {
  if (xs.length === 0) return { mean: 0, std: 0 };
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  const variance = xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length;
  return { mean, std: Math.sqrt(variance) };
}

/** Onset jitter (ms) relative to nearest 1/16 grid, per note across the whole song. */
function computeOnsetJitterMs(song: GenSong): { mean: number; std: number } {
  const beatMs = 60_000 / song.tempo;
  const gridMs = beatMs / 4; // 1/16 note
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

/** Cosine similarity between two vectors, safe on zeros. */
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

/** Build a 128-bin pitch histogram from a note list. */
function pitchHist(notes: GenNote[]): number[] {
  const h = new Array(128).fill(0);
  for (const n of notes) {
    const p = Math.round(n.pitch);
    if (p >= 0 && p < 128) h[p]++;
  }
  return h;
}

/**
 * Similarity between the melody notes of chorus 1 vs chorus 2. Targets:
 *   1.00 => identical (bad — plan calls this out as boring)
 *   0.85-0.95 => healthy variation on top of a recognizable hook
 *   <0.5 => the chorus lost its identity between repetitions
 */
function computeChorusRepetitionSimilarity(song: GenSong): number | null {
  const melodyTracks = song.tracks.filter((t) => /melody|lead/i.test(t.name) || /melody|lead/i.test(t.type));
  const target = melodyTracks[0] ?? song.tracks[0];
  if (!target) return null;
  const chorusClips: GenClip[] = target.clips.filter((c) => /chorus/i.test(c.sectionId ?? ''));
  if (chorusClips.length < 2) return null;
  const first = chorusClips[0];
  const second = chorusClips[1];
  if (!first || !second) return null;
  return cosine(pitchHist(first.notes), pitchHist(second.notes));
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
  errors: string[];
}

function evalPrompt(prompt: Prompt): PromptResult {
  const errors: string[] = [];
  let song: GenSong | null = null;
  try {
    song = generateSong({
      tempo: prompt.tempo,
      key: prompt.key,
      genre: prompt.genre,
      mood: prompt.mood,
      seed: prompt.seed,
      durationBars: prompt.durationBars
    });
  } catch (err) {
    errors.push(err instanceof Error ? err.message : String(err));
    return {
      prompt,
      totalTracks: 0,
      totalNotes: 0,
      onsetJitterMsMean: 0,
      onsetJitterMsStd: 0,
      velocityMean: 0,
      velocityStd: 0,
      chorusRepetitionCosine: null,
      errors
    };
  }

  const allNotes: GenNote[] = [];
  for (const t of song.tracks) for (const c of t.clips) for (const n of c.notes) allNotes.push(n);

  const jitter = computeOnsetJitterMs(song);
  const velStats = meanStd(allNotes.map((n) => n.velocity));

  return {
    prompt,
    totalTracks: song.tracks.length,
    totalNotes: allNotes.length,
    onsetJitterMsMean: Number(jitter.mean.toFixed(2)),
    onsetJitterMsStd: Number(jitter.std.toFixed(2)),
    velocityMean: Number(velStats.mean.toFixed(2)),
    velocityStd: Number(velStats.std.toFixed(2)),
    chorusRepetitionCosine:
      computeChorusRepetitionSimilarity(song) ??
      null,
    errors
  };
}

async function main(): Promise<void> {
  const results: PromptResult[] = [];
  for (const prompt of PROMPTS) {
    console.log(`[eval-audio] ${prompt.id} (${prompt.genre}/${prompt.mood})`);
    results.push(evalPrompt(prompt));
  }

  const overall = {
    prompts: results.length,
    failed: results.filter((r) => r.errors.length > 0).length,
    avgNotes: results.reduce((a, r) => a + r.totalNotes, 0) / results.length,
    avgOnsetJitterMs: results.reduce((a, r) => a + r.onsetJitterMsMean, 0) / results.length,
    avgVelocityStd: results.reduce((a, r) => a + r.velocityStd, 0) / results.length,
    chorusRepetitionCosineAvg: (() => {
      const xs = results.map((r) => r.chorusRepetitionCosine).filter((x): x is number => x !== null);
      return xs.length > 0 ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
    })()
  };

  const outJson = resolve(process.cwd(), 'scripts/eval-audio.report.json');
  await writeFile(outJson, JSON.stringify({ version: 1, generatedAt: new Date().toISOString(), overall, results }, null, 2));

  const lines: string[] = [];
  lines.push(`# Melodex audio-generation eval\n`);
  lines.push(`Generated: ${new Date().toISOString()}\n`);
  lines.push(`## Overall\n`);
  lines.push(`- Prompts: ${overall.prompts}`);
  lines.push(`- Failed: ${overall.failed}`);
  lines.push(`- Avg notes / song: ${overall.avgNotes.toFixed(1)}`);
  lines.push(`- Avg onset jitter (ms): ${overall.avgOnsetJitterMs.toFixed(2)}`);
  lines.push(`- Avg velocity stdev: ${overall.avgVelocityStd.toFixed(2)}`);
  lines.push(
    `- Chorus-1 vs Chorus-2 similarity: ${
      overall.chorusRepetitionCosineAvg !== null
        ? overall.chorusRepetitionCosineAvg.toFixed(3) + '  (target 0.85 - 0.95)'
        : 'n/a'
    }`
  );
  lines.push(`\n## Per prompt\n`);
  lines.push(`| id | genre | mood | notes | jitter ms | vel std | chorus sim | errors |`);
  lines.push(`|----|-------|------|-------|-----------|---------|------------|--------|`);
  for (const r of results) {
    lines.push(
      `| ${r.prompt.id} | ${r.prompt.genre} | ${r.prompt.mood} | ${r.totalNotes} | ${r.onsetJitterMsMean} | ${r.velocityStd} | ${
        r.chorusRepetitionCosine !== null ? r.chorusRepetitionCosine.toFixed(3) : '-'
      } | ${r.errors.join('; ') || '-'} |`
    );
  }

  const outMd = resolve(process.cwd(), 'scripts/eval-audio.report.md');
  await writeFile(outMd, lines.join('\n') + '\n');

  console.log(`[eval-audio] wrote ${outJson}`);
  console.log(`[eval-audio] wrote ${outMd}`);
  console.log(`[eval-audio] overall:`, overall);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
