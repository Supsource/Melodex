import { applyTrackInstrumentSelection, isAudioInstrumentId } from '../common/audio';
import { getClipLength, getClipStartBar } from '../common/project';
import { getTrackClips, setTrackClips } from '../common/tracks';
import { resolveClipNotes } from '../common/patterns';
import type { ArrangementSection, Clip, MidiNoteEvent, MusicProject, Track } from '../common/types';
import { barsToTicks, syncClipFields } from '../common/clips';
import { cloneProject, isCounterMelodyTrack, noteAbsStartBar, noteInBarRange, resolvedTrackRole } from './notes';
import { generateDensityEchoes, generateScopedPattern } from './scopedGenerate';
import { stampSitarIdentity } from '../music/generators/sitar';
import { stampAcousticGuitarIdentity } from '../music/generators/acousticGuitar';
import type { BarRange, HarmonyIntent, MusicalMutation } from './types';

function clipWithInlineNotes(clip: Clip, notes: MidiNoteEvent[]): Clip {
  const { patternRef: _removed, ...rest } = clip;
  return { ...rest, notes, updatedAt: new Date().toISOString() };
}

function mapNotesInRange(
  project: MusicProject,
  trackId: string,
  range: BarRange | undefined,
  mapper: (note: MidiNoteEvent, clip: Clip) => MidiNoteEvent | MidiNoteEvent[] | null,
  clipIds?: string[]
): MusicProject {
  const track = project.tracks.find((entry) => entry.id === trackId);
  if (!track) {
    return project;
  }
  const allowed = clipIds && clipIds.length > 0 ? new Set(clipIds) : null;
  const clips = getTrackClips(track).map((clip) => {
    if (allowed && !allowed.has(clip.id)) {
      return clip;
    }
    const sourceNotes = resolveClipNotes(clip, project);
    const nextNotes: MidiNoteEvent[] = [];
    let mappedAny = false;
    for (const note of sourceNotes) {
      const inRange = !range || noteInBarRange(note.startTick, getClipStartBar(clip), range);
      if (!inRange) {
        nextNotes.push(note);
        continue;
      }
      mappedAny = true;
      const mapped = mapper(note, clip);
      if (mapped === null) {
        continue;
      }
      if (Array.isArray(mapped)) {
        nextNotes.push(...mapped);
      } else {
        nextNotes.push(mapped);
      }
    }
    if (!mappedAny) {
      return clip;
    }
    return clipWithInlineNotes(clip, nextNotes);
  });
  const nextTrack = setTrackClips(track, clips);
  return {
    ...project,
    tracks: project.tracks.map((entry) => (entry.id === trackId ? nextTrack : entry)),
    updatedAt: new Date().toISOString()
  };
}

function clampPitch(pitch: number): number {
  return Math.max(0, Math.min(127, pitch));
}

function darkenPitch(pitch: number): number {
  const pc = ((pitch % 12) + 12) % 12;
  if (pc === 4 || pc === 11) {
    return clampPitch(pitch - 1);
  }
  return pitch;
}

function brightenPitch(pitch: number): number {
  const pc = ((pitch % 12) + 12) % 12;
  if (pc === 3 || pc === 10) {
    return clampPitch(pitch + 1);
  }
  return pitch;
}

function applyHarmonyIntent(pitch: number, intent: HarmonyIntent): number {
  if (intent === 'darker' || intent === 'tenser') {
    return darkenPitch(pitch);
  }
  if (intent === 'brighter') {
    return brightenPitch(pitch);
  }
  if (intent === 'simpler') {
    const pc = ((pitch % 12) + 12) % 12;
    if (pc === 2 || pc === 6 || pc === 9 || pc === 11) {
      return clampPitch(pitch - (pc === 11 ? 1 : pc === 6 ? 1 : 0));
    }
  }
  return pitch;
}

function addCounterTrack(project: MusicProject, source: Track, barRange: BarRange): MusicProject {
  if (project.tracks.some((track) => isCounterMelodyTrack(track))) {
    return project;
  }
  const destId = `tr-counter-${Date.now().toString(36)}`;
  const dest: Track = {
    ...JSON.parse(JSON.stringify(source)) as Track,
    id: destId,
    name: 'Counter melody',
    role: 'lead',
    type: source.type === 'lead' ? 'synth_lead' : source.type,
    isSecondaryMelody: true,
    isPrimaryMelody: false,
    clips: [],
    midiData: { ...(source.midiData ?? {}), clips: [] }
  };
  const sourceClips = getTrackClips(source);
  const destClips = sourceClips.map((clip) => {
    const clipStart = getClipStartBar(clip);
    const notes: MidiNoteEvent[] = [];
    for (const note of clip.notes) {
      if (!noteInBarRange(note.startTick, clipStart, barRange)) {
        continue;
      }
      const abs = noteAbsStartBar(note.startTick, clipStart);
      notes.push({
        ...note,
        id: `${note.id}-c`,
        startTick: Math.max(0, barsToTicks(abs - barRange.startBar)),
        pitch: clampPitch(note.pitch + 3),
        velocity: Math.max(1, Math.min(127, Math.round(note.velocity * 0.85)))
      });
    }
    return {
      ...clip,
      id: `${clip.id}-c`,
      trackId: destId,
      startBar: barRange.startBar,
      barStart: barRange.startBar,
      lengthBars: Math.max(1, barRange.endBar - barRange.startBar),
      length: Math.max(1, barRange.endBar - barRange.startBar),
      section: clip.section,
      notes,
      updatedAt: new Date().toISOString()
    };
  }).filter((clip) => clip.notes.length > 0);

  const withClips = setTrackClips(dest, destClips);
  return {
    ...project,
    tracks: [...project.tracks, withClips],
    updatedAt: new Date().toISOString()
  };
}

export function applyMutations(project: MusicProject, mutations: MusicalMutation[]): MusicProject {
  let next = cloneProject(project);
  for (const mutation of mutations) {
    next = applyOne(next, mutation);
  }
  return next;
}

function mutationClipIds(mutation: { clipId?: string }): string[] | undefined {
  return mutation.clipId ? [mutation.clipId] : undefined;
}

function applyOne(project: MusicProject, mutation: MusicalMutation): MusicProject {
  switch (mutation.type) {
    case 'transpose':
      return mapNotesInRange(project, mutation.trackId, mutation.barRange, (note) => ({
        ...note,
        pitch: clampPitch(note.pitch + mutation.semitones)
      }), mutationClipIds(mutation));
    case 'changeVelocity':
      return mapNotesInRange(project, mutation.trackId, mutation.barRange, (note) => ({
        ...note,
        velocity: Math.max(1, Math.min(127, note.velocity + mutation.delta))
      }), mutationClipIds(mutation));
    case 'changeDensity':
      if (mutation.mode === 'sparser') {
        let index = 0;
        return mapNotesInRange(project, mutation.trackId, mutation.barRange, (note) => {
          const keep = index % 2 === 0;
          index += 1;
          return keep ? note : null;
        }, mutationClipIds(mutation));
      }
      return mapNotesInRange(project, mutation.trackId, mutation.barRange, (note) => generateDensityEchoes([note]), mutationClipIds(mutation));
    case 'changeHarmony':
      return mapNotesInRange(project, mutation.trackId, mutation.barRange, (note) => ({
        ...note,
        pitch: applyHarmonyIntent(note.pitch, mutation.intent)
      }), mutationClipIds(mutation));
    case 'addCounterMelody': {
      const source = project.tracks.find((track) => track.id === mutation.sourceTrackId);
      if (!source) {
        return project;
      }
      if (mutation.destTrackId) {
        return mapNotesInRange(project, mutation.destTrackId, mutation.barRange, (note) => note);
      }
      return addCounterTrack(project, source, mutation.barRange);
    }
    case 'modifyNotes':
      return mapNotesInRange(project, mutation.trackId, mutation.barRange, (note) => {
        let pitch = note.pitch;
        if (typeof mutation.semitones === 'number') {
          pitch = clampPitch(note.pitch + mutation.semitones);
        }
        let velocity = note.velocity;
        if (typeof mutation.velocityDelta === 'number') {
          velocity = Math.max(1, Math.min(127, note.velocity + mutation.velocityDelta));
        }
        let durationTicks = note.durationTicks;
        if (typeof mutation.durationScale === 'number') {
          durationTicks = Math.max(1, Math.round(note.durationTicks * mutation.durationScale));
        }
        let startTick = note.startTick;
        if (typeof mutation.timingHumanizeTicks === 'number') {
          startTick = Math.max(0, note.startTick + hashTickOffset(note.id, mutation.timingHumanizeTicks));
        }
        return { ...note, pitch, velocity, durationTicks, startTick };
      }, mutationClipIds(mutation));
    case 'removeNotes':
      return mapNotesInRange(project, mutation.trackId, mutation.barRange, (note) => {
        if (mutation.noteIds && mutation.noteIds.length > 0) {
          return mutation.noteIds.includes(note.id) ? null : note;
        }
        return null;
      }, mutationClipIds(mutation));
    case 'addNotes':
      return applyInsertNotes(project, mutation.trackId, mutation.barRange, mutation.notes, mutation.clipId);
    case 'replaceNotes': {
      const cleared = mapNotesInRange(project, mutation.trackId, mutation.barRange, () => null, mutationClipIds(mutation));
      return applyInsertNotes(cleared, mutation.trackId, mutation.barRange, mutation.notes, mutation.clipId);
    }
    case 'addTrack':
      return applyAddTrack(project, mutation);
    case 'setInstrumentation':
      return {
        ...project,
        tracks: project.tracks.map((track) => {
          if (track.id !== mutation.trackId) {
            return track;
          }
          const instrumentId = mutation.instrumentId;
          if (typeof instrumentId === 'string' && isAudioInstrumentId(instrumentId)) {
            const selected = applyTrackInstrumentSelection(track, instrumentId);
            return typeof mutation.gmProgram === 'number'
              ? { ...selected, gmProgram: mutation.gmProgram }
              : selected;
          }
          const next: Track = { ...track };
          if (typeof instrumentId === 'string' && instrumentId.length > 0) {
            next.instrumentId = instrumentId as NonNullable<Track['instrumentId']>;
          }
          if (typeof mutation.gmProgram === 'number') {
            next.gmProgram = mutation.gmProgram;
          }
          return next;
        }),
        updatedAt: new Date().toISOString()
      };
    case 'removeTrack':
      return {
        ...project,
        tracks: project.tracks.filter((track) => track.id !== mutation.trackId),
        updatedAt: new Date().toISOString()
      };
    case 'setTempo':
      return { ...project, bpm: mutation.bpm, updatedAt: new Date().toISOString() };
    case 'setKey':
      return { ...project, key: mutation.key, updatedAt: new Date().toISOString() };
    case 'generatePattern':
      return applyGeneratePattern(project, mutation);
    case 'resizeClip':
      return applyResizeClip(project, mutation);
    default:
      return project;
  }
}

function tileNotesToLength(
  notes: MidiNoteEvent[],
  oldLengthBars: number,
  newLengthBars: number
): MidiNoteEvent[] {
  const periodTicks = Math.max(1, barsToTicks(Math.max(1 / 1920, oldLengthBars)));
  const newLengthTicks = barsToTicks(newLengthBars);
  if (newLengthBars <= oldLengthBars + 1e-6) {
    return notes.filter((note) => note.startTick < newLengthTicks);
  }
  const tiled: MidiNoteEvent[] = [];
  let copy = 0;
  while (copy * periodTicks < newLengthTicks) {
    for (const note of notes) {
      const startTick = note.startTick + copy * periodTicks;
      if (startTick >= newLengthTicks) {
        continue;
      }
      const durationTicks = Math.max(1, Math.min(note.durationTicks, newLengthTicks - startTick));
      tiled.push({
        ...note,
        id: copy === 0 ? note.id : `${note.id}-t${copy}`,
        startTick,
        durationTicks
      });
    }
    copy += 1;
  }
  return tiled;
}

function applyResizeClip(
  project: MusicProject,
  mutation: Extract<MusicalMutation, { type: 'resizeClip' }>
): MusicProject {
  const track = project.tracks.find((entry) => entry.id === mutation.trackId);
  if (!track) {
    return project;
  }
  const clips = [...getTrackClips(track)].sort((left, right) => getClipStartBar(left) - getClipStartBar(right));
  const idx = mutation.clipId
    ? clips.findIndex((clip) => clip.id === mutation.clipId)
    : clips.findIndex((clip) => {
      const start = getClipStartBar(clip);
      const end = start + getClipLength(clip);
      return start < mutation.barRange.endBar && end > mutation.barRange.startBar;
    });
  if (mutation.clipId && idx < 0) {
    return project;
  }
  const hostIndex = idx >= 0 ? idx : 0;
  const host = clips[hostIndex];
  if (!host) {
    return project;
  }
  const prev = clips[hostIndex - 1];
  const next = clips[hostIndex + 1];
  const minStart = prev ? getClipStartBar(prev) + getClipLength(prev) : 1;
  const maxEnd = next ? getClipStartBar(next) : mutation.barRange.endBar;
  const startBar = Math.max(minStart, Math.min(mutation.barRange.startBar, maxEnd - 1 / 1920));
  const endBar = Math.max(startBar + 1 / 1920, Math.min(mutation.barRange.endBar, maxEnd));
  const nextLength = endBar - startBar;
  const oldLength = Math.max(1 / 1920, getClipLength(host));
  const sourceNotes = resolveClipNotes(host, project);
  const notes = tileNotesToLength(sourceNotes, oldLength, nextLength);
  const resized = syncClipFields({
    ...clipWithInlineNotes(host, notes),
    startBar,
    length: nextLength,
    section: sectionAtBar(project, startBar).type,
    ...(sectionAtBar(project, startBar).id ? { sectionId: sectionAtBar(project, startBar).id } : {})
  });
  const nextTrack = setTrackClips(
    track,
    clips.map((clip, index) => (index === hostIndex ? resized : clip))
  );
  return {
    ...project,
    tracks: project.tracks.map((entry) => (entry.id === mutation.trackId ? nextTrack : entry)),
    updatedAt: new Date().toISOString()
  };
}

function hashTickOffset(id: string, maxTicks: number): number {
  if (maxTicks <= 0) {
    return 0;
  }
  let hash = 2166136261;
  for (let index = 0; index < id.length; index += 1) {
    hash ^= id.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  const span = maxTicks * 2 + 1;
  return (Math.abs(hash) % span) - maxTicks;
}

function applyInsertNotes(
  project: MusicProject,
  trackId: string,
  range: BarRange | undefined,
  notes: MidiNoteEvent[],
  clipId?: string
): MusicProject {
  const track = project.tracks.find((entry) => entry.id === trackId);
  if (!track) {
    return project;
  }
  const stripped = getTrackClips(track);
  const hostRange = range ?? {
    startBar: stripped[0] ? getClipStartBar(stripped[0]) : 1,
    endBar: (stripped[0] ? getClipStartBar(stripped[0]) : 1) + Math.max(1, stripped[0] ? getClipLength(stripped[0]) : 1)
  };
  const { clips, host } = resolvePatternHostClip(
    stripped,
    hostRange,
    track.id,
    sectionAtBar(project, hostRange.startBar),
    !clipId,
    clipId
  );
  if (!host) {
    return project;
  }
  const filled = clips.map((clip) => (
    clip.id === host.id
      ? clipWithInlineNotes(clip, [...resolveClipNotes(clip, project), ...notes])
      : clip
  ));
  const nextTrack = setTrackClips(track, filled);
  return {
    ...project,
    tracks: project.tracks.map((entry) => (entry.id === trackId ? nextTrack : entry)),
    updatedAt: new Date().toISOString()
  };
}

function applyAddTrack(
  project: MusicProject,
  mutation: Extract<MusicalMutation, { type: 'addTrack' }>
): MusicProject {
  if (project.tracks.some((track) => track.id === mutation.trackId)) {
    return project;
  }
  const template = project.tracks.find((track) => !isCounterMelodyTrack(track));
  const track: Track = {
    id: mutation.trackId,
    name: mutation.name,
    type: mutation.trackType,
    color: template?.color ?? '#888888',
    volume: template?.volume ?? -6,
    pan: template?.pan ?? 0,
    muted: false,
    solo: false,
    clips: [],
    midiData: { clips: [] },
    ...(mutation.role ? { role: mutation.role } : {}),
    ...(mutation.instrumentId ? { instrumentId: mutation.instrumentId as NonNullable<Track['instrumentId']> } : {})
  };
  if (mutation.trackType === 'sitar' || mutation.instrumentId === 'sitar' || /\bsitar\b/i.test(mutation.name)) {
    return {
      ...project,
      tracks: [...project.tracks, stampSitarIdentity(track, mutation.name.trim() || 'Sitar')],
      updatedAt: new Date().toISOString()
    };
  }
  if (
    mutation.trackType === 'acoustic_guitar'
    || mutation.instrumentId === 'guitar_acoustic'
    || /\bacoustic guitar\b/i.test(mutation.name)
  ) {
    return {
      ...project,
      tracks: [...project.tracks, stampAcousticGuitarIdentity(track, mutation.name.trim() || 'Acoustic Guitar')],
      updatedAt: new Date().toISOString()
    };
  }
  return {
    ...project,
    tracks: [...project.tracks, track],
    updatedAt: new Date().toISOString()
  };
}

function applyGeneratePattern(
  project: MusicProject,
  mutation: Extract<MusicalMutation, { type: 'generatePattern' }>
): MusicProject {
  let next = project;
  if (mutation.createTrack && !next.tracks.some((track) => track.id === mutation.trackId)) {
    const template = next.tracks.find((track) => !isCounterMelodyTrack(track) && resolvedTrackRole(track) !== 'melody');
    next = {
      ...next,
      tracks: [...next.tracks, emptyPatternTrack(mutation, template)],
      updatedAt: new Date().toISOString()
    };
  }
  const track = next.tracks.find((entry) => entry.id === mutation.trackId);
  if (!track) {
    return next;
  }
  const stripped = getTrackClips(track).map((clip) => {
    if (mutation.clipId && clip.id !== mutation.clipId) {
      return clip;
    }
    const clipStart = getClipStartBar(clip);
    const sourceNotes = resolveClipNotes(clip, next);
    const kept = sourceNotes.filter((note) => !noteInBarRange(note.startTick, clipStart, mutation.barRange));
    if (kept.length === sourceNotes.length && !clip.patternRef) {
      return clip;
    }
    return clipWithInlineNotes(clip, kept);
  });
  const { clips, host } = resolvePatternHostClip(
    stripped,
    mutation.barRange,
    track.id,
    sectionAtBar(next, mutation.barRange.startBar),
    Boolean(mutation.createTrack) && !mutation.clipId,
    mutation.clipId
  );
  if (!host) {
    return next;
  }
  const hostStart = getClipStartBar(host);
  const hostEnd = hostStart + getClipLength(host);
  const genRange = {
    startBar: Math.max(mutation.barRange.startBar, hostStart),
    endBar: Math.min(mutation.barRange.endBar, hostEnd)
  };
  if (genRange.endBar <= genRange.startBar) {
    const nextTrack = setTrackClips(track, clips);
    return {
      ...next,
      tracks: next.tracks.map((entry) => (entry.id === mutation.trackId ? nextTrack : entry)),
      updatedAt: new Date().toISOString()
    };
  }
  const generated = generateScopedPattern(next, { ...mutation, barRange: genRange }, hostStart, track);
  const filled = clips.map((clip) => (
    clip.id === host.id
      ? clipWithInlineNotes(clip, [...clip.notes, ...generated])
      : clip
  ));
  const nextTrack = setTrackClips(track, filled);
  return {
    ...next,
    tracks: next.tracks.map((entry) => (entry.id === mutation.trackId ? nextTrack : entry)),
    updatedAt: new Date().toISOString()
  };
}

function clipFullyCoversRange(clip: Clip, range: BarRange): boolean {
  const start = getClipStartBar(clip);
  const end = start + getClipLength(clip);
  return start <= range.startBar && end >= range.endBar;
}

function resizeClipToCoverRange(clip: Clip, range: BarRange): Clip {
  const start = getClipStartBar(clip);
  const length = Math.max(getClipLength(clip), range.endBar - start);
  return {
    ...clip,
    startBar: start,
    barStart: start,
    lengthBars: length,
    length,
    barLength: length
  };
}

function clipOverlapsRange(clip: Clip, range: BarRange): boolean {
  const start = getClipStartBar(clip);
  const end = start + getClipLength(clip);
  return start < range.endBar && end > range.startBar;
}

function resolvePatternHostClip(
  clips: Clip[],
  range: BarRange,
  trackId: string,
  section: { id?: string; type: ArrangementSection },
  allowResize: boolean,
  clipId?: string
): { clips: Clip[]; host: Clip | undefined } {
  if (clipId) {
    const host = clips.find((clip) => clip.id === clipId);
    return { clips, host };
  }
  const covering = clips.find((clip) => clipFullyCoversRange(clip, range));
  if (covering) {
    return { clips, host: covering };
  }
  const overlapping = clips
    .filter((clip) => clipOverlapsRange(clip, range))
    .sort((left, right) => getClipStartBar(left) - getClipStartBar(right));
  if (overlapping[0] && !allowResize) {
    return { clips, host: overlapping[0] };
  }
  const sameStart = clips.find((clip) => getClipStartBar(clip) === range.startBar);
  if (sameStart && allowResize) {
    const host = resizeClipToCoverRange(sameStart, range);
    return {
      clips: clips.map((clip) => (clip.id === host.id ? host : clip)),
      host
    };
  }
  if (overlapping[0] && allowResize) {
    const host = resizeClipToCoverRange(overlapping[0], range);
    return {
      clips: clips.map((clip) => (clip.id === host.id ? host : clip)),
      host
    };
  }
  const host = createPatternClip(trackId, range, section);
  return { clips: [...clips, host], host };
}

function sectionAtBar(project: MusicProject, bar: number): { id?: string; type: ArrangementSection } {
  const section = project.arrangement.find((entry) => bar >= entry.startBar && bar < entry.startBar + entry.length);
  return section ? { id: section.id, type: section.type } : { type: 'verse' };
}

function createPatternClip(
  trackId: string,
  range: BarRange,
  section: { id?: string; type: ArrangementSection }
): Clip {
  const length = Math.max(1, range.endBar - range.startBar);
  return {
    id: `clip-${trackId}-${range.startBar}`,
    trackId,
    ...(section.id ? { sectionId: section.id } : {}),
    section: section.type,
    startBar: range.startBar,
    lengthBars: length,
    length,
    pattern: `${trackId}-pattern`,
    notes: [],
    updatedAt: '2020-01-01T00:00:00.000Z'
  };
}

function emptyPatternTrack(
  mutation: Extract<MusicalMutation, { type: 'generatePattern' }>,
  template: Track | undefined
): Track {
  const create = mutation.createTrack!;
  const track: Track = {
    id: mutation.trackId,
    name: create.name,
    type: create.trackType,
    role: create.role,
    color: template?.color ?? '#888888',
    volume: template?.volume ?? -6,
    pan: template?.pan ?? 0,
    muted: false,
    solo: false,
    clips: [],
    midiData: { clips: [] },
    ...(create.instrumentId ? { instrumentId: create.instrumentId as NonNullable<Track['instrumentId']> } : {})
  };
  if (create.trackType === 'sitar' || create.instrumentId === 'sitar' || /\bsitar\b/i.test(create.name)) {
    return stampSitarIdentity(track, create.name.trim() || 'Sitar');
  }
  if (
    create.trackType === 'acoustic_guitar'
    || create.instrumentId === 'guitar_acoustic'
    || /\bacoustic guitar\b/i.test(create.name)
  ) {
    return stampAcousticGuitarIdentity(track, create.name.trim() || 'Acoustic Guitar');
  }
  return track;
}
