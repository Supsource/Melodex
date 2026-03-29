import type { ArrangementSection, MusicAction, MusicProject, Track, TrackType } from '../common/types';
import { ensureArrangement, generateProjectMidi } from './midiGenerator';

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

  if (normalized.includes('hip') || normalized.includes('trap')) {
    return 'hiphop';
  }

  return 'lofi';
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

function createDefaultTrack(type: TrackType = 'other'): Track {
  const trackMap: Record<TrackType, Omit<Track, 'id'>> = {
    drums: {
      name: 'Drums',
      type: 'drums',
      color: '#ff7a59',
      volume: -3,
      pan: 0,
      muted: false,
      solo: false,
      midiData: { clips: [], template: 'hiphop', noteDensity: 0.62, intensity: 0.78, registerHint: 'mid' }
    },
    bass: {
      name: 'Bass',
      type: 'bass',
      color: '#58d5ff',
      volume: -4,
      pan: 0,
      muted: false,
      solo: false,
      midiData: { clips: [], template: 'lofi', noteDensity: 0.52, intensity: 0.68, registerHint: 'low' }
    },
    piano: {
      name: 'Piano',
      type: 'piano',
      color: '#ffd166',
      volume: -5,
      pan: -0.12,
      muted: false,
      solo: false,
      midiData: { clips: [], template: 'lofi', noteDensity: 0.56, intensity: 0.74, registerHint: 'mid' }
    },
    synth: {
      name: 'Synth',
      type: 'synth',
      color: '#b785ff',
      volume: -7,
      pan: 0.12,
      muted: false,
      solo: false,
      midiData: { clips: [], template: 'lofi', noteDensity: 0.5, intensity: 0.7, registerHint: 'mid' }
    },
    strings: {
      name: 'Strings',
      type: 'strings',
      color: '#7fe7c4',
      volume: -6,
      pan: 0.08,
      muted: false,
      solo: false,
      midiData: { clips: [], template: 'cinematic', noteDensity: 0.48, intensity: 0.76, registerHint: 'high' }
    },
    vocals: {
      name: 'Vocals',
      type: 'vocals',
      color: '#ff9ecf',
      volume: -4,
      pan: 0,
      muted: false,
      solo: false,
      midiData: { clips: [], template: 'lofi', noteDensity: 0.44, intensity: 0.66, registerHint: 'high' }
    },
    fx: {
      name: 'FX',
      type: 'fx',
      color: '#45d483',
      volume: -10,
      pan: 0.2,
      muted: false,
      solo: false,
      midiData: { clips: [], template: 'lofi', noteDensity: 0.3, intensity: 0.5, registerHint: 'high' }
    },
    other: {
      name: 'Track',
      type: 'other',
      color: '#9aa3b2',
      volume: -6,
      pan: 0,
      muted: false,
      solo: false,
      midiData: { clips: [], template: 'lofi', noteDensity: 0.5, intensity: 0.6, registerHint: 'mid' }
    }
  };

  return {
    id: crypto.randomUUID(),
    ...trackMap[type]
  };
}

function findTrack(project: MusicProject, target: unknown): Track | undefined {
  const type = normalizeTrackType(target);
  return project.tracks.find((track) => track.type === type || track.name.toLowerCase() === String(target).toLowerCase());
}

function ensureTrack(project: MusicProject, target: unknown): Track {
  const existing = findTrack(project, target);

  if (existing) {
    return existing;
  }

  const nextTrack = createDefaultTrack(normalizeTrackType(target));
  project.tracks = [...project.tracks, nextTrack];
  return nextTrack;
}

export function applyActionsToProject(project: MusicProject, actions: MusicAction[]): MusicProject {
  const nextProject = cloneProject(project);
  const targetTrackIds = new Set<string>();
  const targetSections = new Set<ArrangementSection>();
  let regenerateAll = false;
  let style = normalizeStyle(nextProject.metadata.style);
  let intensity = 0.72;
  let noteDensity = 0.58;

  ensureArrangement(nextProject);

  actions.forEach((action) => {
    switch (action.type) {
      case 'create_song': {
        style = normalizeStyle(action.parameters.genre ?? action.parameters.style ?? nextProject.metadata.style);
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
        nextProject.metadata.mood = typeof action.parameters.mood === 'string' ? action.parameters.mood : 'chill';
        regenerateAll = true;
        break;
      }
      case 'add_instrument': {
        const nextTrack = ensureTrack(nextProject, action.parameters.trackType ?? action.parameters.instrument);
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

        const targetTrack = findTrack(nextProject, action.parameters.trackType ?? action.parameters.trackName);
        if (targetTrack) {
          targetTrackIds.add(targetTrack.id);
        }
        break;
      }
      case 'adjust_track': {
        const targetTrack = ensureTrack(nextProject, action.parameters.trackType ?? action.parameters.trackName);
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
              : targetTrack.midiData?.registerHint ?? 'mid'
        };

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
  });

  const generatedProject = generateProjectMidi(nextProject, {
    style,
    intensity,
    noteDensity,
    ...(regenerateAll ? {} : targetTrackIds.size > 0 ? { targetTrackIds: [...targetTrackIds] } : {}),
    ...(regenerateAll ? {} : targetSections.size > 0 ? { targetSections: [...targetSections] } : {})
  });

  return {
    ...generatedProject,
    updatedAt: new Date().toISOString()
  };
}
