import type { Clip, MusicProject, Track } from '../../../common/types';
import type {
  GenerationValidationReport,
  ValidateGenerationOptions,
} from '../types/report';

function trackClips(track: Track): Clip[] {
  return track.midiData?.clips ?? track.clips ?? [];
}

function isBass(track: Track): boolean {
  return (
    track.type === 'bass' ||
    track.type === 'sub_bass' ||
    track.type === 'synth_bass' ||
    track.role === 'bass'
  );
}

function isHarmony(track: Track): boolean {
  return (
    track.type === 'piano' ||
    track.type === 'electric_piano' ||
    track.type === 'pads' ||
    track.role === 'harmony'
  );
}

function isDrums(track: Track): boolean {
  return (
    track.type === 'drums' ||
    track.type === 'percussion' ||
    track.role === 'drums' ||
    track.role === 'rhythm'
  );
}

function isLead(track: Track): boolean {
  return (
    track.type === 'lead' ||
    track.type === 'synth_lead' ||
    track.role === 'lead' ||
    track.role === 'melody'
  );
}

function notesOverlap(
  a: { startTick: number; durationTicks: number; pitch: number },
  b: { startTick: number; durationTicks: number; pitch: number },
): boolean {
  if (a.pitch !== b.pitch) return false;
  const aEnd = a.startTick + a.durationTicks;
  const bEnd = b.startTick + b.durationTicks;
  return a.startTick < bEnd && b.startTick < aEnd;
}

const DEFAULT_THRESHOLD = 70;

/**
 * Musical validation of a generated MusicProject (not corpus schema validation).
 */
export function validateGeneratedProject(
  project: MusicProject,
  options: ValidateGenerationOptions = {},
): GenerationValidationReport {
  const threshold = options.healthyThreshold ?? DEFAULT_THRESHOLD;
  const minTracks = options.minTracks ?? 3;
  const warnings: string[] = [];
  const failedChecks: string[] = [];
  let score = 100;

  const tracks = project.tracks ?? [];
  let clipCount = 0;
  let noteCount = 0;
  let emptyTrackCount = 0;
  let emptyClipCount = 0;
  let invalidNoteCount = 0;
  let heavyOverlapCount = 0;
  let velocitySum = 0;
  let velocityN = 0;
  let coveredBars = 0;

  let hasBass = false;
  let hasHarmony = false;
  let hasDrums = false;
  let hasLead = false;
  let drumsHaveKick = false;
  let drumsHaveSnare = false;

  for (const track of tracks) {
    if (isBass(track)) hasBass = true;
    if (isHarmony(track)) hasHarmony = true;
    if (isDrums(track)) hasDrums = true;
    if (isLead(track)) hasLead = true;

    const clips = trackClips(track);
    let trackNotes = 0;
    for (const clip of clips) {
      clipCount += 1;
      const notes = clip.notes ?? [];
      if (notes.length === 0) emptyClipCount += 1;
      trackNotes += notes.length;

      const clipEndBar = clip.startBar + clip.lengthBars - 1;
      coveredBars = Math.max(coveredBars, clipEndBar);

      for (let i = 0; i < notes.length; i++) {
        const n = notes[i]!;
        noteCount += 1;
        if (
          n.pitch < 0 ||
          n.pitch > 127 ||
          n.velocity < 1 ||
          n.velocity > 127 ||
          n.durationTicks <= 0
        ) {
          invalidNoteCount += 1;
        }
        velocitySum += n.velocity;
        velocityN += 1;
        if (isDrums(track)) {
          if (n.pitch === 36 || n.pitch === 35) drumsHaveKick = true;
          if (n.pitch === 38 || n.pitch === 40) drumsHaveSnare = true;
        }
        for (let j = i + 1; j < notes.length; j++) {
          const m = notes[j]!;
          if (notesOverlap(n, m)) heavyOverlapCount += 1;
        }
      }
    }
    if (trackNotes === 0) emptyTrackCount += 1;
  }

  const arrangementBars =
    project.arrangement?.reduce((s, sec) => s + Math.max(1, sec.length), 0) ??
    project.durationBars ??
    options.expectedBars ??
    8;

  // Hard fails
  if (noteCount === 0) {
    failedChecks.push('zero_notes');
    score -= 50;
    warnings.push('Project has zero notes.');
  }
  if (tracks.length < minTracks) {
    failedChecks.push('track_count_low');
    score -= 25;
    warnings.push(`Track count ${tracks.length} below minimum ${minTracks}.`);
  }
  if (clipCount < 1) {
    failedChecks.push('no_clips');
    score -= 30;
    warnings.push('No clips in project.');
  }

  // Soft / structural
  if (emptyTrackCount > Math.floor(tracks.length / 2) && tracks.length > 0) {
    failedChecks.push('majority_empty_tracks');
    score -= 20;
    warnings.push('Majority of tracks have no notes.');
  }
  if (invalidNoteCount > 0) {
    failedChecks.push('invalid_note_ranges');
    score -= Math.min(25, invalidNoteCount * 2);
    warnings.push(`${invalidNoteCount} note(s) with invalid pitch/velocity/duration.`);
  }
  if (heavyOverlapCount > noteCount * 0.25 && noteCount > 8) {
    failedChecks.push('heavy_note_overlaps');
    score -= 15;
    warnings.push('Heavy same-pitch overlaps within clips.');
  }
  if (hasDrums && !drumsHaveKick && !drumsHaveSnare && noteCount > 0) {
    failedChecks.push('impossible_drum_pattern');
    score -= 12;
    warnings.push('Drums track present but no kick/snare pitches found.');
  }
  if (tracks.length >= 4 && !hasBass) {
    failedChecks.push('missing_bass');
    score -= 18;
    warnings.push('Multi-track idea missing bass.');
  }
  if (tracks.length >= 4 && !hasHarmony) {
    failedChecks.push('missing_harmony');
    score -= 15;
    warnings.push('Multi-track idea missing harmony/chords.');
  }
  if (arrangementBars > 0 && coveredBars > 0 && coveredBars < arrangementBars * 0.25) {
    failedChecks.push('section_consistency');
    score -= 10;
    warnings.push('Clip coverage is much shorter than arrangement length.');
  }

  const densityPerBar =
    arrangementBars > 0 ? noteCount / arrangementBars : noteCount;
  if (densityPerBar < 0.5 && noteCount > 0 && arrangementBars >= 4) {
    failedChecks.push('note_density_sparse');
    score -= 8;
    warnings.push('Note density is extremely sparse.');
  }
  if (densityPerBar > 80) {
    failedChecks.push('note_density_extreme');
    score -= 10;
    warnings.push('Note density is extremely high.');
  }

  const meanVelocity = velocityN > 0 ? velocitySum / velocityN : undefined;
  if (
    meanVelocity !== undefined &&
    velocityN > 4 &&
    (meanVelocity <= 1 || meanVelocity >= 127)
  ) {
    failedChecks.push('velocity_distribution');
    score -= 10;
    warnings.push('Velocity distribution is degenerate (all at extremes).');
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  const hardFails = new Set([
    'zero_notes',
    'no_clips',
    'track_count_low',
    'invalid_note_ranges',
  ]);
  const hasHardFail = failedChecks.some((c) => hardFails.has(c));
  const healthy = !hasHardFail && score >= threshold;

  return {
    healthy,
    score,
    warnings,
    failedChecks,
    metrics: {
      trackCount: tracks.length,
      clipCount,
      noteCount,
      emptyTrackCount,
      emptyClipCount,
      hasBass,
      hasHarmony,
      hasDrums,
      hasLead,
      ...(meanVelocity !== undefined ? { meanVelocity } : {}),
      densityPerBar,
      invalidNoteCount,
      heavyOverlapCount,
      arrangementBars,
      coveredBars,
    },
  };
}
