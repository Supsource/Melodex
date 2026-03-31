import { defaultInstrumentForTrackType } from '../common/audio';
import type { ArrangementSection, MusicAction, MusicProject, Track, TrackType } from '../common/types';
import { ensureArrangement, generateProjectMidi } from './midiGenerator';
import { projectHistory } from './projectHistory';

function cloneProject(project: MusicProject): MusicProject {
  return structuredClone(project);
}

function normalizeStyle(value: unknown): 'lofi' | 'hiphop' | 'cinematic' {
  if (typeof value !== 'string') {
    return 'lofi';
  }

  const normalized = value.toLowerCase();

  if (normalized.includes('cinematic')) {
    return 'cinematic';
  }

  if (normalized.includes('hip') || normalized.includes('trap') || normalized.includes('boom')) {
    return 'hiphop';
  }

  return 'lofi';
}

function normalizeMood(value: unknown): 'chill' | 'focused' | 'emotional' | 'energetic' {
  if (typeof value !== 'string') {
    return 'chill';
  }

  const normalized = value.toLowerCase();

  if (normalized.includes('emotional') || normalized.includes('warm')) return 'emotional';
  if (normalized.includes('energetic') || normalized.includes('punchy') || normalized.includes('hard')) return 'energetic';
  if (normalized.includes('focus')) return 'focused';
  return 'chill';
}

function normalizeSection(value: unknown): ArrangementSection | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }

  const lowered = value.toLowerCase();

  if (lowered.includes('intro')) return 'intro';
  if (lowered.includes('verse')) return 'verse';
  if (lowered.includes('chorus') || lowered.includes('hook')) return 'chorus';
  if (lowered.includes('bridge')) return 'bridge';
  if (lowered.includes('outro')) return 'outro';

  return undefined;
}

function normalizeTrackType(value: unknown): TrackType {
  if (typeof value !== 'string') {
    return 'other';
  }

  const lowered = value.toLowerCase();

  if (lowered.includes('drum') || lowered.includes('beat')) return 'drums';
  if (lowered.includes('bass')) return 'bass';
  if (lowered.includes('piano') || lowered.includes('key')) return 'piano';
  if (lowered.includes('string')) return 'strings';
  if (lowered.includes('vocal')) return 'vocals';
  if (lowered.includes('fx')) return 'fx';
  if (lowered.includes('pad') || lowered.includes('synth')) return 'synth';

  return 'other';
}

function createDefaultTrack(type: TrackType = 'other', style: 'lofi' | 'hiphop' | 'cinematic' = 'lofi'): Track {
  const baseTemplate = style === 'cinematic' ? 'cinematic' : style === 'hiphop' ? 'hiphop' : 'lofi';

  const trackMap: Record<TrackType, Omit<Track, 'id'>> = {
    drums: {
      name: style === 'cinematic' ? 'Percussion' : 'Drums',
      type: 'drums',
      color: '#ff7a59',
      volume: -3,
      pan: 0,
      muted: false,
      solo: false,
      midiData: { clips: [], template: baseTemplate, noteDensity: style === 'hiphop' ? 0.72 : 0.62, intensity: 0.78, registerHint: 'mid', mood: 'chill' }
    },
    bass: {
      name: 'Bass',
      type: 'bass',
      color: '#58d5ff',
      volume: -4,
      pan: 0,
      muted: false,
      solo: false,
      midiData: { clips: [], template: baseTemplate, noteDensity: 0.52, intensity: 0.68, registerHint: 'low', mood: 'chill' }
    },
    piano: {
      name: 'Piano',
      type: 'piano',
      color: '#ffd166',
      volume: -5,
      pan: -0.12,
      muted: false,
      solo: false,
      midiData: { clips: [], template: baseTemplate, noteDensity: 0.58, intensity: 0.74, registerHint: 'mid', mood: 'chill' }
    },
    synth: {
      name: style === 'lofi' ? 'Pads' : 'Synth',
      type: 'synth',
      color: '#b785ff',
      volume: -7,
      pan: 0.12,
      muted: false,
      solo: false,
      midiData: { clips: [], template: baseTemplate, noteDensity: 0.48, intensity: 0.7, registerHint: 'mid', mood: 'chill' }
    },
    strings: {
      name: 'Strings',
      type: 'strings',
      color: '#7fe7c4',
      volume: -6,
      pan: 0.08,
      muted: false,
      solo: false,
      midiData: { clips: [], template: 'cinematic', noteDensity: 0.46, intensity: 0.76, registerHint: 'high', mood: 'emotional' }
    },
    vocals: {
      name: 'Vocals',
      type: 'vocals',
      color: '#ff9ecf',
      volume: -4,
      pan: 0,
      muted: false,
      solo: false,
      midiData: { clips: [], template: baseTemplate, noteDensity: 0.44, intensity: 0.66, registerHint: 'high', mood: 'emotional' }
    },
    fx: {
      name: 'FX',
      type: 'fx',
      color: '#45d483',
      volume: -10,
      pan: 0.2,
      muted: false,
      solo: false,
      midiData: { clips: [], template: baseTemplate, noteDensity: 0.3, intensity: 0.5, registerHint: 'high', mood: 'focused' }
    },
    other: {
      name: 'Track',
      type: 'other',
      color: '#9aa3b2',
      volume: -6,
      pan: 0,
      muted: false,
      solo: false,
      midiData: { clips: [], template: baseTemplate, noteDensity: 0.5, intensity: 0.6, registerHint: 'mid', mood: 'focused' }
    }
  };

  return {
    id: crypto.randomUUID(),
    instrumentId: defaultInstrumentForTrackType(type),
    ...trackMap[type]
  };
}

function getCoreTracks(style: 'lofi' | 'hiphop' | 'cinematic'): TrackType[] {
  if (style === 'cinematic') {
    return ['drums', 'bass', 'piano', 'strings', 'fx'];
  }

  if (style === 'hiphop') {
    return ['drums', 'bass', 'piano', 'synth', 'fx'];
  }

  return ['drums', 'bass', 'piano', 'synth', 'fx'];
}

function findTrack(project: MusicProject, target: unknown): Track | undefined {
  const type = normalizeTrackType(target);
  return project.tracks.find((track) => track.type === type || track.name.toLowerCase() === String(target).toLowerCase());
}

function ensureTrack(project: MusicProject, target: unknown, style: 'lofi' | 'hiphop' | 'cinematic'): Track {
  const existing = findTrack(project, target);

  if (existing) {
    return existing;
  }

  const nextTrack = createDefaultTrack(normalizeTrackType(target), style);
  project.tracks = [...project.tracks, nextTrack];
  return nextTrack;
}

function normalizeCoreTrackSet(project: MusicProject, style: 'lofi' | 'hiphop' | 'cinematic'): void {
  for (const trackType of getCoreTracks(style)) {
    ensureTrack(project, trackType, style);
  }
}

interface ApplyActionsOptions {
  historyLabel?: string;
  recordHistory?: boolean;
}

export function applyActionsToProject(
  project: MusicProject,
  actions: MusicAction[],
  options: ApplyActionsOptions = {}
): MusicProject {
  const shouldRecordHistory = options.recordHistory ?? true;

  if (shouldRecordHistory) {
    projectHistory.pushState(project);
  }

  const nextProject = cloneProject(project);
  const targetTrackIds = new Set<string>();
  const targetSections = new Set<ArrangementSection>();
  let regenerateAll = false;
  let style = normalizeStyle(nextProject.metadata.style);
  let mood = normalizeMood(nextProject.metadata.mood);
  let intensity = 0.72;
  let noteDensity = 0.58;
  let harmonicStyle: 'standard' | 'jazzy' = nextProject.metadata.harmonicStyle === 'jazzy' ? 'jazzy' : 'standard';

  ensureArrangement(nextProject);

  for (const action of actions) {
    switch (action.type) {
      case 'create_song': {
        style = normalizeStyle(action.parameters.genre ?? action.parameters.style ?? nextProject.metadata.style);
        mood = normalizeMood(action.parameters.mood ?? nextProject.metadata.mood);
        harmonicStyle = action.parameters.harmonicStyle === 'jazzy' ? 'jazzy' : harmonicStyle;
        nextProject.bpm = typeof action.parameters.bpm === 'number' ? action.parameters.bpm : nextProject.bpm;
        nextProject.key =
          typeof action.parameters.key === 'string' && action.parameters.key.length > 0
            ? action.parameters.key
            : nextProject.key;
        nextProject.durationBars =
          typeof action.parameters.lengthBars === 'number'
            ? Math.max(16, Math.round(action.parameters.lengthBars))
            : nextProject.durationBars;
        nextProject.metadata.style = style;
        nextProject.metadata.mood = mood;
        nextProject.metadata.harmonicStyle = harmonicStyle;
        normalizeCoreTrackSet(nextProject, style);
        regenerateAll = true;
        break;
      }
      case 'add_instrument': {
        const nextTrack = ensureTrack(nextProject, action.parameters.trackType ?? action.parameters.instrument, style);
        nextTrack.midiData = {
          clips: nextTrack.midiData?.clips ?? [],
          template: style,
          noteDensity: nextTrack.midiData?.noteDensity ?? noteDensity,
          intensity: nextTrack.midiData?.intensity ?? intensity,
          registerHint: nextTrack.midiData?.registerHint ?? 'mid',
          mood
        };
        targetTrackIds.add(nextTrack.id);
        const section = normalizeSection(action.parameters.section);
        if (section) {
          targetSections.add(section);
        }
        break;
      }
      case 'modify_section': {
        const section = normalizeSection(action.parameters.section);
        if (section) {
          targetSections.add(section);
        }

        if (typeof action.parameters.intensity === 'number') {
          intensity = action.parameters.intensity;
        }

        if (typeof action.parameters.noteDensity === 'number') {
          noteDensity = action.parameters.noteDensity;
        }

        mood = normalizeMood(action.parameters.mood ?? mood);
        const targetTrack = findTrack(nextProject, action.parameters.trackType ?? action.parameters.trackName);
        if (targetTrack) {
          targetTrackIds.add(targetTrack.id);
        }
        break;
      }
      case 'adjust_track': {
        const targetTrack = ensureTrack(nextProject, action.parameters.trackType ?? action.parameters.trackName, style);
        targetTrackIds.add(targetTrack.id);

        targetTrack.midiData = {
          clips: targetTrack.midiData?.clips ?? [],
          template: style,
          noteDensity:
            typeof action.parameters.noteDensity === 'number'
              ? action.parameters.noteDensity
              : targetTrack.midiData?.noteDensity ?? 0.58,
          intensity:
            typeof action.parameters.intensity === 'number'
              ? action.parameters.intensity
              : targetTrack.midiData?.intensity ?? 0.72,
          registerHint:
            action.parameters.register === 'low' ||
            action.parameters.register === 'mid' ||
            action.parameters.register === 'high'
              ? action.parameters.register
              : targetTrack.midiData?.registerHint ?? 'mid',
          mood: normalizeMood(action.parameters.mood ?? targetTrack.midiData?.mood ?? mood)
        };

        if (action.parameters.harmonicStyle === 'jazzy') {
          harmonicStyle = 'jazzy';
        }

        if (typeof action.parameters.volumeDelta === 'number') {
          targetTrack.volume = Math.max(-24, Math.min(6, targetTrack.volume + action.parameters.volumeDelta));
        }

        const section = normalizeSection(action.parameters.section);
        if (section) {
          targetSections.add(section);
        }
        break;
      }
      case 'change_tempo': {
        if (typeof action.parameters.bpm === 'number') {
          nextProject.bpm = action.parameters.bpm;
          regenerateAll = true;
        }
        break;
      }
      case 'change_key': {
        if (typeof action.parameters.key === 'string' && action.parameters.key.length > 0) {
          nextProject.key = action.parameters.key;
          regenerateAll = true;
        }
        break;
      }
    }
  }

  const generatedProject = generateProjectMidi(nextProject, {
    style,
    mood,
    harmonicStyle,
    intensity,
    noteDensity,
    ...(regenerateAll ? {} : targetTrackIds.size > 0 ? { targetTrackIds: [...targetTrackIds] } : {}),
    ...(regenerateAll ? {} : targetSections.size > 0 ? { targetSections: [...targetSections] } : {})
  });

  const committedProject = {
    ...generatedProject,
    metadata: {
      ...generatedProject.metadata,
      style,
      mood,
      harmonicStyle
    },
    updatedAt: new Date().toISOString()
  };

  if (shouldRecordHistory) {
    projectHistory.replaceCurrent(committedProject, options.historyLabel ?? 'AI composition update');
  }

  return committedProject;
}
