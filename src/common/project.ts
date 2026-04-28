import type { ArrangementSection, Clip, MusicProject, Section, Track, TrackMidiData } from './types';

/** Legacy projects may have clips only on `track.clips`; always prefer `midiData.clips` when non-empty. */
export function getPrimaryClipsUnmerged(track: Pick<Track, 'clips' | 'midiData'>): Clip[] {
  const fromMidi = track.midiData?.clips ?? [];
  if (fromMidi.length > 0) {
    return fromMidi;
  }
  return track.clips ?? [];
}

const FALLBACK_SECTION_ORDER: ArrangementSection[] = ['intro', 'verse', 'chorus', 'bridge', 'outro'];
const MIN_SECTION_LENGTH = 6;
const BEATS_PER_BAR = 4;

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

export function getClipLength(clip: Pick<Clip, 'length' | 'lengthBars' | 'barLength' | 'lengthBeats'>): number {
  if (typeof clip.lengthBeats === 'number') {
    return Math.max(1, Math.round(clip.lengthBeats / BEATS_PER_BAR));
  }
  return Math.max(1, Math.round(clip.length ?? clip.lengthBars ?? clip.barLength ?? 1));
}

export function getClipStartBar(clip: Pick<Clip, 'startBar' | 'barStart' | 'startBeat'>): number {
  if (typeof clip.startBeat === 'number') {
    return Math.floor(Math.max(0, clip.startBeat) / BEATS_PER_BAR) + 1;
  }
  return Math.max(1, Math.round(clip.startBar ?? clip.barStart ?? 1));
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

    const length = type === 'bridge' && totalBars < 24
      ? 0
      : Math.min(lengths[type], remainingBars);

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

export function normalizeClip<T extends Clip>(clip: T, trackId?: string, project?: Pick<MusicProject, 'arrangement' | 'metadata' | 'durationBars'>): T {
  const startBar = getClipStartBar(clip);
  const length = getClipLength(clip);
  if (typeof clip.startBeat === 'number' && typeof clip.startBar === 'number') {
    const derivedStartBar = Math.floor(Math.max(0, clip.startBeat) / BEATS_PER_BAR) + 1;
    if (derivedStartBar !== Math.round(clip.startBar)) {
      throw new Error(`[normalizeClip] Conflicting timing units for clip ${clip.id}: startBeat and startBar do not match.`);
    }
  }
  if (typeof clip.lengthBeats === 'number' && typeof clip.lengthBars === 'number') {
    const derivedLengthBars = Math.max(1, Math.round(clip.lengthBeats / BEATS_PER_BAR));
    if (derivedLengthBars !== Math.round(clip.lengthBars)) {
      throw new Error(`[normalizeClip] Conflicting timing units for clip ${clip.id}: lengthBeats and lengthBars do not match.`);
    }
  }
  const section = project ? findSectionAtBar(project, startBar) : undefined;

  const energy =
    typeof clip.energy === 'number' && Number.isFinite(clip.energy)
      ? Math.min(1, Math.max(0, clip.energy))
      : undefined;

  return {
    ...clip,
    trackId: clip.trackId || trackId || '',
    sectionId: clip.sectionId || section?.id || 'section-freeform',
    startBar,
    startBeat: typeof clip.startBeat === 'number' ? Math.round(clip.startBeat) : (startBar - 1) * BEATS_PER_BAR,
    length,
    lengthBeats: typeof clip.lengthBeats === 'number' ? Math.round(clip.lengthBeats) : length * BEATS_PER_BAR,
    lengthBars: length,
    barStart: startBar,
    barLength: length,
    section: section?.type ?? clip.section ?? 'verse',
    ...(energy !== undefined ? { energy } : {})
  };
}

const DEFAULT_MIDI_DATA: Pick<TrackMidiData, 'template' | 'noteDensity' | 'intensity' | 'registerHint'> = {
  template: 'lofi',
  noteDensity: 0.58,
  intensity: 0.72,
  registerHint: 'mid'
};

export function normalizeTrackClips(track: Track, project?: Pick<MusicProject, 'arrangement' | 'metadata' | 'durationBars'>): Track {
  const source = getPrimaryClipsUnmerged(track);
  const nextClips = source.map((clip) => normalizeClip(clip, track.id, project));
  const baseMidi: TrackMidiData = track.midiData
    ? { ...track.midiData, clips: nextClips }
    : { ...DEFAULT_MIDI_DATA, clips: nextClips };

  return {
    ...track,
    clips: nextClips,
    midiData: baseMidi
  };
}
