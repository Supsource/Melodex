/**
 * trackOrchestrator.ts
 *
 * Converts genre + mood into a full instrument plan with 10-16 tracks.
 * Provides layered orchestration like a professional DAW.
 */

import type { ArrangementSection, MusicStyle, TrackType } from '../common/types';
import {
  INSTRUMENT_REGISTRY,
  getInstrumentsByGenre,
  getInstrumentById,
  detectInstrumentFromPrompt,
  type InstrumentEntry,
  type InstrumentCategory
} from './instrumentRegistry';

export interface TrackPlan {
  id: string;
  name: string;
  type: TrackType;
  layer: InstrumentCategory;
  instrumentId: string;
  volume: number;
  pan: number;
  sections: ArrangementSection[];
  density: number;
  intensity: number;
  midiRange: [number, number];
  /** When set by GM catalog binding, matches SF3 program change for melodic tracks (0 for drums). */
  gmProgram?: number;
  fadeInSection?: ArrangementSection | undefined;
  fadeOutSection?: ArrangementSection | undefined;
  isPrimaryMelody?: boolean;
  isSecondaryMelody?: boolean;
}

export interface OrchestrationConfig {
  genre: MusicStyle;
  mood: 'chill' | 'focused' | 'emotional' | 'energetic';
  energy: number;
  prompt?: string;
  seed?: string;
  instrumentMode?: 'exclusive' | 'additive';
  allowedInstruments?: TrackType[];
}

const GENRE_LAYER_PREFERENCES: Record<MusicStyle, {
  rhythm: string[];
  bass: string[];
  harmony: string[];
  melody: string[];
  atmosphere: string[];
}> = {
  bollywood: {
    rhythm: ['kick', 'snare', 'hihat', 'tabla', 'dholak', 'shaker', 'percussion', 'mridangam', 'ghatam'],
    bass: ['bass', 'sub_bass', 'warm_bass', 'upright_bass'],
    harmony: ['piano', 'harmonium', 'strings', 'cinematic_strings', 'pads', 'guitar', 'acoustic_guitar', 'electric_guitar'],
    melody: ['sitar', 'violin', 'flute', 'bansuri', 'shehnai', 'santoor', 'viola', 'cello'],
    atmosphere: ['tanpura', 'ambient_pad', 'dark_pad', 'sitar', 'shehnai', 'space_drone']
  },
  cinematic: {
    rhythm: ['kick', 'snare', 'hihat', 'perc', 'cinematic_drums', 'taiko', 'taikos'],
    bass: ['bass', 'sub_bass', 'upright_bass', 'low_strings'],
    harmony: ['piano', 'strings', 'cinematic_strings', 'pads', 'brass', 'horn', 'choir'],
    melody: ['violin', 'viola', 'cello', 'lead_synth', 'flute', 'brass', 'trumpet'],
    atmosphere: ['ambient_pad', 'dark_pad', 'fx_riser', 'impact', 'space_drone', 'wind_texture']
  },
  lofi: {
    rhythm: ['kick', 'snare', 'hihat', 'shaker', 'lofi_drums', 'vinyl_noise'],
    bass: ['warm_bass', 'lofi_sub_bass', 'sub_bass', 'upright_bass'],
    harmony: ['piano', 'rhodes', 'pads', 'guitar', 'lofi_guitar', 'acoustic_guitar', 'felt_piano', 'detuned_piano'],
    melody: ['bell_lead', 'flute', 'bell', 'soft_lead'],
    atmosphere: ['ambient_pad', 'ambient_haze', 'rain_ambience', 'tape_hiss']
  },
  hiphop: {
    rhythm: ['kick', 'snare', 'hihat', 'clap', 'boom_bap_drums', 'trap_drums', '808_drums'],
    bass: ['sub_bass', '808_bass', 'warm_bass', 'slide_bass', 'distorted_sub'],
    harmony: ['piano', 'rhodes', 'pads', 'vintage_pad', 'dark_trap_pad', 'hiphop_keys'],
    melody: ['lead_synth', 'trap_lead', 'bell_lead', 'square_lead', 'plucky_lead'],
    atmosphere: ['ambient_pad', 'motion_pad', 'space_drone']
  },
  edm: {
    rhythm: ['kick', 'snare', 'hihat', 'house_drums', 'edm_kick', 'big_room_kit'],
    bass: ['sub_bass', 'synth_bass', 'future_bass', 'saw_bass', 'reese_bass', 'distorted_sub'],
    harmony: ['pads', 'sidechain_pad', 'analog_pad', 'vintage_pad', 'dark_pad'],
    melody: ['lead_synth', 'supersaw', 'trap_lead', 'festival_lead', 'plucky_lead', 'square_lead'],
    atmosphere: ['fx_riser', 'impact', 'riser', 'reverse_hit', 'space_pad']
  },
  jazz: {
    rhythm: ['kick', 'snare', 'hihat', 'jazz_drums', 'jazz_brush_kit', 'swing_kit'],
    bass: ['upright_bass', 'bass', 'warm_bass', 'finger_bass'],
    harmony: ['piano', 'grand_piano', 'jazz_piano', 'guitar', 'jazz_guitar', 'organ', 'rock_organ'],
    melody: ['saxophone', 'jazz_saxophone', 'trumpet', 'trombone', 'flute'],
    atmosphere: ['ambient_pad', 'ambient_haze', 'piano']
  },
  rock: {
    rhythm: ['kick', 'snare', 'hihat', 'rock_drums', 'rock_kit'],
    bass: ['bass', 'electric_guitar', 'rock_bass', 'distorted_guitar'],
    harmony: ['guitar', 'electric_guitar', 'piano', 'grand_piano', 'organ', 'rock_organ'],
    melody: ['electric_guitar', 'lead_electric_guitar', 'distorted_guitar', 'brass'],
    atmosphere: []
  },
  ambient: {
    rhythm: [],
    bass: ['warm_bass', 'sub_bass', 'space_drone'],
    harmony: ['pads', 'ambient_pad', 'dark_pad', 'evolving_pad', 'glass_pad', 'shimmer_pad', 'granular_pad'],
    melody: ['flute', 'bansuri', 'pan_flute', 'bell_lead', 'soft_lead'],
    atmosphere: ['ambient_pad', 'dark_pad', 'evolving_pad', 'space_drone', 'atmos_drone', 'wind_texture', 'ocean_waves']
  },
  world: {
    rhythm: ['kick', 'snare', 'hihat', 'tabla', 'dholak', 'shaker', 'djembe', 'udu', 'cajon', 'percussion'],
    bass: ['bass', 'upright_bass', 'oud', 'erhu'],
    harmony: ['guitar', 'acoustic_guitar', 'strings', 'piano', 'koto', 'pan_flute'],
    melody: ['violin', 'flute', 'bansuri', 'erhu', 'balalaika', 'koto', 'sitar'],
    atmosphere: ['ambient_pad', 'ocean_waves', 'tanpura', 'wind_texture']
  }
};

function hashSeed(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function pickDeterministic<T>(items: T[], seed: string, count: number = 1): T[] {
  if (items.length === 0) return [];
  
  const shuffled = [...items].sort((a, b) => {
    const aHash = hashSeed(`${seed}:${JSON.stringify(a)}`);
    const bHash = hashSeed(`${seed}:${JSON.stringify(b)}`);
    return aHash - bHash;
  });

  return shuffled.slice(0, Math.min(count, shuffled.length));
}

function getDynamicTrackCount(genre: MusicStyle, intensity: number, mood: string): number {
  const genreMinTracks: Record<string, number> = {
    cinematic: 15,
    orchestral: 15,
    bollywood: 15,
    pop: 15,
    hiphop: 15,
    trap: 15,
    edm: 15,
    lofi: 15,
    ambient: 15,
    jazz: 15,
    rock: 15,
    world: 15
  };
  
  const minTracks = 15;
  
  const intensityVariation = Math.floor(intensity * 4);
  return Math.max(minTracks, minTracks + intensityVariation);
}

function getSectionActivity(
  layer: InstrumentCategory,
  section: ArrangementSection,
  genre: MusicStyle
): { active: boolean; fadeIn?: ArrangementSection; fadeOut?: ArrangementSection } {
  switch (section) {
    case 'intro':
      if (layer === 'atmosphere') return { active: true, fadeIn: 'intro' };
      if (layer === 'harmony') return { active: true };
      if (layer === 'melody') return { active: true };
      return { active: false };

    case 'verse':
      if (layer === 'rhythm') return { active: true, fadeIn: 'verse' };
      if (layer === 'bass') return { active: true };
      if (layer === 'harmony') return { active: true };
      if (layer === 'melody') return { active: true, fadeIn: 'verse' };
      if (layer === 'atmosphere') return { active: true };
      return { active: false };

    case 'chorus':
      return { active: true };

    case 'bridge':
      if (layer === 'melody') return { active: true };
      if (layer === 'atmosphere') return { active: true };
      if (layer === 'harmony') return { active: true };
      if (layer === 'rhythm') return { active: true };
      if (layer === 'bass') return { active: true };
      return { active: false };

    case 'outro':
      if (layer === 'atmosphere') return { active: true, fadeOut: 'outro' };
      if (layer === 'harmony') return { active: true, fadeOut: 'outro' };
      if (layer === 'melody') return { active: true, fadeOut: 'outro' };
      if (layer === 'rhythm') return { active: false };
      if (layer === 'bass') return { active: true, fadeOut: 'outro' };
      return { active: false };

    case 'build':
      if (layer === 'rhythm') return { active: true, fadeIn: 'build' };
      if (layer === 'bass') return { active: true, fadeIn: 'build' };
      if (layer === 'melody') return { active: true, fadeIn: 'build' };
      return { active: true };

    case 'break':
      if (layer === 'atmosphere') return { active: true };
      if (layer === 'harmony') return { active: true };
      return { active: false };

    default:
      return { active: false };
  }
}

function createTrackPlan(
  instrument: InstrumentEntry,
  sections: ArrangementSection[],
  seed: string
): TrackPlan {
  const trackId = crypto.randomUUID();
  
  const sectionActivity = sections.map(section => ({
    section,
    ...getSectionActivity(instrument.category, section, 'bollywood' as MusicStyle)
  }));

  const activeSections = sectionActivity
    .filter(s => s.active)
    .map(s => s.section);

  const firstActive = sectionActivity.find(s => s.active);
  const lastActive = [...sectionActivity].reverse().find(s => s.active);

  return {
    id: trackId,
    name: instrument.displayName,
    type: instrument.trackType,
    layer: instrument.category,
    instrumentId: instrument.instrumentId,
    volume: instrument.defaultVolume,
    pan: instrument.defaultPan,
    sections: activeSections,
    density: instrument.defaultDensity,
    intensity: instrument.defaultIntensity,
    midiRange: instrument.midiRange,
    fadeInSection: firstActive?.fadeIn,
    fadeOutSection: lastActive?.fadeOut
  };
}

export function orchestrateTracks(config: OrchestrationConfig): { tracks: TrackPlan[]; totalTracks: number } {
  const { genre, mood, energy, prompt = '', seed = `${genre}:${Date.now()}`, instrumentMode, allowedInstruments } = config;
  
  console.log('[orchestrateTracks] RECEIVED config:', {
    genre,
    mood,
    energy,
    instrumentMode,
    allowedInstruments,
    allowedInstrumentsLength: allowedInstruments?.length,
    typeofInstrumentMode: typeof instrumentMode,
    typeofAllowedInstruments: typeof allowedInstruments,
    isExclusive: instrumentMode === 'exclusive'
  });

  if (instrumentMode === 'exclusive' && allowedInstruments && allowedInstruments.length > 0) {
    console.log(`[TrackOrchestrator] EXCLUSIVE MODE - creating only allowed instruments: ${allowedInstruments.join(', ')}`);
    
    const allSections: ArrangementSection[] = ['intro', 'verse', 'chorus', 'bridge', 'outro'];
    const exclusiveTracks: TrackPlan[] = [];
    
    for (const allowedType of allowedInstruments) {
      const instrument = getInstrumentById(allowedType);
      
      if (instrument) {
        exclusiveTracks.push(createTrackPlan(instrument, allSections, `${seed}:exclusive:${allowedType}`));
        console.log(`[TrackOrchestrator] Created exclusive track: ${instrument.displayName} (${allowedType})`);
      } else {
        const byGenre = getInstrumentsByGenre(genre);
        const fallback = byGenre.find(i => i.trackType === allowedType);
        
        if (fallback) {
          exclusiveTracks.push(createTrackPlan(fallback, allSections, `${seed}:exclusive:${allowedType}`));
          console.log(`[TrackOrchestrator] Created exclusive track (fallback): ${fallback.displayName} (${allowedType})`);
        } else {
          console.warn(`[TrackOrchestrator] No instrument found for type: ${allowedType}`);
        }
      }
    }
    
    console.log(`[TrackOrchestrator] Exclusive mode: ${exclusiveTracks.length} tracks created`);
    return {
      tracks: exclusiveTracks,
      totalTracks: exclusiveTracks.length
    };
  }
  
  const totalTarget = getDynamicTrackCount(genre, energy, mood);
  console.log(`[TrackOrchestrator] Target: ${totalTarget} tracks for ${genre} (intensity=${energy.toFixed(2)}, mood=${mood})`);

  const preferences = GENRE_LAYER_PREFERENCES[genre] ?? GENRE_LAYER_PREFERENCES.lofi;

  const detectedInstruments = detectInstrumentFromPrompt(prompt);
  const forcedIds = new Set(detectedInstruments.map(i => i.id));

  const allSections: ArrangementSection[] = ['intro', 'verse', 'chorus', 'bridge', 'outro'];

  const plannedTracks: TrackPlan[] = [];

  const addInstruments = (layer: InstrumentCategory, layerPref: string[], maxCount: number) => {
    const available = layerPref
      .map(id => getInstrumentById(id))
      .filter((i): i is InstrumentEntry => i !== undefined)
      .filter(i => !forcedIds.has(i.id) || detectedInstruments.some(d => d.id === i.id));

    const selected = pickDeterministic(available, `${seed}:${layer}`, maxCount);
    
    for (const instrument of selected) {
      if (plannedTracks.length >= totalTarget) break;
      const existingWithSameId = plannedTracks.some(t => t.instrumentId === instrument.instrumentId);
      if (existingWithSameId) continue;
      
      plannedTracks.push(createTrackPlan(instrument, allSections, `${seed}:${instrument.id}`));
    }
  };

  const rhythmCount = Math.min(6, Math.floor(3 + energy * 3));
  addInstruments('rhythm', preferences.rhythm, rhythmCount);

  const bassCount = Math.min(4, Math.floor(2 + energy * 2));
  addInstruments('bass', preferences.bass, bassCount);

  const harmonyCount = Math.min(6, Math.floor(3 + energy * 3));
  addInstruments('harmony', preferences.harmony, harmonyCount);

  const melodyCount = Math.min(2, Math.floor(2 + energy * 2));
  addInstruments('melody', preferences.melody, Math.min(melodyCount, 2));

  const melodyTracks = plannedTracks.filter(t => t.layer === 'melody' && t.sections.includes('chorus'));
  if (melodyTracks.length > 0) {
    const primary = melodyTracks[0];
    if (primary) {
      primary.isPrimaryMelody = true;
      primary.intensity = 1.0;
    }
    const PREFERRED_RESPONSE_TYPES: TrackType[] = ['guitar', 'flute', 'synth_lead', 'pluck'];
    let secondaryMarked = false;
    for (let i = 1; i < melodyTracks.length; i++) {
      const track = melodyTracks[i];
      if (track) {
        if (!secondaryMarked && (PREFERRED_RESPONSE_TYPES.includes(track.type) || i === 1)) {
          track.isSecondaryMelody = true;
          track.isPrimaryMelody = false;
          track.intensity = 0.6;
          secondaryMarked = true;
        } else {
          track.isPrimaryMelody = false;
          track.intensity = 0.4;
        }
      }
    }
  }

  const atmosphereCount = Math.min(4, Math.floor(2 + (1 - energy) * 2 + (mood === 'emotional' ? 1 : 0)));
  addInstruments('atmosphere', preferences.atmosphere, atmosphereCount);

  for (const detected of detectedInstruments) {
    if (plannedTracks.length >= totalTarget) break;
    if (!plannedTracks.some(t => t.type === detected.trackType)) {
      plannedTracks.push(createTrackPlan(detected, allSections, `${seed}:forced:${detected.id}`));
    }
  }

  plannedTracks.sort((a, b) => {
    const layerOrder: Record<InstrumentCategory, number> = {
      rhythm: 0,
      bass: 1,
      harmony: 2,
      melody: 3,
      atmosphere: 4
    };
    return layerOrder[a.layer] - layerOrder[b.layer];
  });

  console.log(`[TrackOrchestrator] Generated ${plannedTracks.length} tracks:`);
  for (const track of plannedTracks) {
    const primaryFlag = track.isPrimaryMelody ? ' [PRIMARY MELODY]' : '';
    const secondaryFlag = track.isSecondaryMelody ? ' [SECONDARY MELODY]' : '';
    console.log(`  - ${track.name} (${track.type}) [${track.layer}] sections=${track.sections.join(',')}${primaryFlag}${secondaryFlag}`);
  }

  return {
    tracks: plannedTracks,
    totalTracks: plannedTracks.length
  };
}

export function orchestrateTracksForPrompt(
  genre: MusicStyle,
  prompt: string,
  mood: 'chill' | 'focused' | 'emotional' | 'energetic' = 'focused'
): { tracks: TrackPlan[]; totalTracks: number } {
  let energy = 0.5;
  
  if (mood === 'energetic') energy = 0.85;
  else if (mood === 'emotional') energy = 0.6;
  else if (mood === 'chill') energy = 0.4;
  else energy = 0.55;

  if (prompt.toLowerCase().includes('cinematic') || prompt.toLowerCase().includes('epic')) {
    energy = Math.max(energy, 0.75);
  }
  if (prompt.toLowerCase().includes('intense') || prompt.toLowerCase().includes('energetic')) {
    energy = Math.max(energy, 0.85);
  }
  if (prompt.toLowerCase().includes('soft') || prompt.toLowerCase().includes('gentle') || prompt.toLowerCase().includes('ambient')) {
    energy = Math.min(energy, 0.45);
  }

  return orchestrateTracks({
    genre,
    mood,
    energy,
    prompt,
    seed: `${genre}:${prompt.slice(0, 20)}:${Date.now()}`
  });
}

export function getDefaultTrackPlanForGenre(genre: MusicStyle): TrackPlan[] {
  return orchestrateTracks({
    genre,
    mood: 'focused',
    energy: 0.65,
    seed: `default:${genre}`
  }).tracks;
}
