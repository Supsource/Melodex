import { NOTE_TO_SEMITONE, fitPitchToScale, parseProjectKey } from '../music/harmonicContext';
import { barsToTicks } from './clips';
import type { MidiContentClipMeta } from './midiContentPack';
import { getProjectLength } from './project';
import type { ArrangementSection, MidiClip, MidiNoteEvent, MusicProject, TrackType } from './types';

export function copyLibraryNotes(notes: MidiNoteEvent[]): MidiNoteEvent[] {
  return notes.map((note, index) => ({
    ...note,
    id: `lib${index.toString(36)}${Math.abs((note.startTick + 1) * (note.pitch + 3)).toString(36)}`.slice(0, 12),
    pitch: note.pitch,
    startTick: note.startTick,
    durationTicks: note.durationTicks,
    velocity: note.velocity,
    channel: note.channel
  }));
}

export function keyTonicSemitone(key: string): number {
  const parsed = parseProjectKey(key);
  return NOTE_TO_SEMITONE[parsed.tonic] ?? 9;
}

export function transposeNotesForProject(
  notes: MidiNoteEvent[],
  clipKey: string | undefined,
  projectKey: string,
  isDrums: boolean
): MidiNoteEvent[] {
  if (isDrums || !clipKey) {
    return copyLibraryNotes(notes);
  }
  const dest = keyTonicSemitone(projectKey);
  const src = keyTonicSemitone(clipKey);
  let delta = ((dest - src) % 12 + 12) % 12;
  if (delta > 6) {
    delta -= 12;
  }
  if (delta === 0) {
    return copyLibraryNotes(notes);
  }
  return copyLibraryNotes(notes).map((note) => {
    if (note.channel === 9) {
      return note;
    }
    return {
      ...note,
      pitch: Math.max(0, Math.min(127, note.pitch + delta))
    };
  });
}

export function snapNotesToProjectScale(
  notes: MidiNoteEvent[],
  projectKey: string
): MidiNoteEvent[] {
  const parsed = parseProjectKey(projectKey);
  const scaleType = parsed.isMinor ? 'minor' : 'major';
  return notes.map((note) => {
    if (note.channel === 9) return note;
    const pitch = fitPitchToScale(note.pitch, parsed.tonic, scaleType);
    return pitch === note.pitch ? note : { ...note, pitch };
  });
}

export function lockNotesToHarmony(
  notes: MidiNoteEvent[],
  harmony: MidiNoteEvent[],
  ticksPerBar = barsToTicks(1)
): MidiNoteEvent[] {
  if (harmony.length === 0 || notes.length === 0) return notes;
  const pcsByBar = new Map<number, number[]>();
  const allPcs: number[] = [];
  for (const note of harmony) {
    if (note.channel === 9) continue;
    const bar = Math.floor(Math.max(0, note.startTick) / Math.max(1, ticksPerBar));
    const pc = ((note.pitch % 12) + 12) % 12;
    const list = pcsByBar.get(bar) ?? [];
    if (!list.includes(pc)) list.push(pc);
    pcsByBar.set(bar, list);
    if (!allPcs.includes(pc)) allPcs.push(pc);
  }
  if (allPcs.length === 0) return notes;

  return notes.map((note) => {
    if (note.channel === 9) return note;
    const bar = Math.floor(Math.max(0, note.startTick) / Math.max(1, ticksPerBar));
    const allowed = pcsByBar.get(bar) ?? pcsByBar.get(bar - 1) ?? allPcs;
    const currentPc = ((note.pitch % 12) + 12) % 12;
    if (allowed.includes(currentPc)) return note;
    let best = note.pitch;
    let bestDist = Number.POSITIVE_INFINITY;
    const octave = Math.floor(note.pitch / 12);
    for (const pc of allowed) {
      for (const candOctave of [octave, octave - 1, octave + 1]) {
        const candidate = candOctave * 12 + pc;
        if (candidate < 0 || candidate > 127) continue;
        const dist = Math.abs(candidate - note.pitch);
        if (dist < bestDist) {
          bestDist = dist;
          best = candidate;
        }
      }
    }
    return best === note.pitch ? note : { ...note, pitch: best };
  });
}

export function shapeLibraryNotesForSection(
  notes: MidiNoteEvent[],
  section: ArrangementSection
): MidiNoteEvent[] {
  const velocityScale =
    section === 'chorus' ? 1 : section === 'verse' || section === 'bridge' || section === 'build' ? 0.9 : 0.74;
  if (velocityScale === 1) return notes;
  return notes.map((note) => {
    const velocity = Math.max(1, Math.min(127, Math.round(note.velocity * velocityScale)));
    return velocity === note.velocity ? note : { ...note, velocity };
  });
}

export function tileLibraryNotes(
  notes: MidiNoteEvent[],
  sourceBars: number,
  targetBars: number
): MidiNoteEvent[] {
  const loopTicks = Math.max(1, barsToTicks(Math.max(1, sourceBars)));
  const targetTicks = Math.max(1, barsToTicks(Math.max(1, targetBars)));
  const loopNotes = notes.filter((note) => note.startTick < loopTicks);
  if (loopNotes.length === 0) {
    return copyLibraryNotes(notes);
  }
  const out: MidiNoteEvent[] = [];
  for (let offset = 0; offset < targetTicks; offset += loopTicks) {
    for (const note of loopNotes) {
      const start = note.startTick + offset;
      if (start >= targetTicks) continue;
      const durationTicks = Math.max(1, Math.min(note.durationTicks, targetTicks - start));
      out.push({
        ...note,
        id: `lib${out.length.toString(36)}${Math.abs((start + 1) * (note.pitch + 7)).toString(36)}`.slice(0, 12),
        startTick: start,
        durationTicks
      });
    }
  }
  return out;
}

export function isDrumLibraryCategory(category: string): boolean {
  return category === 'Drums' || category === 'Percussion';
}

export function trackTypeForMidiLibraryCategory(category: string): TrackType {
  switch (category) {
    case 'Drums':
      return 'drums';
    case 'Bass':
      return 'bass';
    case 'Chords':
    case 'Piano':
      return 'piano';
    case 'Melodies':
    case 'Arpeggios':
    case 'Brass':
    case 'Woodwinds':
      return 'lead';
    case 'Guitar':
      return 'guitar';
    case 'Synth':
      return 'synth';
    case 'Strings':
      return 'strings';
    case 'World':
      return 'other';
    default:
      return 'other';
  }
}

export interface InsertLibraryMidiClipInput {
  clip: Pick<MidiContentClipMeta, 'id' | 'name' | 'bars' | 'category' | 'key'>;
  notes: MidiNoteEvent[];
  trackId: string;
  barStart: number;
}

export function libraryClipLengthAtBar(
  project: MusicProject,
  trackId: string,
  barStart: number,
  requestedBars: number
): number {
  const targetTrack = project.tracks.find((track) => track.id === trackId);
  if (!targetTrack) {
    return Math.max(1, requestedBars);
  }
  const clips = [...(targetTrack.midiData?.clips ?? [])].sort((left, right) => left.startBar - right.startBar);
  const nextClip = clips.find((clip) => clip.startBar > barStart);
  const maxBarLength = nextClip
    ? Math.max(1, nextClip.startBar - barStart)
    : Math.max(1, getProjectLength(project) - barStart + 1);
  return Math.min(Math.max(1, requestedBars), maxBarLength);
}

export function insertLibraryMidiClip(project: MusicProject, input: InsertLibraryMidiClipInput): MusicProject {
  const targetTrack = project.tracks.find((track) => track.id === input.trackId);
  if (!targetTrack) {
    return project;
  }

  const clips = [...(targetTrack.midiData?.clips ?? [])].sort((left, right) => left.startBar - right.startBar);
  const isDrums =
    isDrumLibraryCategory(input.clip.category) ||
    targetTrack.type === 'drums' ||
    targetTrack.type === 'percussion';

  const overlapping = clips.filter(
    (clip) => input.barStart >= clip.startBar && input.barStart < clip.startBar + clip.lengthBars
  );
  if (overlapping.length > 0) {
    const nextClips = clips.map((clip) => {
      if (!overlapping.some((row) => row.id === clip.id)) {
        return clip;
      }
      return {
        ...clip,
        pattern: input.clip.id,
        name: input.clip.name,
        notes: tileLibraryNotes(
          transposeNotesForProject(input.notes, input.clip.key, project.key, isDrums),
          Math.max(1, input.clip.bars),
          Math.max(1, clip.lengthBars)
        ),
        updatedAt: new Date().toISOString()
      };
    });
    return {
      ...project,
      tracks: project.tracks.map((track) =>
        track.id !== input.trackId
          ? track
          : {
              ...track,
              midiData: {
                ...(track.midiData ?? { clips: [], template: 'lofi' }),
                clips: nextClips
              }
            }
      )
    };
  }

  const clipLength = libraryClipLengthAtBar(project, input.trackId, input.barStart, input.clip.bars);

  const newClip: MidiClip = {
    id: crypto.randomUUID(),
    trackId: input.trackId,
    startBar: input.barStart,
    section: 'verse' as ArrangementSection,
    lengthBars: clipLength,
    barStart: input.barStart,
    barLength: clipLength,
    pattern: input.clip.id,
    name: input.clip.name,
    notes: transposeNotesForProject(input.notes, input.clip.key, project.key, isDrums),
    updatedAt: new Date().toISOString()
  };

  return {
    ...project,
    tracks: project.tracks.map((track) =>
      track.id !== input.trackId
        ? track
        : {
            ...track,
            midiData: {
              ...(track.midiData ?? { clips: [], template: 'lofi' }),
              clips: [...clips, newClip].sort((left, right) => left.startBar - right.startBar)
            }
          }
    )
  };
}
