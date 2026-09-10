import { barsToTicks } from '../common/clips';
import { getClipLength, getClipStartBar } from '../common/project';
import { getTrackClips } from '../common/tracks';
import type { MidiNoteEvent, MusicProject, Track } from '../common/types';
import { generateBassLine } from '../core-music/generator/BassLine';
import { sectionHarmonyPlanForRange } from './harmonyAtBar';
import { isBassTrackType, noteInBarRange, trackNoteSignature } from './notes';
import {
  bassEnergyForMutation,
  bassGenreFromProject,
  bassPatternSeed,
  phraseNotesToClipEvents
} from './scopedGenerate';
import type { BarRange, ConstraintReport, MusicalMutation } from './types';

function beatsPerBar(timeSignature: string): number {
  const match = timeSignature.trim().match(/^(\d+)\s*\/\s*\d+/);
  const beats = match ? Number(match[1]) : 4;
  return Number.isFinite(beats) && beats > 0 ? beats : 4;
}

function notesInRange(track: Track, range: BarRange): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  for (const clip of getTrackClips(track)) {
    const clipStart = getClipStartBar(clip);
    for (const note of clip.notes) {
      if (noteInBarRange(note.startTick, clipStart, range)) {
        notes.push(note);
      }
    }
  }
  return notes;
}

function hostClipStart(track: Track, range: BarRange): { startBar: number; endBar: number } {
  const clips = getTrackClips(track);
  const withNotes = clips.find((clip) =>
    clip.notes.some((note) => noteInBarRange(note.startTick, getClipStartBar(clip), range))
  );
  const host = withNotes ?? clips.find((clip) => {
    const start = getClipStartBar(clip);
    const end = start + getClipLength(clip);
    return start <= range.startBar && end >= range.endBar;
  });
  if (host) {
    const startBar = getClipStartBar(host);
    return { startBar, endBar: startBar + getClipLength(host) };
  }
  return { startBar: range.startBar, endBar: range.endBar };
}

function noteKey(note: MidiNoteEvent): string {
  return `${note.pitch}:${note.startTick}:${note.durationTicks}`;
}

function bassInstrumentOk(track: Track): boolean {
  if (/melodic\s+tom/i.test(track.name)) {
    return false;
  }
  if (track.gmProgram === 117) {
    return false;
  }
  const instrumentId = track.instrumentId;
  if (typeof instrumentId === 'string' && instrumentId.length > 0) {
    return /bass/i.test(instrumentId);
  }
  return true;
}

function verifyBassMutation(
  before: MusicProject,
  after: MusicProject,
  mutation: Extract<MusicalMutation, { type: 'generatePattern' }>
): ConstraintReport[] {
  const reports: ConstraintReport[] = [];
  const track = after.tracks.find((entry) => entry.id === mutation.trackId);
  const constraint = { type: 'ONLY_CHANGE_TRACK' as const, trackId: mutation.trackId };

  if (!track || !isBassTrackType(track.type)) {
    reports.push({
      constraint,
      status: 'FAILED',
      summary: 'Bass generatePattern must land on a bass track'
    });
    return reports;
  }
  if (!bassInstrumentOk(track)) {
    reports.push({
      constraint,
      status: 'FAILED',
      summary: 'Bass generatePattern used a non-bass instrument'
    });
    return reports;
  }

  const otherTracksOk = before.tracks.every((existing) => {
    if (existing.id === mutation.trackId) {
      return true;
    }
    const next = after.tracks.find((candidate) => candidate.id === existing.id);
    return Boolean(next) && trackNoteSignature(existing) === trackNoteSignature(next!);
  });
  reports.push({
    constraint: { type: 'KEEP_TRACK' },
    status: otherTracksOk ? 'PASSED' : 'FAILED',
    summary: otherTracksOk ? 'Unrelated tracks unchanged' : 'An unrelated track changed'
  });

  const beforeTrack = before.tracks.find((entry) => entry.id === mutation.trackId);
  if (beforeTrack) {
    const outsideBefore = trackNoteSignature(beforeTrack, {
      startBar: Number.NEGATIVE_INFINITY,
      endBar: mutation.barRange.startBar
    }) + '|' + trackNoteSignature(beforeTrack, {
      startBar: mutation.barRange.endBar,
      endBar: Number.POSITIVE_INFINITY
    });
    const outsideAfter = trackNoteSignature(track, {
      startBar: Number.NEGATIVE_INFINITY,
      endBar: mutation.barRange.startBar
    }) + '|' + trackNoteSignature(track, {
      startBar: mutation.barRange.endBar,
      endBar: Number.POSITIVE_INFINITY
    });
    const scopeOk = outsideBefore === outsideAfter;
    reports.push({
      constraint: { type: 'ONLY_CHANGE_BARS', barRange: mutation.barRange },
      status: scopeOk ? 'PASSED' : 'FAILED',
      summary: scopeOk
        ? `Bass notes limited to bars ${mutation.barRange.startBar}–${mutation.barRange.endBar - 1}`
        : 'Bass notes changed outside the requested section'
    });
  } else {
    const extras = notesInRange(track, mutation.barRange);
    const allNotes = getTrackClips(track).flatMap((clip) => clip.notes);
    const scopeOk = extras.length === allNotes.length;
    reports.push({
      constraint: { type: 'ONLY_CHANGE_BARS', barRange: mutation.barRange },
      status: scopeOk ? 'PASSED' : 'FAILED',
      summary: scopeOk
        ? `New bass limited to bars ${mutation.barRange.startBar}–${mutation.barRange.endBar - 1}`
        : 'New bass notes landed outside the requested section'
    });
  }

  const beats = beatsPerBar(before.timeSignature ?? '4/4');
  const ticksPerBar = barsToTicks(1);
  const ticksPerBeat = Math.max(1, Math.round(ticksPerBar / beats));
  const host = hostClipStart(track, mutation.barRange);
  const genRange = {
    startBar: Math.max(mutation.barRange.startBar, host.startBar),
    endBar: Math.min(mutation.barRange.endBar, host.endBar)
  };
  const harmonicPlan = sectionHarmonyPlanForRange(before, genRange);
  const expected = phraseNotesToClipEvents(
    generateBassLine(
      Math.max(0, genRange.endBar - genRange.startBar),
      bassEnergyForMutation(mutation),
      harmonicPlan,
      { genre: bassGenreFromProject(before) },
      bassPatternSeed(before.id, mutation.trackId, genRange)
    ),
    host.startBar,
    genRange.startBar,
    beats,
    ticksPerBeat
  );
  const actual = notesInRange(track, mutation.barRange);
  const expectedKeys = expected.map(noteKey).sort().join('|');
  const actualKeys = actual.map(noteKey).sort().join('|');
  const anchored = expected.length > 0 && expectedKeys === actualKeys;
  reports.push({
    constraint: { type: 'KEEP_HARMONY' },
    status: anchored ? 'PASSED' : 'FAILED',
    summary: anchored
      ? 'Bassline matches BassLine over existing section harmony'
      : 'Bassline does not match BassLine output for the existing section harmony'
  });

  return reports;
}

/**
 * Post-apply checks for bass generatePattern. Harmony is validated by re-running BassLine
 * (passing/approach/neighbor notes included) rather than a second chord-tone allowlist.
 */
export function validatePatternApply(
  before: MusicProject,
  after: MusicProject,
  mutations: MusicalMutation[]
): ConstraintReport[] {
  return mutations.flatMap((mutation) => {
    if (mutation.type !== 'generatePattern') {
      return [];
    }
    const hostType = mutation.createTrack?.trackType
      ?? after.tracks.find((track) => track.id === mutation.trackId)?.type
      ?? before.tracks.find((track) => track.id === mutation.trackId)?.type;
    if (!isBassTrackType(hostType)) {
      return [];
    }
    return verifyBassMutation(before, after, mutation);
  });
}
