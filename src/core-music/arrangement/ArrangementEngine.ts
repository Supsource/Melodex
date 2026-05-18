import type { SongIntent, InstrumentRole, SectionIntent } from '../types';
import { deterministicPick, deterministicUnit, deterministicInt } from '../prng';

export interface TrackConfig {
  id: string;
  name: string;
  type: string;
  gmProgram: number;
  channel: number;
  role: InstrumentRole['role'];
  octave: number;
  densityMultiplier: number;
  activeInSections: string[];
}

export interface ArrangementPlan {
  tracks: TrackConfig[];
  sectionTrackMap: Record<string, TrackConfig[]>;
}

const CHANNEL_MAP: Record<string, number> = {
  drums: 9, bass: 1, chords: 2, melody: 3, strings: 4, texture: 5, fx: 6,
};

const SECTION_ACTIVE_ROLES: Record<string, InstrumentRole['role'][]> = {
  intro: ['texture', 'bass', 'rhythm'],
  verse: ['rhythm', 'bass', 'harmony', 'melody'],
  pre_chorus: ['rhythm', 'bass', 'harmony', 'melody', 'texture'],
  chorus: ['rhythm', 'bass', 'harmony', 'melody', 'texture', 'fx'],
  bridge: ['harmony', 'bass', 'texture', 'melody'],
  build: ['rhythm', 'bass', 'texture', 'fx'],
  break: ['texture', 'melody'],
  drop: ['rhythm', 'bass', 'harmony', 'melody', 'texture', 'fx'],
  interlude: ['texture', 'harmony'],
  outro: ['texture', 'harmony', 'bass'],
};

export function buildArrangementPlan(intent: SongIntent, seed: string): ArrangementPlan {
  const tracks: TrackConfig[] = intent.instrumentRoles.map((role, index) => ({
    id: role.trackId,
    name: role.name,
    type: role.type,
    gmProgram: role.gmProgram,
    channel: CHANNEL_MAP[role.type] ?? (index + 1),
    role: role.role,
    octave: role.octave,
    densityMultiplier: role.densityMultiplier,
    activeInSections: [],
  }));

  for (const section of intent.sections) {
    const activeRoles = SECTION_ACTIVE_ROLES[section.type] ?? ['harmony', 'bass', 'rhythm'];
    for (const track of tracks) {
      if (activeRoles.includes(track.role)) {
        track.activeInSections.push(section.id);
      }
    }
  }

  const sectionTrackMap: Record<string, TrackConfig[]> = {};
  for (const section of intent.sections) {
    sectionTrackMap[section.id] = tracks.filter(t => t.activeInSections.includes(section.id));
  }

  return { tracks, sectionTrackMap };
}

export function getActiveTracksForSection(plan: ArrangementPlan, sectionId: string): TrackConfig[] {
  return plan.sectionTrackMap[sectionId] ?? [];
}

export function getBassTracks(plan: ArrangementPlan): TrackConfig[] {
  return plan.tracks.filter(t => t.role === 'bass');
}

export function getRhythmTracks(plan: ArrangementPlan): TrackConfig[] {
  return plan.tracks.filter(t => t.role === 'rhythm');
}

export function getMelodyTracks(plan: ArrangementPlan): TrackConfig[] {
  return plan.tracks.filter(t => t.role === 'melody');
}

export function getHarmonyTracks(plan: ArrangementPlan): TrackConfig[] {
  return plan.tracks.filter(t => t.role === 'harmony');
}
