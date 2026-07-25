import type { CorpusDocument } from '../../corpus/document/types';
import type { MusicProject } from '../../../common/types';
import type { ArrangementMetrics, TrackActivityBars } from '../types';

const PPQ_FALLBACK = 480;

function clampScore(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n)));
}

function variance(values: number[]): number {
  if (values.length < 2) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const v =
    values.reduce((acc, x) => acc + (x - mean) ** 2, 0) / (values.length - 1);
  return v;
}

function pitchNgrams(pitches: number[], n = 4): Map<string, number> {
  const counts = new Map<string, number>();
  if (pitches.length < n) return counts;
  for (let i = 0; i <= pitches.length - n; i++) {
    const key = pitches.slice(i, i + n).join(',');
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

function ticksPerBar(ppq: number): number {
  return ppq * 4;
}

function barIndex(tick: number, tpb: number): number {
  return Math.floor(Math.max(0, tick) / tpb) + 1;
}

/**
 * Compute arrangement metrics from a CorpusDocument (preferred training target).
 */
export function computeArrangementMetricsFromCorpus(
  document: CorpusDocument,
): ArrangementMetrics {
  const ppq = document.timeline.ppq || PPQ_FALLBACK;
  const tpb = ticksPerBar(ppq);
  const lengthTicks =
    document.timeline.lengthTicks ??
    Math.max(
      tpb,
      ...document.clips.map((c) => c.startTick + c.lengthTicks),
      0,
    );
  const barCount = Math.max(1, Math.ceil(lengthTicks / tpb));

  let noteCount = 0;
  const velocities: number[] = [];
  const allPitches: number[] = [];
  const warnings: string[] = [];

  const clipsByTrack = new Map<string, typeof document.clips>();
  for (const clip of document.clips) {
    const list = clipsByTrack.get(String(clip.trackId)) ?? [];
    clipsByTrack.set(String(clip.trackId), [...list, clip]);
  }

  const activeBarsPerTrack: TrackActivityBars[] = [];
  let multiClipTracks = 0;
  let tracksWithSilenceGaps = 0;
  let staggeredStarts = 0;

  for (const track of [...document.tracks].sort((a, b) => a.order - b.order)) {
    const tid = String(track.id);
    const clips = [...(clipsByTrack.get(tid) ?? [])].sort(
      (a, b) => a.startTick - b.startTick,
    );
    const active = new Set<number>();
    let silenceGaps = 0;

    for (let i = 0; i < clips.length; i++) {
      const clip = clips[i]!;
      if (clip.content.kind === 'empty') {
        silenceGaps += 1;
      }
      if (clip.content.kind === 'midi' || clip.content.kind === 'hybrid') {
        for (const note of clip.content.notes) {
          noteCount += 1;
          velocities.push(note.velocity);
          allPitches.push(note.pitch);
          const start = clip.startTick + note.startTick;
          const end = start + note.durationTicks;
          for (let t = start; t < end; t += tpb) {
            active.add(barIndex(t, tpb));
          }
          active.add(barIndex(start, tpb));
        }
      }
      if (i > 0) {
        const prev = clips[i - 1]!;
        const gap = clip.startTick - (prev.startTick + prev.lengthTicks);
        if (gap >= tpb / 2) silenceGaps += 1;
      }
    }

    if (clips.length > 1) multiClipTracks += 1;
    if (silenceGaps > 0) tracksWithSilenceGaps += 1;

    const firstActive = clips.find(
      (c) =>
        c.content.kind === 'midi' ||
        c.content.kind === 'hybrid' ||
        (c.startTick > 0 && c.kind !== 'empty'),
    );
    if (firstActive && firstActive.startTick >= tpb) staggeredStarts += 1;

    activeBarsPerTrack.push({
      trackId: tid,
      trackName: track.name,
      role: String(track.role),
      activeBars: [...active].sort((a, b) => a - b),
      activeBarCount: active.size,
      silenceGapCount: silenceGaps,
      clipCount: clips.length,
    });
  }

  if (document.clips.length === document.tracks.length) {
    const allFullSpan = document.clips.every(
      (c) => c.startTick === 0 && c.lengthTicks >= lengthTicks * 0.95,
    );
    if (allFullSpan) {
      warnings.push(
        'All clips span the full timeline — arrangement may be flattened',
      );
    }
  }

  const regions = document.timeline.regions ?? [];
  if (regions.length <= 1) {
    warnings.push('Few arrangement regions — section structure is weak');
  }

  const clipsWithRegion = document.clips.filter((c) => c.regionId).length;
  const regionLinkRatio =
    document.clips.length > 0 ? clipsWithRegion / document.clips.length : 0;

  // Arrangement: reward multi-clip, silence, staggered entrances, regions
  const arrangementScore = clampScore(
    20 +
      multiClipTracks * 12 +
      tracksWithSilenceGaps * 10 +
      staggeredStarts * 8 +
      Math.min(20, regions.length * 6) +
      regionLinkRatio * 15,
  );

  const ngrams = pitchNgrams(allPitches, 4);
  let motifReuse = 0;
  let motifCount = 0;
  for (const count of ngrams.values()) {
    if (count >= 2) {
      motifCount += 1;
      motifReuse += count - 1;
    }
  }

  // repetitionScore: high = healthy reuse without total monotony
  const uniqueRatio =
    allPitches.length > 0
      ? new Set(allPitches.map((p) => p % 12)).size / 12
      : 0;
  const repetitionScore = clampScore(
    35 + Math.min(40, motifReuse * 4) + uniqueRatio * 25,
  );

  const transitionScore = clampScore(
    25 +
      Math.min(35, regions.length * 8) +
      regionLinkRatio * 25 +
      (tracksWithSilenceGaps > 0 ? 15 : 0),
  );

  const harmonySpans = document.harmony?.spans ?? [];
  let covered = 0;
  for (const span of harmonySpans) {
    covered += span.span.lengthTicks;
  }
  const coverRatio = lengthTicks > 0 ? Math.min(1, covered / lengthTicks) : 0;
  const roots = new Set(
    harmonySpans
      .map((s) => s.root)
      .filter((r): r is number => typeof r === 'number'),
  );
  const harmonyConsistency = clampScore(
    coverRatio * 55 +
      Math.min(25, harmonySpans.length * 8) +
      (roots.size <= 3 ? 20 : 10),
  );

  const noteDensity =
    barCount > 0 && document.tracks.length > 0
      ? noteCount / (barCount * document.tracks.length)
      : 0;
  const velocityVariance = variance(velocities);

  const harmonySummary =
    harmonySpans
      .map((s) => s.romanOrFunction ?? (typeof s.root === 'number' ? `pc${s.root}` : null))
      .filter((x): x is string => Boolean(x))
      .slice(0, 8)
      .join(' → ') || 'none';

  if (noteCount === 0) warnings.push('No MIDI notes in document');
  if (document.tracks.length < 3) warnings.push('Fewer than 3 tracks');

  return {
    trackCount: document.tracks.length,
    clipCount: document.clips.length,
    noteCount,
    barCount,
    activeBarsPerTrack,
    arrangementScore,
    repetitionScore,
    motifReuse,
    motifCount,
    transitionScore,
    harmonyConsistency,
    noteDensity: Math.round(noteDensity * 100) / 100,
    velocityVariance: Math.round(velocityVariance * 100) / 100,
    harmonySummary,
    warnings,
  };
}

/**
 * Lightweight metrics from a Studio MusicProject (inspector / fallback).
 */
export function computeArrangementMetricsFromMusicProject(
  project: MusicProject,
): ArrangementMetrics {
  const barCount = Math.max(1, project.durationBars || 1);
  let noteCount = 0;
  let clipCount = 0;
  const velocities: number[] = [];
  const allPitches: number[] = [];
  const activeBarsPerTrack: TrackActivityBars[] = [];
  const warnings: string[] = [];

  let multiClip = 0;
  let silenceGaps = 0;
  let staggered = 0;

  for (const track of project.tracks) {
    const clips = track.clips ?? track.midiData?.clips ?? [];
    clipCount += clips.length;
    if (clips.length > 1) multiClip += 1;
    const active = new Set<number>();
    let trackGaps = 0;
    const sorted = [...clips].sort((a, b) => a.startBar - b.startBar);
    for (let i = 0; i < sorted.length; i++) {
      const clip = sorted[i]!;
      for (const note of clip.notes ?? []) {
        noteCount += 1;
        velocities.push(note.velocity);
        allPitches.push(note.pitch);
        const startBar =
          clip.startBar + Math.floor(note.startTick / (PPQ_FALLBACK * 4));
        active.add(startBar);
      }
      if (i > 0) {
        const prev = sorted[i - 1]!;
        if (clip.startBar > prev.startBar + prev.lengthBars) trackGaps += 1;
      }
    }
    if (trackGaps > 0) silenceGaps += 1;
    if (sorted[0] && sorted[0].startBar > 1) staggered += 1;
    activeBarsPerTrack.push({
      trackId: track.id,
      trackName: track.name,
      role: String(track.role ?? track.type),
      activeBars: [...active].sort((a, b) => a - b),
      activeBarCount: active.size,
      silenceGapCount: trackGaps,
      clipCount: clips.length,
    });
  }

  const sections = project.arrangement?.length ?? 0;
  if (sections <= 1) warnings.push('Single arrangement section');
  if (clipCount === project.tracks.length) {
    warnings.push('One clip per track — possible flattened arrangement');
  }

  const ngrams = pitchNgrams(allPitches, 4);
  let motifReuse = 0;
  let motifCount = 0;
  for (const count of ngrams.values()) {
    if (count >= 2) {
      motifCount += 1;
      motifReuse += count - 1;
    }
  }

  const arrangementScore = clampScore(
    20 + multiClip * 12 + silenceGaps * 10 + staggered * 8 + sections * 6,
  );
  const uniqueRatio =
    allPitches.length > 0
      ? new Set(allPitches.map((p) => p % 12)).size / 12
      : 0;
  const repetitionScore = clampScore(
    35 + Math.min(40, motifReuse * 4) + uniqueRatio * 25,
  );
  const transitionScore = clampScore(25 + sections * 10 + (silenceGaps ? 15 : 0));
  const harmonyConsistency = clampScore(
    project.key ? 70 : 40,
  );

  return {
    trackCount: project.tracks.length,
    clipCount,
    noteCount,
    barCount,
    activeBarsPerTrack,
    arrangementScore,
    repetitionScore,
    motifReuse,
    motifCount,
    transitionScore,
    harmonyConsistency,
    noteDensity:
      Math.round((noteCount / (barCount * Math.max(1, project.tracks.length))) * 100) /
      100,
    velocityVariance: Math.round(variance(velocities) * 100) / 100,
    harmonySummary: project.key || 'none',
    warnings,
  };
}
