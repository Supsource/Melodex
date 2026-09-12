import { applyTrackInstrumentSelection, isAudioInstrumentId } from '../common/audio';
import {
  isDrumLibraryCategory,
  tileLibraryNotes,
  transposeNotesForProject
} from '../common/libraryMidiInsert';
import type { MidiContentClipMeta } from '../common/midiContentPack';
import { getTrackClips, setTrackClips } from '../common/tracks';
import type { JsonValue, MidiNoteEvent, MusicProject, Track } from '../common/types';
import {
  libraryRoleForTrackType,
  pickLibraryBundle,
  queryFromProject,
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

function notesForClip(
  source: StudioLibraryClipSource,
  projectKey: string,
  isDrums: boolean,
  lengthBars: number
): MidiNoteEvent[] {
  const transposed = transposeNotesForProject(
    source.notes,
    source.clip.key,
    projectKey,
    isDrums || isDrumLibraryCategory(source.clip.category)
  );
  return tileLibraryNotes(transposed, Math.max(1, source.clip.bars), Math.max(1, lengthBars));
}

function sourceForRole(
  bundle: ReturnType<typeof pickLibraryBundle>,
  sources: readonly StudioLibraryClipSource[],
  role: StudioLibraryRole
): StudioLibraryClipSource | undefined {
  const meta = bundle.clips[role];
  if (!meta) return undefined;
  return sources.find((entry) => entry.clip.id === meta.id);
}

function replaceTrackClipsFromLibrary(
  track: Track,
  source: StudioLibraryClipSource,
  projectKey: string
): Track {
  const isDrums =
    isDrumLibraryCategory(source.clip.category) ||
    track.type === 'drums' ||
    track.type === 'percussion';
  const clips = getTrackClips(track);
  if (clips.length === 0) return track;

    const nextClips = clips.map((clip) => {
    if (clip.kind === 'audio') return clip;
    const lengthBars = Math.max(1, clip.lengthBars ?? clip.barLength ?? clip.length ?? source.clip.bars);
    const { patternRef: _patternRef, ...rest } = clip;
    return {
      ...rest,
      pattern: source.clip.id,
      name: source.clip.name,
      notes: notesForClip(source, projectKey, isDrums, lengthBars),
      updatedAt: new Date().toISOString()
    };
  });

  let next = setTrackClips(track, nextClips);
  if (source.clip.instrumentId && isAudioInstrumentId(source.clip.instrumentId)) {
    next = applyTrackInstrumentSelection(next, source.clip.instrumentId);
  }
  return next;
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
  const bundle = pickLibraryBundle(
    sources.map((entry) => entry.clip),
    query
  );

  const allowed = options.trackIds ? new Set(options.trackIds) : null;
  const used: Array<{ trackId: string; clipId: string; clipName: string; role: string }> = [];

  const tracks = project.tracks.map((track) => {
    if (allowed && !allowed.has(track.id)) return track;
    const role = libraryRoleForTrackType(track.type);
    if (!role) return track;
    const source = sourceForRole(bundle, sources, role);
    if (!source) return track;
    const next = replaceTrackClipsFromLibrary(track, source, project.key);
    if (next !== track) {
      used.push({
        trackId: track.id,
        clipId: source.clip.id,
        clipName: source.clip.name,
        role
      });
    }
    return next;
  });

  if (used.length === 0) return project;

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
