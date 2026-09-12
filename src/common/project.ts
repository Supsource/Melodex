import { barsToTicks, midiChannelForTrackType, ticksToBars, uniquifyNoteIds } from './clips';
import type {
  ArrangementSection,
  Clip,
  MidiNoteEvent,
  MusicProject,
  Section,
  Track,
  TrackMidiData,
  TrackType
} from './types';

/**
 * Legacy projects may have clips only on `track.clips`. Once `midiData.clips` exists
 * (including `[]` after a last-clip delete) it is canonical — do not fall back.
 */
export function getPrimaryClipsUnmerged(track: Pick<Track, 'clips' | 'midiData'>): Clip[] {
  const midiClips = track.midiData?.clips;
  if (Array.isArray(midiClips)) {
    return midiClips;
  }
  return track.clips ?? [];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function migrateRawNote(raw: unknown, clipStartBar: number, defaultChannel: number): MidiNoteEvent | null {
  if (!isRecord(raw)) {
    return null;
  }
  const idRaw = raw.id;
  const id =
    typeof idRaw === 'string' && idRaw.length > 0
      ? idRaw
      : `nte_${Math.random().toString(36).slice(2, 10)}`;
  const pitch =
    typeof raw.pitch === 'number' && Number.isFinite(raw.pitch)
      ? Math.round(raw.pitch)
      : typeof raw.midi === 'number' && Number.isFinite(raw.midi)
        ? Math.round(raw.midi)
        : null;
  if (pitch === null || pitch < 0 || pitch > 127) {
    return null;
  }

  const t0 = clipStartBar - 1;
  let startTick: number;
  let durationTicks: number;
  if (typeof raw.startTick === 'number' && typeof raw.durationTicks === 'number') {
    startTick = Math.round(raw.startTick);
    durationTicks = Math.max(1, Math.round(raw.durationTicks));
    if (typeof raw.time === 'number' && Number.isFinite(raw.time)) {
      const tickBars = ticksToBars(startTick);
      const tickLooksLikeAbsoluteTime = Math.abs(tickBars - raw.time) < 1e-3;
      if (raw.time >= t0 - 1e-3 && tickLooksLikeAbsoluteTime) {
        startTick = Math.max(0, barsToTicks(raw.time - t0));
      }
    }
  } else if (typeof raw.time === 'number' && typeof raw.duration === 'number') {
    startTick = Math.max(0, barsToTicks(raw.time - t0));
    durationTicks = Math.max(1, barsToTicks(raw.duration));
  } else {
    return null;
  }

  let velocity = 100;
  if (typeof raw.velocity === 'number' && Number.isFinite(raw.velocity)) {
    if (raw.velocity <= 1 && raw.velocity > 0) {
      velocity = Math.max(1, Math.min(127, Math.round(raw.velocity * 127)));
    } else {
      velocity = Math.max(1, Math.min(127, Math.round(raw.velocity)));
    }
  }

  const channel =
    typeof raw.channel === 'number' && Number.isFinite(raw.channel)
      ? Math.round(raw.channel)
      : defaultChannel;

  const midi =
    typeof raw.midi === 'number' && Number.isFinite(raw.midi)
      ? Math.round(raw.midi)
      : pitch;

  const time = t0 + ticksToBars(startTick);
  const duration = ticksToBars(durationTicks);

  return {
    id,
    pitch,
    startTick,
    durationTicks,
    velocity,
    channel,
    time,
    duration,
    ...(midi !== undefined ? { midi } : {})
  };
}

const FALLBACK_SECTION_ORDER: ArrangementSection[] = ['intro', 'verse', 'chorus', 'bridge', 'outro'];
const MIN_SECTION_LENGTH = 6;

interface LegacyArrangementBlock {
  section: ArrangementSection;
  barStart: number;
  barLength: number;
}

function isArrangementSection(value: unknown): value is ArrangementSection {
  return (
    value === 'intro' ||
    value === 'verse' ||
    value === 'chorus' ||
    value === 'bridge' ||
    value === 'outro' ||
    value === 'build' ||
    value === 'break'
  );
}

function isLegacyArrangementBlock(value: unknown): value is LegacyArrangementBlock {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Record<string, unknown>;
  return (
    isArrangementSection(candidate.section) &&
    typeof candidate.barStart === 'number' &&
    typeof candidate.barLength === 'number'
  );
}

function coerceSectionLength(section: Pick<Section, 'length'> | LegacyArrangementBlock): number {
  const rawLength = 'barLength' in section ? section.barLength : section.length;
  return Math.max(MIN_SECTION_LENGTH, Math.round(rawLength));
}

function normalizeArrangementSequence(arrangement: Section[]): Section[] {
  let currentBar = 1;

  return arrangement.map((section, index) => {
    const normalizedSection: Section = {
      id: section.id || `section-${index + 1}-${section.type}`,
      type: section.type,
      startBar: currentBar,
      length: Math.max(MIN_SECTION_LENGTH, Math.round(section.length))
    };

    currentBar += normalizedSection.length;
    return normalizedSection;
  });
}

const MIN_CLIP_LENGTH_BARS = 1 / 1920;

export function getClipLength(clip: Pick<Clip, 'length' | 'lengthBars' | 'barLength'>): number {
  const raw = clip.length ?? clip.lengthBars ?? clip.barLength ?? 1;
  return Number.isFinite(raw) ? Math.max(MIN_CLIP_LENGTH_BARS, raw) : 1;
}

export function getClipStartBar(clip: Pick<Clip, 'startBar' | 'barStart'>): number {
  const raw = clip.startBar ?? clip.barStart ?? 1;
  return Number.isFinite(raw) ? Math.max(1, raw) : 1;
}

/** Exclusive end bar (first bar after the section). */
export function getSectionEndBar(section: Pick<Section, 'startBar' | 'length'>): number {
  return section.startBar + Math.max(1, section.length);
}

/** Last bar index included in the section (inclusive). */
export function getSectionLastInclusiveBar(section: Pick<Section, 'startBar' | 'length'>): number {
  return section.startBar + Math.max(1, section.length) - 1;
}

export function getProjectLength(project: MusicProject): number {
  const arrangement = normalizeArrangement(project);

  if (arrangement.length === 0) {
    return Math.max(1, Math.round(project.durationBars ?? 1));
  }

  return Math.max(...arrangement.map((section) => section.startBar + section.length));
}

/**
 * 0-based exclusive end of audible content (playhead value when the timeline is over).
 *
 * Uses stored arrangement start/length (not `normalizeArrangement` fabrication) and
 * clip windows. Notes are ignored here: clip-window clamping is authoritative for
 * sounding length; last-note time must not shrink the project.
 *
 * Do not confuse with `getProjectLength()`, which is 1-based exclusive arrangement end.
 */
export function getProjectContentEndBar0(
  project: Pick<MusicProject, 'arrangement' | 'tracks' | 'durationBars'>
): number {
  const ends: number[] = [];

  if (Array.isArray(project.arrangement) && project.arrangement.length > 0) {
    for (const section of project.arrangement) {
      if (typeof section?.startBar !== 'number' || typeof section?.length !== 'number') {
        continue;
      }
      if (!Number.isFinite(section.startBar) || !Number.isFinite(section.length)) {
        continue;
      }
      const startBar = Math.max(1, section.startBar);
      const length = Math.max(1, section.length);
      ends.push(startBar + length - 1);
    }
  }

  for (const track of project.tracks ?? []) {
    for (const clip of getPrimaryClipsUnmerged(track)) {
      ends.push(Math.max(0, getClipStartBar(clip) - 1) + getClipLength(clip));
    }
  }

  if (ends.length === 0) {
    return Math.max(1, Math.round(project.durationBars ?? 1));
  }

  return Math.max(0, ...ends);
}

/** Bar duration of content from playhead 0 to `getProjectContentEndBar0`. */
export function getProjectContentDurationBars(
  project: Pick<MusicProject, 'arrangement' | 'tracks' | 'durationBars'>
): number {
  return getProjectContentEndBar0(project);
}

export function sortArrangement(arrangement: Section[]): Section[] {
  return [...arrangement].sort((left, right) => left.startBar - right.startBar || left.length - right.length);
}

export function arrangementFromUnknown(value: unknown): Section[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return normalizeArrangementSequence(
    value.reduce<Section[]>((sections, entry, index) => {
      if (typeof entry !== 'object' || entry === null) {
        return sections;
      }

      const candidate = entry as Record<string, unknown>;
      if (!isArrangementSection(candidate.type)) {
        return sections;
      }

      sections.push({
        id: typeof candidate.id === 'string' && candidate.id.trim().length > 0
          ? candidate.id
          : `section-${index + 1}-${candidate.type}`,
        type: candidate.type,
        startBar: 1,
        length: typeof candidate.length === 'number'
          ? Math.max(MIN_SECTION_LENGTH, Math.round(candidate.length))
          : MIN_SECTION_LENGTH
      });
      return sections;
    }, [])
  );
}

export function normalizeArrangement(project: Pick<MusicProject, 'arrangement' | 'metadata' | 'durationBars'>): Section[] {
  if (Array.isArray(project.arrangement) && project.arrangement.length > 0) {
    return normalizeArrangementSequence(
      project.arrangement
        .filter((section): section is Section => (
          typeof section?.id === 'string' &&
          isArrangementSection(section.type) &&
          typeof section.length === 'number'
        ))
        .map((section) => ({
          ...section,
          length: coerceSectionLength(section)
        }))
    );
  }

  const legacyArrangement: LegacyArrangementBlock[] = Array.isArray(project.metadata?.arrangement)
    ? project.metadata.arrangement.reduce<LegacyArrangementBlock[]>((sections, entry) => {
      if (isLegacyArrangementBlock(entry)) {
        sections.push(entry);
      }
      return sections;
    }, [])
    : [];

  if (legacyArrangement.length > 0) {
    return normalizeArrangementSequence(legacyArrangement.map((section, index) => ({
      id: `section-${index + 1}-${section.section}`,
      type: section.section,
      startBar: 1,
      length: coerceSectionLength(section)
    })));
  }

  const totalBars = Math.max(8, Math.round(project.durationBars ?? 32));
  const lengths: Record<ArrangementSection, number> = {
    intro: 4,
    verse: Math.max(8, Math.min(12, totalBars - 20)),
    chorus: 8,
    bridge: 4,
    outro: 4,
    build: 4,
    break: 4
  };

  const arrangement: Section[] = [];
  let startBar = 1;

  for (const [index, type] of FALLBACK_SECTION_ORDER.entries()) {
    const remainingBars = totalBars - startBar + 1;
    if (remainingBars <= 0) {
      break;
    }

    const length =
      type === 'bridge' && totalBars < 24
        ? 0
        : Math.min(lengths[type as ArrangementSection], remainingBars);

    if (length <= 0) {
      continue;
    }

    arrangement.push({
      id: `section-${index + 1}-${type}`,
      type,
      startBar,
      length
    });
    startBar += length;
  }

  if (arrangement.length === 0) {
    arrangement.push({
      id: 'section-1-verse',
      type: 'verse',
      startBar: 1,
      length: totalBars
    });
  }

  return normalizeArrangementSequence(arrangement);
}

export function findSectionById(project: Pick<MusicProject, 'arrangement' | 'metadata' | 'durationBars'>, sectionId: string): Section | undefined {
  return normalizeArrangement(project).find((section) => section.id === sectionId);
}

export function findSectionAtBar(project: Pick<MusicProject, 'arrangement' | 'metadata' | 'durationBars'>, bar: number): Section | undefined {
  return normalizeArrangement(project).find((section) => bar >= section.startBar && bar < section.startBar + section.length);
}

export function ensureProjectArrangement(project: MusicProject): MusicProject {
  const arrangement = normalizeArrangement(project);

  return {
    ...project,
    arrangement
  };
}

export function normalizeClip<T extends Clip>(
  clip: T,
  trackRef?: Pick<Track, 'id' | 'type'> | string,
  project?: Pick<MusicProject, 'arrangement' | 'metadata' | 'durationBars'>
): T {
  const trackId = typeof trackRef === 'string' ? trackRef : trackRef?.id;
  const trackType = typeof trackRef === 'object' && trackRef ? trackRef.type : undefined;
  const startBar = getClipStartBar(clip);
  const length = getClipLength(clip);
  const section = project ? findSectionAtBar(project, startBar) : undefined;

  const energy =
    typeof clip.energy === 'number' && Number.isFinite(clip.energy)
      ? Math.min(1, Math.max(0, clip.energy))
      : undefined;

  const defaultChannel = trackType ? midiChannelForTrackType(trackType as TrackType) : 0;
  const notes = uniquifyNoteIds(
    Array.isArray(clip.notes)
      ? clip.notes
          .map((n) => migrateRawNote(n, startBar, defaultChannel))
          .filter((n): n is MidiNoteEvent => n !== null)
      : []
  );

  return {
    ...clip,
    trackId: clip.trackId || trackId || '',
    sectionId: clip.sectionId || section?.id || 'section-freeform',
    startBar,
    length,
    lengthBars: length,
    barStart: startBar,
    barLength: length,
    section: section?.type ?? clip.section ?? 'verse',
    notes,
    ...(energy !== undefined ? { energy } : {})
  } as T;
}

const DEFAULT_MIDI_DATA: Pick<TrackMidiData, 'template' | 'noteDensity' | 'intensity' | 'registerHint'> = {
  template: 'lofi',
  noteDensity: 0.58,
  intensity: 0.72,
  registerHint: 'mid'
};

export function normalizeTrackClips(track: Track, project?: Pick<MusicProject, 'arrangement' | 'metadata' | 'durationBars'>): Track {
  const source = getPrimaryClipsUnmerged(track);
  const nextClips = source.map((clip) => normalizeClip(clip, track, project));
  const baseMidi: TrackMidiData = track.midiData
    ? { ...track.midiData, clips: nextClips }
    : { ...DEFAULT_MIDI_DATA, clips: nextClips };

  return {
    ...track,
    clips: nextClips,
    midiData: baseMidi
  };
}
