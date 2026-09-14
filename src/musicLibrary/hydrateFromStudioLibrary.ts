import {
  isDrumLibraryCategory,
  lockNotesToHarmony,
  shapeLibraryNotesForSection,
  snapNotesToProjectScale,
  tileLibraryNotes,
  transposeNotesForProject
} from '../common/libraryMidiInsert';
import { barsToTicks } from '../common/clips';
import type { MidiContentClipMeta } from '../common/midiContentPack';
import { getClipLength, getClipStartBar } from '../common/project';
import { getTrackClips, setTrackClips } from '../common/tracks';
import type {
  ArrangementSection,
  Clip,
  JsonValue,
  MidiNoteEvent,
  MusicProject,
  Section,
  Track
} from '../common/types';
import {
  libraryRoleForTrackType,
  preferredMidiCategoryForTrack,
  queryFromProject,
  scoreMidiClipForRole,
  supportLayerKey,
  type StudioLibraryQuery,
  type StudioLibraryRole
} from './retrieveStudioLibrary';

export interface StudioLibraryClipSource {
  clip: MidiContentClipMeta;
  notes: MidiNoteEvent[];
}

export interface StudioLibraryHydrationInput {
  clips: StudioLibraryClipSource[];
}

export interface HydrateStudioLibraryOptions {
  prompt?: string;
  seed?: string;
  trackIds?: readonly string[];
}

export interface StudioLibraryAssignment {
  trackId: string;
  clipId?: string;
  clipName?: string;
  role: string;
  muted?: boolean;
}

const CORE_FILL_ROLES = new Set<StudioLibraryRole>(['drums', 'bass', 'chords', 'pads']);
const SUPPORT_FILL_SECTIONS = new Set<ArrangementSection>(['verse', 'chorus', 'bridge', 'build']);

function notesForClip(
  source: StudioLibraryClipSource,
  projectKey: string,
  isDrums: boolean,
  lengthBars: number,
  section: ArrangementSection,
  snapScale: boolean
): MidiNoteEvent[] {
  const transposed = transposeNotesForProject(
    source.notes,
    source.clip.key,
    projectKey,
    isDrums || isDrumLibraryCategory(source.clip.category)
  );
  const tiled = tileLibraryNotes(transposed, Math.max(1, source.clip.bars), Math.max(1, lengthBars));
  const shaped = shapeLibraryNotesForSection(tiled, section);
  if (!snapScale || isDrums || isDrumLibraryCategory(source.clip.category)) return shaped;
  return snapNotesToProjectScale(shaped, projectKey);
}

function pickSourceForTrack(
  track: Track,
  role: StudioLibraryRole,
  sources: readonly StudioLibraryClipSource[],
  query: StudioLibraryQuery,
  usedClipIds: Set<string>,
  seedClip?: MidiContentClipMeta
): StudioLibraryClipSource | undefined {
  const preferred = preferredMidiCategoryForTrack(track.type);
  const ranked = sources
    .map((entry) => {
      let score = scoreMidiClipForRole(entry.clip, role, query, seedClip);
      if (preferred && entry.clip.category === preferred) score += 8;
      if (preferred === 'Guitar' && entry.clip.category === 'Strings') score = -1;
      if (preferred === 'Strings' && entry.clip.category === 'Guitar') score = -1;
      return { entry, score };
    })
    .filter((item) => item.score >= 8 && !usedClipIds.has(item.entry.clip.id))
    .sort((left, right) => right.score - left.score || left.entry.clip.id.localeCompare(right.entry.clip.id));
  return ranked[0]?.entry;
}

function shouldFillSection(role: StudioLibraryRole, section: ArrangementSection): boolean {
  if (CORE_FILL_ROLES.has(role)) return true;
  return SUPPORT_FILL_SECTIONS.has(section);
}

function clipsOverlapSection(clip: Clip, section: Section): boolean {
  const start = getClipStartBar(clip);
  const end = start + getClipLength(clip);
  const sectionEnd = section.startBar + Math.max(1, section.length);
  return start < sectionEnd && end > section.startBar;
}

function replaceTrackClipsFromLibrary(
  track: Track,
  source: StudioLibraryClipSource,
  project: MusicProject,
  role: StudioLibraryRole,
  snapScale: boolean
): Track {
  const isDrums =
    isDrumLibraryCategory(source.clip.category) ||
    track.type === 'drums' ||
    track.type === 'percussion';
  const existing = getTrackClips(track).filter((clip) => clip.kind !== 'audio');
  if (existing.length === 0) return track;

  const arrangement = project.arrangement ?? [];
  const nextClips: Clip[] = [];
  const covered = new Set<string>();

  const writeClip = (clip: Clip, section: ArrangementSection, lengthBars: number, startBar: number, id: string): Clip => {
    const { patternRef: _patternRef, ...rest } = clip;
    return {
      ...rest,
      id,
      startBar,
      lengthBars,
      barStart: startBar,
      barLength: lengthBars,
      section,
      pattern: source.clip.id,
      name: source.clip.name,
      notes: notesForClip(source, project.key, isDrums, lengthBars, section, snapScale),
      updatedAt: new Date().toISOString()
    };
  };

  if (arrangement.length === 0) {
    return setTrackClips(
      track,
      existing.map((clip) =>
        writeClip(
          clip,
          clip.section,
          Math.max(1, clip.lengthBars ?? clip.barLength ?? clip.length ?? source.clip.bars),
          getClipStartBar(clip),
          clip.id
        )
      )
    );
  }

  for (const section of arrangement) {
    const fill = shouldFillSection(role, section.type);
    const overlapping = existing.filter((clip) => clipsOverlapSection(clip, section));
    if (overlapping.length > 0) {
      for (const clip of overlapping) {
        if (covered.has(clip.id)) continue;
        covered.add(clip.id);
        nextClips.push(
          writeClip(
            clip,
            clip.section || section.type,
            Math.max(1, clip.lengthBars ?? clip.barLength ?? clip.length ?? section.length),
            getClipStartBar(clip),
            clip.id
          )
        );
      }
      continue;
    }
    if (!fill) continue;
    const template = existing[0]!;
    nextClips.push(
      writeClip(
        template,
        section.type,
        Math.max(1, section.length),
        section.startBar,
        `libfill-${track.id}-${section.id}`
      )
    );
  }

  if (nextClips.length === 0) {
    return setTrackClips(
      track,
      existing.map((clip) =>
        writeClip(
          clip,
          clip.section,
          Math.max(1, clip.lengthBars ?? clip.barLength ?? clip.length ?? source.clip.bars),
          getClipStartBar(clip),
          clip.id
        )
      )
    );
  }

  nextClips.sort((left, right) => getClipStartBar(left) - getClipStartBar(right));
  return setTrackClips(track, nextClips);
}

function flattenClipNotes(track: Track): MidiNoteEvent[] {
  const ticksPerBar = barsToTicks(1);
  const out: MidiNoteEvent[] = [];
  for (const clip of getTrackClips(track)) {
    if (clip.kind === 'audio') continue;
    const offset = barsToTicks(Math.max(0, getClipStartBar(clip) - 1));
    for (const note of clip.notes) {
      out.push({ ...note, startTick: note.startTick + offset });
    }
  }
  return out;
}

function relockBassToChords(tracks: Track[]): Track[] {
  const chordTrack = tracks.find(
    (track) => !track.muted && libraryRoleForTrackType(track.type) === 'chords'
  );
  if (!chordTrack) return tracks;
  const harmony = flattenClipNotes(chordTrack);
  if (harmony.length === 0) return tracks;

  return tracks.map((track) => {
    if (track.muted || libraryRoleForTrackType(track.type) !== 'bass') return track;
    const ticksPerBar = barsToTicks(1);
    const nextClips = getTrackClips(track).map((clip) => {
      if (clip.kind === 'audio') return clip;
      const offset = barsToTicks(Math.max(0, getClipStartBar(clip) - 1));
      const local = clip.notes;
      const shiftedHarmony = harmony.map((note) => ({
        ...note,
        startTick: note.startTick - offset
      }));
      return {
        ...clip,
        notes: lockNotesToHarmony(local, shiftedHarmony, ticksPerBar)
      };
    });
    return setTrackClips(track, nextClips);
  });
}

export function hydrateProjectFromStudioLibrary(
  project: MusicProject,
  hydration: StudioLibraryHydrationInput | undefined,
  options: HydrateStudioLibraryOptions = {}
): MusicProject {
  const sources = hydration?.clips.filter((entry) => entry.notes.length > 0) ?? [];
  if (sources.length === 0) return project;

  const query = queryFromProject(options.prompt ?? options.seed ?? project.name, project);
  if (options.seed) query.seed = options.seed;

  const allowed = options.trackIds ? new Set(options.trackIds) : null;
  const usedClipIds = new Set<string>();
  const layerCounts: Record<string, number> = {};
  const used: StudioLibraryAssignment[] = [];
  let seedClip: MidiContentClipMeta | undefined;

  const assigned = new Map<string, StudioLibraryClipSource>();

  for (const track of project.tracks) {
    if (allowed && !allowed.has(track.id)) continue;
    const role = libraryRoleForTrackType(track.type);
    if (!role) continue;
    const layerKey = role === 'support' ? supportLayerKey(track) : role;
    const source = pickSourceForTrack(track, role, sources, query, usedClipIds, seedClip);
    const layerTaken = (layerCounts[layerKey] ?? 0) >= 1;
    const supportFull =
      role === 'support' &&
      (layerCounts['support-guitar'] ?? 0) + (layerCounts['support-strings'] ?? 0) >=
        (query.genre === 'cinematic' || query.genre === 'rock' ? 2 : 1);
    if (source && !layerTaken && !supportFull) {
      usedClipIds.add(source.clip.id);
      layerCounts[layerKey] = (layerCounts[layerKey] ?? 0) + 1;
      assigned.set(track.id, source);
      if (!seedClip && (role === 'drums' || role === 'chords')) seedClip = source.clip;
      used.push({
        trackId: track.id,
        clipId: source.clip.id,
        clipName: source.clip.name,
        role
      });
      continue;
    }
    if (layerTaken || supportFull) {
      used.push({ trackId: track.id, role, muted: true });
    }
  }

  if (assigned.size === 0) return project;

  let tracks = project.tracks.map((track) => {
    const source = assigned.get(track.id);
    const role = libraryRoleForTrackType(track.type);
    if (source && role) {
      return replaceTrackClipsFromLibrary(
        track,
        source,
        project,
        role,
        role === 'support' || role === 'lead' || role === 'pads'
      );
    }
    const mute = used.find((entry) => entry.trackId === track.id && entry.muted);
    return mute ? { ...track, muted: true } : track;
  });

  tracks = relockBassToChords(tracks);

  return {
    ...project,
    tracks,
    metadata: {
      ...project.metadata,
      studioLibraryUsed: used as unknown as JsonValue
    },
    updatedAt: new Date().toISOString()
  };
}
