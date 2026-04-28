/**
 * trackOrchestrator.ts
 *
 * Converts genre + mood into a full instrument plan with 3-4 tracks.
 * Provides minimal, intent-driven orchestration with proper instrument roles.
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
import { extractIntent, type TrackIntent } from './intentExtractor';

const MAX_TRACKS = 4;

const TRACK_WEIGHTS: Record<string, number> = {
  lead: 1.0,
  bass: 0.6,
  drums: 0.5,
  harmony: 0.4,
  support: 0.3,
  atmosphere: 0.2
};

const CORE_ROLE_INSTRUMENTS: Record<string, string[]> = {
  drums: ['lofi_drums', 'boom_bap_drums', 'drums', 'trap_drums', 'house_drums', 'jazz_drums', 'percussion'],
  bass: ['warm_bass', 'sub_bass', 'bass', 'upright_bass'],
  lead: ['rhodes', 'piano', 'bell_lead', 'soft_lead']
};

const GENRE_LEAD_DEFAULTS: Record<MusicStyle, string> = {
  lofi: 'rhodes',
  hiphop: 'bell_lead',
  cinematic: 'piano',
  edm: 'lead_synth',
  jazz: 'piano',
  rock: 'electric_guitar',
  ambient: 'soft_lead',
  bollywood: 'piano',
  punjabi: 'piano',
  world: 'piano'
};

const LEAD_ALIAS_MAP: Record<string, string> = {
  piano: 'rhodes',
  keyboards: 'rhodes',
  keys: 'rhodes',
  rhodes: 'rhodes',
  electricpiano: 'rhodes',
  organ: 'piano',
  synth: 'lead_synth',
  synths: 'lead_synth',
  guitar: 'acoustic_guitar'
};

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
  intent?: TrackIntent;
}

const GENRE_LAYER_PREFERENCES: Record<MusicStyle, {
  rhythm: string[];
  bass: string[];
  harmony: string[];
  melody: string[];
  atmosphere: string[];
}> = {
  bollywood: {
    rhythm: ['drums', 'tabla', 'dholak', 'kick', 'snare', 'hihat', 'shaker', 'percussion', 'mridangam', 'ghatam'],
    bass: ['bass', 'sub_bass', 'warm_bass', 'upright_bass'],
    harmony: ['piano', 'harmonium', 'strings', 'cinematic_strings', 'pads', 'guitar', 'acoustic_guitar', 'electric_guitar'],
    melody: ['sitar', 'violin', 'flute', 'bansuri', 'shehnai', 'santoor', 'viola', 'cello'],
    atmosphere: ['tanpura', 'ambient_pad', 'dark_pad', 'sitar', 'shehnai', 'space_drone']
  },
  punjabi: {
    rhythm: ['drums', 'dholak', 'kick', 'snare', 'hihat', 'percussion'],
    bass: ['bass', 'sub_bass', 'warm_bass'],
    harmony: ['harmonium', 'piano', 'strings', 'guitar', 'acoustic_guitar'],
    melody: ['bansuri', 'sitar', 'violin', 'flute'],
    atmosphere: ['tanpura', 'ambient_pad', 'space_drone']
  },
  cinematic: {
    rhythm: ['drums', 'cinematic_drums', 'kick', 'snare', 'hihat', 'perc', 'taiko', 'taikos'],
    bass: ['bass', 'sub_bass', 'upright_bass', 'low_strings'],
    harmony: ['piano', 'strings', 'cinematic_strings', 'pads', 'brass', 'horn', 'choir'],
    melody: ['violin', 'viola', 'cello', 'lead_synth', 'flute', 'brass', 'trumpet'],
    atmosphere: ['ambient_pad', 'dark_pad', 'fx_riser', 'impact', 'space_drone', 'wind_texture']
  },
  lofi: {
    rhythm: ['lofi_drums', 'boom_bap_drums', 'kick', 'snare', 'hihat', 'shaker', 'vinyl_noise'],
    bass: ['warm_bass', 'lofi_sub_bass', 'sub_bass', 'upright_bass'],
    harmony: ['rhodes', 'piano', 'pads', 'guitar', 'lofi_guitar', 'acoustic_guitar', 'felt_piano', 'detuned_piano'],
    melody: ['bell_lead', 'flute', 'bell', 'soft_lead'],
    atmosphere: ['ambient_pad', 'ambient_haze', 'rain_ambience', 'tape_hiss']
  },
  hiphop: {
    rhythm: ['boom_bap_drums', 'trap_drums', 'drums', 'kick', 'snare', 'hihat', 'clap', '808_drums'],
    bass: ['sub_bass', '808_bass', 'warm_bass', 'slide_bass', 'distorted_sub'],
    harmony: ['piano', 'rhodes', 'pads', 'vintage_pad', 'dark_trap_pad', 'hiphop_keys'],
    melody: ['lead_synth', 'trap_lead', 'bell_lead', 'square_lead', 'plucky_lead'],
    atmosphere: ['ambient_pad', 'motion_pad', 'space_drone']
  },
  edm: {
    rhythm: ['house_drums', 'big_room_kit', 'drums', 'kick', 'snare', 'hihat'],
    bass: ['sub_bass', 'synth_bass', 'future_bass', 'saw_bass', 'reese_bass', 'distorted_sub'],
    harmony: ['pads', 'sidechain_pad', 'analog_pad', 'vintage_pad', 'dark_pad'],
    melody: ['lead_synth', 'supersaw', 'trap_lead', 'festival_lead', 'plucky_lead', 'square_lead'],
    atmosphere: ['fx_riser', 'impact', 'riser', 'reverse_hit', 'space_pad']
  },
  jazz: {
    rhythm: ['jazz_drums', 'jazz_brush_kit', 'drums', 'kick', 'snare', 'hihat', 'swing_kit'],
    bass: ['upright_bass', 'bass', 'warm_bass', 'finger_bass'],
    harmony: ['piano', 'grand_piano', 'jazz_piano', 'guitar', 'jazz_guitar', 'organ', 'rock_organ'],
    melody: ['saxophone', 'jazz_saxophone', 'trumpet', 'trombone', 'flute'],
    atmosphere: ['ambient_pad', 'ambient_haze', 'piano']
  },
  rock: {
    rhythm: ['rock_drums', 'rock_kit', 'drums', 'kick', 'snare', 'hihat'],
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
    rhythm: ['drums', 'tabla', 'dholak', 'djembe', 'udu', 'cajon', 'percussion', 'kick', 'snare', 'hihat', 'shaker'],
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

function getDynamicTrackCount(intent?: TrackIntent): number {
  if (!intent) {
    return MAX_TRACKS;
  }
  
  if (intent.isMinimal || intent.isSparse) {
    return 3;
  }
  
  if (intent.hasChillModifier || intent.mood === 'chill') {
    return 3;
  }
  
  if (intent.isSoft) {
    return 3;
  }
  
  return MAX_TRACKS;
}

function getSectionActivity(
  layer: InstrumentCategory,
  section: ArrangementSection,
  genre: MusicStyle
): { active: boolean; fadeIn?: ArrangementSection | undefined; fadeOut?: ArrangementSection | undefined } {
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

function selectCoreInstrument(role: 'drums' | 'bass' | 'lead', _genre: MusicStyle): InstrumentEntry | undefined {
  const roleList = CORE_ROLE_INSTRUMENTS[role];
  if (!roleList) return undefined;
  
  for (const id of roleList) {
    const inst = getInstrumentById(id);
    if (inst) return inst;
  }
  
  return undefined;
}

function validateCoreRoles(
  tracks: TrackPlan[],
  genre: MusicStyle,
  allSections: ArrangementSection[],
  seed: string
): TrackPlan[] {
  const drumList = CORE_ROLE_INSTRUMENTS.drums;
  const hasDrums = tracks.some(t => 
    t.layer === 'rhythm' && drumList?.includes(t.type)
  );
  const hasBass = tracks.some(t => t.layer === 'bass');
  const hasLeadOrHarmony = tracks.some(t => t.layer === 'melody' || t.layer === 'harmony');
  
  const result = [...tracks];
  
  if (!hasDrums) {
    const drums = selectCoreInstrument('drums', genre);
    if (drums && result.length < MAX_TRACKS) {
      result.push(createTrackPlan(drums, allSections, `${seed}:core:drums`));
      console.log(`[TrackOrchestrator] CORE VALIDATION: Added drums (${drums.displayName})`);
    }
  }
  
  if (!hasBass && result.length < MAX_TRACKS) {
    const bass = selectCoreInstrument('bass', genre);
    if (bass) {
      result.push(createTrackPlan(bass, allSections, `${seed}:core:bass`));
      console.log(`[TrackOrchestrator] CORE VALIDATION: Added bass (${bass.displayName})`);
    }
  }
  
  if (!hasLeadOrHarmony && result.length < MAX_TRACKS) {
    const leadId = GENRE_LEAD_DEFAULTS[genre] ?? 'rhodes';
    const lead = getInstrumentById(leadId);
    if (lead) {
      result.push(createTrackPlan(lead, allSections, `${seed}:core:lead`));
      console.log(`[TrackOrchestrator] CORE VALIDATION: Added lead (${lead.displayName})`);
    }
  }
  
  return result;
}

export function orchestrateTracks(config: OrchestrationConfig): { tracks: TrackPlan[]; totalTracks: number } {
  const { genre, mood, energy, prompt = '', seed = `${genre}:${Date.now()}`, instrumentMode, allowedInstruments, intent: providedIntent } = config;
  
  const intent = providedIntent ?? extractIntent(prompt);
  
  console.log('[orchestrateTracks] RECEIVED config:', {
    genre,
    mood,
    energy,
    instrumentMode,
    allowedInstrumentsLength: allowedInstruments?.length ?? 0,
    isExclusive: instrumentMode === 'exclusive',
    intentPrimaryInstrument: intent.primaryInstrument,
    intentMood: intent.mood,
    intentDensityModifier: intent.densityModifier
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
  
  const totalTarget = getDynamicTrackCount(intent);
  console.log(`[TrackOrchestrator] Target: ${totalTarget} tracks (INTENT-CONSTRAINED, mood=${intent.mood}, density=${intent.densityModifier})`);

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

  const useMinimal = intent.isMinimal || intent.isSparse || intent.hasChillModifier || intent.mood === 'chill';
  
  const rhythmCount = useMinimal ? 1 : 1;
  addInstruments('rhythm', preferences.rhythm, rhythmCount);

  const bassCount = useMinimal ? 1 : 1;
  addInstruments('bass', preferences.bass, bassCount);

  const harmonyCount = useMinimal ? 1 : Math.min(2, Math.floor(1 + energy * 2));
  addInstruments('harmony', preferences.harmony, harmonyCount);

  const melodyCount = useMinimal ? 0 : Math.min(1, Math.floor(energy));
  addInstruments('melody', preferences.melody, melodyCount);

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

  const atmosphereCount = useMinimal ? 0 : (intent.isSoft ? 0 : 1);
  addInstruments('atmosphere', preferences.atmosphere, atmosphereCount);

  for (const detected of detectedInstruments) {
    if (plannedTracks.length >= totalTarget) break;
    if (!plannedTracks.some(t => t.type === detected.trackType)) {
      plannedTracks.push(createTrackPlan(detected, allSections, `${seed}:forced:${detected.id}`));
    }
  }

  let processedTracks = [...plannedTracks];

  if (intent.primaryInstrument) {
    const mappedInstrument = LEAD_ALIAS_MAP[intent.primaryInstrument] ?? intent.primaryInstrument;
    const primaryInstr = getInstrumentById(mappedInstrument);
    if (primaryInstr && !processedTracks.some(t => t.type === primaryInstr.trackType)) {
      const primaryTrack = createTrackPlan(primaryInstr, allSections, `${seed}:primary:${primaryInstr.id}`);
      processedTracks = [primaryTrack, ...processedTracks].slice(0, totalTarget);
      console.log(`[TrackOrchestrator] Primary instrument added: ${primaryInstr.displayName} (mapped from ${intent.primaryInstrument})`);
    }
  }

  const seenLayers = new Set<InstrumentCategory>();
  const deduplicated: TrackPlan[] = [];
  for (const track of processedTracks) {
    if (seenLayers.has(track.layer)) {
      continue;
    }
    seenLayers.add(track.layer);
    deduplicated.push(track);
  }

  const drumTracks = deduplicated.filter(t => t.layer === 'rhythm');
  const nonDrumTracks = deduplicated.filter(t => t.layer !== 'rhythm');
  const firstDrum = drumTracks[0];
  const postMergeTracks: TrackPlan[] = drumTracks.length > 1 && firstDrum
    ? [...nonDrumTracks, firstDrum] 
    : deduplicated;

  let validatedTracks = validateCoreRoles(postMergeTracks, genre, allSections, seed);

  if (validatedTracks.length > MAX_TRACKS) {
    validatedTracks = validatedTracks.slice(0, MAX_TRACKS);
  }

  for (const track of validatedTracks) {
    track.density = track.density * intent.densityModifier;
    if (intent.hasChillModifier || intent.mood === 'chill') {
      track.intensity = track.intensity * 0.8;
    }
    if (intent.isSoft) {
      track.intensity = track.intensity * 0.7;
    }
  }

  validatedTracks.sort((a, b) => {
    const layerOrder: Record<InstrumentCategory, number> = {
      rhythm: 0,
      bass: 1,
      harmony: 2,
      melody: 3,
      atmosphere: 4
    };
    const aLayer = a.layer;
    const bLayer = b.layer;
    return layerOrder[aLayer] - layerOrder[bLayer];
  });

  console.log(`[TrackOrchestrator] Generated ${validatedTracks.length} tracks ( INTENT-CONSTRAINED ):`);
  for (const track of validatedTracks) {
    const primaryFlag = track.isPrimaryMelody ? ' [PRIMARY MELODY]' : '';
    const secondaryFlag = track.isSecondaryMelody ? ' [SECONDARY MELODY]' : '';
    console.log(`  - ${track.name} (${track.type}) [${track.layer}] density=${track.density.toFixed(2)}${primaryFlag}${secondaryFlag}`);
  }

  return {
    tracks: validatedTracks,
    totalTracks: validatedTracks.length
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