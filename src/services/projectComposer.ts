import { applyTrackInstrumentSelection, defaultInstrumentForTrackType, isAudioInstrumentId } from '../common/audio';
import { isSitarTrack, promptMentionsSitar, stampSitarIdentity } from '../music/generators/sitar';
import {
  isAcousticGuitarTrack,
  stampAcousticGuitarIdentity,
} from '../music/generators/acousticGuitar';
import { isInstrumentId } from '../audio/instruments/instrumentRegistry';
import { defaultDrumKitForGenre } from '../music/instrumentRegistry';
import { shiftClipNotes, syncClipFields } from '../common/clips';
import { arrangementFromUnknown, ensureProjectArrangement, getClipLength } from '../common/project';
import { cleanupProjectTracks, getTrackClips, setTrackClips, syncProjectTracks } from '../common/tracks';
import type { ArrangementSection, AudioInstrumentId, JsonValue, MusicAction, MusicProject, MusicStyle, Section, Track, TrackMidiData, TrackType } from '../common/types';
import { throwIfAborted } from './aiJob';
import { applyMidiPatchWithStats, ensureArrangement, generateAddedInstrumentClips, generateMidiPatch, generateProjectMidi } from './midiGenerator';
import { polishGeneratedProject } from './mixBrain/polish';
import {
  LAUNCH_GENERATION_BASELINE,
  launchTrackRole,
  remapLaunchOrchestrationTrack,
} from './launchGenerationBaseline';
import {
  hydrateProjectFromStudioLibrary,
  type StudioLibraryHydrationInput
} from '../musicLibrary/hydrateFromStudioLibrary';
import {
  contextualEditError,
  resolveEditSectionsFromParameters,
  resolveMusicalEditContext,
  toContextualGenerationInput,
  validateContextualEdit,
  validateEditScope,
  type ContextualGenerationInput,
} from './musicalEditContext';
import { constrainTrackNotesToBarRange,
  hasRelationalReference,
  noteInBarRange,
  partitionNotesByBarRange,
  readAllowedBarRange,
  readStringList,
  resolveCurrentProjectTrack,
  resolveTrackAllocation,
  trackMatchesProtectRole,
  type BarRange,
} from './editPlan';
import { copilotTrace } from './copilotTrace';
import {
  applyMusicalTransforms,
  hasMusicalTransforms,
  parseMusicalTransformSpec,
} from './musicalTransforms';
import {
  humanizeLabel,
  inferTrackRole,
  normalizeTrackType,
  resolveTrackReferenceFromParameters,
  resolveTrackTarget,
} from '../musicEngine/trackReference';
import { coreStyleFor, createGenerationToken, pickStyleInstruments, type SelectedInstrument } from '../musicEngine/generationVariation';
import { applyGmCatalogToTrackPlans } from '../composition/instrumentSelector';
import { orchestrateTracks, type TrackPlan } from '../music/trackOrchestrator';
import { selectInstrumentsForSong, getInstrumentIds } from '../music/instrumentSelector';
import {
  buildOrchestrationDecision,
  isTextureFamilyTrack,
  toExplicitOrchestration,
} from '../music/orchestrationDecision';
import type { InstrumentId } from '../audio/instruments/instrumentRegistry';
import { projectHistory, snapshotCommand } from './projectHistory';
import { buildGenerationContext, type GenerationContext } from '../musicEngine/generationContext';
import { styleToGenreConfig } from '../musicEngine/genreEngine';
import type { OrchestrationBlueprint } from '../musicEngine/orchestrationEngine';

interface DrumPatternRecipe {
  kick?: number[];
  snare?: number[];
  hat?: number[];
  ghostSnare?: number[];
  swing?: number;
}

interface VelocityProfileRecipe {
  drums?: number[];
  chords?: number[];
  bass?: number[];
  texture?: number[];
}

interface SectionRecipe {
  durationBars?: number;
  intensity?: number;
  noteDensity?: number;
  drumComplexity?: number;
  velocityScale?: number;
  swing?: number;
}

interface GenerationRecipe {
  progression?: string[];
  chordStyle?: string;
  drumPattern?: DrumPatternRecipe;
  bassStyle?: string;
  padStyle?: string;
  melodyIdea?: string;
  velocityProfile?: VelocityProfileRecipe;
  sections?: Partial<Record<ArrangementSection, SectionRecipe>>;
  /** Harmonic rhythm hint from AI music plan (e.g. syncopated). */
  harmonyRhythmPattern?: string;
}

interface GenerationState {
  style: MusicStyle;
  mood: 'chill' | 'focused' | 'emotional' | 'energetic';
  harmonicStyle: 'standard' | 'jazzy';
  intensity: number;
  noteDensity: number;
  drumComplexity: number;
  registerHint: 'low' | 'mid' | 'high';
  recipe: GenerationRecipe;
}

interface PendingEditAction {
  type: 'add_instrument' | 'modify_section' | 'adjust_track';
  parameters: Record<string, unknown>;
}

export interface ApplyActionsOptions {
  historyLabel?: string;
  recordHistory?: boolean;
  /** User prompt for logging and instrument selection seed only. */
  userPrompt?: string;
  /** Resolved MIDI Core clips to place instead of synthesized notes. */
  studioLibrary?: StudioLibraryHydrationInput;
  signal?: AbortSignal;
}

interface TrackDirective {
  trackType: TrackType;
  intensity?: number;
  noteDensity?: number;
  drumComplexity?: number;
  harmonicStyle?: 'standard' | 'jazzy';
  registerHint?: 'low' | 'mid' | 'high';
  recipe: GenerationRecipe;
  originalName?: string;
}

const SECTION_NAMES: ArrangementSection[] = ['intro', 'verse', 'chorus', 'bridge', 'outro'];

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function cloneProject(project: MusicProject): MusicProject {
  return structuredClone(project);
}

const TRACK_TYPE_TO_INSTRUMENTS: Record<MusicStyle, Record<string, string[]>> = {
  bollywood: {
    drums: ['tabla'],
    percussion: ['dholak'],
    bass: ['harmonium'],
    piano: ['harmonium'],
    lead: ['sitar', 'bansuri'],
    strings: ['velvet_strings'],
    ambient: ['tanpura'],
    pads: ['ambient_pad'],
    guitar: ['acoustic_guitar'],
    fx: [],
    vocals: [],
    other: ['tabla']
  },
  lofi: {
    drums: ['lofi_drums'],
    percussion: ['lofi_drums'],
    bass: ['warm_bass'],
    piano: ['rhodes'],
    lead: ['bell_lead'],
    strings: [],
    ambient: ['ambient_haze'],
    pads: ['warm_pad'],
    guitar: ['lofi_guitar'],
    fx: [],
    vocals: [],
    other: ['lofi_drums']
  },
  hiphop: {
    drums: ['boom_bap_drums'],
    percussion: ['trap_drums'],
    bass: ['sub_bass'],
    piano: ['rhodes'],
    lead: ['trap_lead', 'bell_lead'],
    strings: [],
    ambient: ['motion_pad'],
    pads: ['motion_pad'],
    guitar: ['electric_guitar'],
    fx: [],
    vocals: [],
    other: ['boom_bap_drums']
  },
  edm: {
    drums: ['house_drums'],
    percussion: ['trap_drums'],
    bass: ['future_bass'],
    piano: ['analog_synth'],
    lead: ['supersaw', 'trap_lead'],
    strings: [],
    ambient: ['riser'],
    pads: ['sidechain_pad'],
    guitar: [],
    fx: ['riser'],
    vocals: [],
    other: ['house_drums']
  },
  cinematic: {
    drums: ['cinematic_drums'],
    percussion: ['cinematic_drums'],
    bass: ['upright_bass'],
    piano: ['grand_piano'],
    lead: ['cinematic_brass'],
    strings: ['cinematic_strings'],
    ambient: ['dark_pad'],
    pads: ['dark_pad'],
    guitar: ['electric_guitar'],
    fx: [],
    vocals: ['male_choir'],
    other: ['cinematic_drums']
  },
  jazz: {
    drums: ['jazz_drums'],
    percussion: ['jazz_drums'],
    bass: ['upright_bass'],
    piano: ['grand_piano'],
    lead: ['jazz_saxophone'],
    strings: ['chamber_strings'],
    ambient: ['ambient_haze'],
    pads: [],
    guitar: ['jazz_guitar'],
    fx: [],
    vocals: [],
    other: ['jazz_drums']
  },
  rock: {
    drums: ['rock_drums'],
    percussion: ['rock_drums'],
    bass: ['electric_guitar'],
    piano: ['grand_piano'],
    lead: ['electric_guitar'],
    strings: ['cinematic_brass'],
    ambient: [],
    pads: [],
    guitar: ['electric_guitar'],
    fx: [],
    vocals: [],
    other: ['rock_drums']
  },
  ambient: {
    drums: [],
    percussion: [],
    bass: ['warm_bass'],
    piano: ['grand_piano'],
    lead: ['bansuri'],
    strings: ['cinematic_strings'],
    ambient: ['evolving_pad'],
    pads: ['glass_pad'],
    guitar: ['acoustic_guitar'],
    fx: ['space_drone'],
    vocals: [],
    other: ['glass_pad']
  },
  world: {
    drums: ['dholak'],
    percussion: ['dholak'],
    bass: ['upright_bass'],
    piano: ['harmonium'],
    lead: ['bansuri'],
    strings: ['velvet_strings'],
    ambient: ['ocean_waves'],
    pads: ['ambient_pad'],
    guitar: ['acoustic_guitar'],
    fx: [],
    vocals: [],
    other: ['dholak']
  }
};

let _lastSelectedInstruments: ReturnType<typeof selectInstrumentsForSong> | null = null;

function selectInstrumentsDynamic(style: MusicStyle, seed: string): ReturnType<typeof selectInstrumentsForSong> {
  if (_lastSelectedInstruments && _lastSelectedInstruments.genre === style && _lastSelectedInstruments.token === seed) {
    return _lastSelectedInstruments;
  }

  _lastSelectedInstruments = selectInstrumentsForSong(
    style,
    seed,
    /* includeLead */ style !== 'lofi' && style !== 'ambient',
    style === 'cinematic' || style === 'ambient' || style === 'lofi'
  );
  return _lastSelectedInstruments;
}

function convertTrackTypeToInstrument(trackType: string, style: MusicStyle, seed?: string): { instrument: string; name: string } {
  if (seed) {
    const selected = selectInstrumentsDynamic(style, seed);
    const ids = getInstrumentIds(selected);

    const categoryMap: Record<string, keyof typeof ids> = {
      drums: 'drums',
      bass: 'bass',
      piano: 'chords',
      pads: 'fx',
      guitar: 'chords',
      lead: 'lead',
      strings: 'chords',
      ambient: 'fx',
      fx: 'fx',
      percussion: 'drums'
    };

    const key = categoryMap[trackType];
    if (trackType === 'pads' && selected.fx) {
      return {
        instrument: selected.fx.instrumentId,
        name: humanizeLabel(selected.fx.instrumentId.replace(/_/g, ' '))
      };
    }
    if (key && ids[key] && trackType !== 'pads') {
      return {
        instrument: ids[key],
        name: humanizeLabel(ids[key].replace(/_/g, ' '))
      };
    }
  }

  const styleInstruments = TRACK_TYPE_TO_INSTRUMENTS[style] ?? TRACK_TYPE_TO_INSTRUMENTS.lofi;
  const instrumentList = styleInstruments[trackType] ?? styleInstruments.other ?? ['lofi_drums'];
  const instrument = instrumentList[0] ?? 'lofi_drums';
  return {
    instrument,
    name: humanizeLabel(instrument.replace(/_/g, ' '))
  };
}

export { humanizeLabel, inferTrackRole } from '../musicEngine/trackReference';

function normalizeStyle(value: unknown): MusicStyle {
  if (typeof value !== 'string') {
    return 'lofi';
  }

  const normalized = value.toLowerCase();
  if (normalized.includes('bollywood') || normalized.includes('desi') || normalized.includes('indian')) return 'bollywood';
  if (normalized.includes('edm') || normalized.includes('house') || normalized.includes('trance') || normalized.includes('electro') || normalized.includes('dubstep')) return 'edm';
  if (normalized.includes('jazz') || normalized.includes('swing') || normalized.includes('bebop')) return 'jazz';
  if (normalized.includes('rock') || normalized.includes('metal') || normalized.includes('punk') || normalized.includes('grunge')) return 'rock';
  if (normalized.includes('ambient') || normalized.includes('drone') || normalized.includes('space')) return 'ambient';
  if (normalized.includes('world') || normalized.includes('ethnic') || normalized.includes('folk') || normalized.includes('tribal')) return 'world';
  if (normalized.includes('cinematic') || normalized.includes('orchestra') || normalized.includes('score') || normalized.includes('epic')) return 'cinematic';
  if (normalized.includes('hip') || normalized.includes('trap') || normalized.includes('boom')) return 'hiphop';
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
  if (lowered.includes('chorus') || lowered.includes('hook') || lowered.includes('drop')) return 'chorus';
  if (lowered.includes('bridge')) return 'bridge';
  if (lowered.includes('outro')) return 'outro';
  return undefined;
}

function findArrangementSection(project: MusicProject, reference: unknown): Section | undefined {
  if (typeof reference !== 'string' || reference.trim().length === 0) {
    return undefined;
  }

  return project.arrangement.find((section) => section.id === reference)
    ?? project.arrangement.find((section) => section.type === normalizeSection(reference));
}

function shiftArrangementFrom(project: MusicProject, startIndex: number, deltaBars: number): void {
  if (deltaBars === 0) {
    return;
  }

  const startBarThreshold = project.arrangement[startIndex]?.startBar ?? Number.POSITIVE_INFINITY;

  for (let index = startIndex; index < project.arrangement.length; index += 1) {
    const section = project.arrangement[index];
    if (!section) {
      continue;
    }
    section.startBar += deltaBars;
  }

  project.tracks = project.tracks.map((track) => setTrackClips(track, getTrackClips(track).map((clip) => {
    if (clip.startBar < startBarThreshold) {
      return clip;
    }

    return syncClipFields({
      ...clip,
      startBar: clip.startBar + deltaBars,
      notes: shiftClipNotes(clip.notes, deltaBars)
    });
  })));
}

function insertSectionAfter(project: MusicProject, sourceSection: Section, nextSection: Section): void {
  const sourceIndex = project.arrangement.findIndex((section) => section.id === sourceSection.id);
  if (sourceIndex === -1) {
    return;
  }

  nextSection.startBar = sourceSection.startBar + sourceSection.length;
  shiftArrangementFrom(project, sourceIndex + 1, nextSection.length);
  project.arrangement.splice(sourceIndex + 1, 0, nextSection);
}

function duplicateSectionContent(project: MusicProject, sourceSection: Section, duplicateSection: Section): void {
  const deltaBars = duplicateSection.startBar - sourceSection.startBar;

  project.tracks = project.tracks.map((track) => {
    const duplicatedClips = getTrackClips(track)
      .filter((clip) => clip.sectionId === sourceSection.id)
      .map((clip) => syncClipFields({
        ...clip,
        id: crypto.randomUUID(),
        sectionId: duplicateSection.id,
        section: duplicateSection.type,
        startBar: clip.startBar + deltaBars,
        notes: shiftClipNotes(clip.notes, deltaBars),
        updatedAt: new Date().toISOString()
      }));

    return duplicatedClips.length > 0
      ? setTrackClips(track, [...getTrackClips(track), ...duplicatedClips].sort((a, b) => a.startBar - b.startBar))
      : track;
  });
}

function trackMatchesType(existing: TrackType, requested: TrackType): boolean {
  if (existing === requested) {
    return true;
  }

  if (requested === 'pads' && existing === 'synth') {
    return true;
  }

  if (requested === 'lead' && existing === 'vocals') {
    return true;
  }

  return false;
}

function normalizeRegister(value: unknown, fallback: 'low' | 'mid' | 'high'): 'low' | 'mid' | 'high' {
  return value === 'low' || value === 'mid' || value === 'high' ? value : fallback;
}

function normalizeNumber(value: unknown, fallback: number, min = 0.1, max = 1): number {
  return typeof value === 'number' && Number.isFinite(value) ? clamp(value, min, max) : fallback;
}

function normalizeStringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }

  const entries = value.filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0);
  return entries.length > 0 ? entries : undefined;
}

function normalizeNumberArray(value: unknown): number[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }

  const entries = value.filter((entry): entry is number => typeof entry === 'number' && Number.isFinite(entry));
  return entries.length > 0 ? entries : undefined;
}

function normalizeDrumPattern(value: unknown): DrumPatternRecipe | undefined {
  if (typeof value !== 'object' || value === null) {
    return undefined;
  }

  const pattern = value as Record<string, unknown>;
  const kick = normalizeNumberArray(pattern.kick);
  const snare = normalizeNumberArray(pattern.snare);
  const hat = normalizeNumberArray(pattern.hat);
  const ghostSnare = normalizeNumberArray(pattern.ghostSnare);

  const nextPattern: DrumPatternRecipe = {
    ...(kick ? { kick } : {}),
    ...(snare ? { snare } : {}),
    ...(hat ? { hat } : {}),
    ...(ghostSnare ? { ghostSnare } : {}),
    ...(typeof pattern.swing === 'number' ? { swing: pattern.swing } : {})
  };

  return Object.keys(nextPattern).length > 0 ? nextPattern : undefined;
}

function velocityProfileFromArray(values: number[], trackType?: TrackType): VelocityProfileRecipe {
  if (trackType === 'drums' || trackType === 'percussion') {
    return { drums: values };
  }

  if (trackType === 'bass') {
    return { bass: values };
  }

  if (trackType === 'piano' || trackType === 'pads' || trackType === 'synth' || trackType === 'guitar') {
    return { chords: values };
  }

  return { texture: values };
}

function normalizeVelocityProfile(value: unknown, trackType?: TrackType): VelocityProfileRecipe | undefined {
  const arrayValues = normalizeNumberArray(value);

  if (arrayValues) {
    return velocityProfileFromArray(arrayValues, trackType);
  }

  if (typeof value !== 'object' || value === null) {
    return undefined;
  }

  const profile = value as Record<string, unknown>;
  const drums = normalizeNumberArray(profile.drums);
  const chords = normalizeNumberArray(profile.chords);
  const bass = normalizeNumberArray(profile.bass);
  const texture = normalizeNumberArray(profile.texture);

  const nextProfile: VelocityProfileRecipe = {
    ...(drums ? { drums } : {}),
    ...(chords ? { chords } : {}),
    ...(bass ? { bass } : {}),
    ...(texture ? { texture } : {})
  };

  return Object.keys(nextProfile).length > 0 ? nextProfile : undefined;
}

function normalizeSections(value: unknown): Partial<Record<ArrangementSection, SectionRecipe>> | undefined {
  if (typeof value !== 'object' || value === null) {
    return undefined;
  }

  const source = value as Record<string, unknown>;
  const nextSections: Partial<Record<ArrangementSection, SectionRecipe>> = {};

  for (const sectionName of SECTION_NAMES) {
    const raw = source[sectionName];

    if (typeof raw !== 'object' || raw === null) {
      continue;
    }

    const section = raw as Record<string, unknown>;
    const recipe: SectionRecipe = {
      ...(typeof section.durationBars === 'number' ? { durationBars: Math.max(2, Math.round(section.durationBars)) } : {}),
      ...(typeof section.intensity === 'number' ? { intensity: clamp(section.intensity, 0.1, 1) } : {}),
      ...(typeof section.noteDensity === 'number' ? { noteDensity: clamp(section.noteDensity, 0.1, 1) } : {}),
      ...(typeof section.drumComplexity === 'number' ? { drumComplexity: clamp(section.drumComplexity, 0.1, 1) } : {}),
      ...(typeof section.velocityScale === 'number' ? { velocityScale: clamp(section.velocityScale, 0.2, 1.4) } : {}),
      ...(typeof section.swing === 'number' ? { swing: clamp(section.swing, 0, 0.35) } : {})
    };

    if (Object.keys(recipe).length > 0) {
      nextSections[sectionName] = recipe;
    }
  }

  return Object.keys(nextSections).length > 0 ? nextSections : undefined;
}

function mergeRecipe(base: GenerationRecipe, patch: GenerationRecipe): GenerationRecipe {
  const mergedSections =
    base.sections || patch.sections
      ? Object.fromEntries(
        SECTION_NAMES
          .map((section) => [section, { ...(base.sections?.[section] ?? {}), ...(patch.sections?.[section] ?? {}) }] as const)
          .filter(([, value]) => Object.keys(value as object).length > 0)
      ) as Partial<Record<ArrangementSection, SectionRecipe>>
      : undefined;

  return {
    ...base,
    ...patch,
    ...(base.drumPattern || patch.drumPattern
      ? { drumPattern: { ...(base.drumPattern ?? {}), ...(patch.drumPattern ?? {}) } }
      : {}),
    ...(base.velocityProfile || patch.velocityProfile
      ? { velocityProfile: { ...(base.velocityProfile ?? {}), ...(patch.velocityProfile ?? {}) } }
      : {}),
    ...(mergedSections ? { sections: mergedSections } : {})
  };
}

function normalizeRecipePatch(parameters: Record<string, unknown>, trackType?: TrackType): GenerationRecipe {
  const progression = normalizeStringArray(parameters.chordProgression) ?? normalizeStringArray(parameters.progression);
  const drumPattern = normalizeDrumPattern(parameters.drumPattern);
  const velocityProfile = normalizeVelocityProfile(parameters.velocityProfile, trackType);
  const sections = normalizeSections(parameters.sections);
  const rhythm =
    typeof parameters.harmonyRhythmPattern === 'string' && parameters.harmonyRhythmPattern.trim().length > 0
      ? parameters.harmonyRhythmPattern.trim()
      : undefined;

  return {
    ...(progression ? { progression } : {}),
    ...(rhythm ? { harmonyRhythmPattern: rhythm } : {}),
    ...(typeof parameters.chordStyle === 'string' && parameters.chordStyle.trim() ? { chordStyle: parameters.chordStyle } : {}),
    ...(typeof parameters.bassStyle === 'string' && parameters.bassStyle.trim() ? { bassStyle: parameters.bassStyle } : {}),
    ...(typeof parameters.padStyle === 'string' && parameters.padStyle.trim() ? { padStyle: parameters.padStyle } : {}),
    ...(typeof parameters.melodyIdea === 'string' && parameters.melodyIdea.trim() ? { melodyIdea: parameters.melodyIdea } : {}),
    ...(drumPattern ? { drumPattern } : {}),
    ...(velocityProfile ? { velocityProfile } : {}),
    ...(sections ? { sections } : {})
  };
}

function normalizeTrackDirectives(value: unknown): TrackDirective[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((entry) => {
    if (typeof entry === 'string') {
      const originalName = entry.trim();
      return [{
        trackType: normalizeTrackType(entry),
        registerHint: 'mid' as const,
        recipe: {},
        originalName
      }];
    }

    if (typeof entry !== 'object' || entry === null) {
      return [];
    }

    const directive = entry as Record<string, unknown>;
    const trackType = normalizeTrackType(directive.type ?? directive.trackType ?? directive.instrument);
    const originalName = typeof directive.name === 'string' ? directive.name : typeof directive.instrument === 'string' ? directive.instrument : undefined;

    return [{
      trackType,
      ...(typeof directive.intensity === 'number' ? { intensity: clamp(directive.intensity, 0.1, 1) } : {}),
      ...(typeof directive.noteDensity === 'number' ? { noteDensity: clamp(directive.noteDensity, 0.1, 1) } : {}),
      ...(typeof directive.drumComplexity === 'number' ? { drumComplexity: clamp(directive.drumComplexity, 0.1, 1) } : {}),
      ...(directive.harmonicStyle === 'jazzy' || directive.harmonicStyle === 'standard'
        ? { harmonicStyle: directive.harmonicStyle }
        : {}),
      registerHint: normalizeRegister(directive.register ?? directive.registerHint, 'mid'),
      recipe: normalizeRecipePatch(directive, trackType),
      ...(originalName ? { originalName } : {})
    }];
  });
}

function applyResolvedInstrumentHint(track: Track, hint: string | undefined): void {
  if (!hint) return;
  if (isAudioInstrumentId(hint)) {
    Object.assign(track, applyTrackInstrumentSelection(track, hint));
    return;
  }
  track.instrumentId = hint as AudioInstrumentId;
}

function substituteMelodyWithSitar(project: MusicProject): void {
  if (project.tracks.some((track) => isSitarTrack(track))) {
    return;
  }
  const melody = project.tracks.find((track) => track.isPrimaryMelody)
    ?? project.tracks.find((track) => track.type === 'lead' || track.type === 'synth_lead' || track.role === 'lead' || track.role === 'melody');
  if (melody) {
    Object.assign(melody, stampSitarIdentity(melody, 'Sitar'));
    return;
  }
  const style = (typeof project.metadata?.style === 'string' ? project.metadata.style : 'hiphop') as MusicStyle;
  const created = createDefaultTrack('sitar', style);
  created.name = 'Sitar';
  project.tracks = [...project.tracks, created];
}

function createDefaultTrack(type: TrackType = 'other', style: MusicStyle = 'lofi'): Track {
  const baseTemplate = coreStyleFor(style);

  const trackMap: Partial<Record<TrackType, Omit<Track, 'id' | 'clips' | 'userCreated'>>> = {
    drums: {
      name: style === 'cinematic' ? 'Percussion' : 'Drums',
      type: 'drums',
      color: '#ff7a59',
      volume: -3,
      pan: 0,
      muted: false,
      solo: false,
      midiData: { clips: [], template: baseTemplate, noteDensity: style === 'hiphop' ? 0.72 : 0.62, intensity: 0.78, drumComplexity: 0.64, registerHint: 'mid', mood: 'chill', harmonicStyle: 'standard' }
    },
    bass: {
      name: 'Bass',
      type: 'bass',
      color: '#58d5ff',
      volume: -4,
      pan: 0,
      muted: false,
      solo: false,
      midiData: { clips: [], template: baseTemplate, noteDensity: 0.52, intensity: 0.68, registerHint: 'low', mood: 'chill', harmonicStyle: 'standard' }
    },
    percussion: {
      name: 'Percussion',
      type: 'percussion',
      color: '#ff9b71',
      volume: -8,
      pan: 0.08,
      muted: false,
      solo: false,
      midiData: { clips: [], template: baseTemplate, noteDensity: 0.48, intensity: 0.62, drumComplexity: 0.58, registerHint: 'mid', mood: 'focused', harmonicStyle: 'standard' }
    },
    piano: {
      name: 'Piano',
      type: 'piano',
      color: '#ffd166',
      volume: -5,
      pan: -0.12,
      muted: false,
      solo: false,
      midiData: { clips: [], template: baseTemplate, noteDensity: 0.58, intensity: 0.74, registerHint: 'mid', mood: 'chill', harmonicStyle: 'standard' }
    },
    pads: {
      name: 'Pads',
      type: 'pads',
      color: '#b785ff',
      volume: -7,
      pan: 0.12,
      muted: false,
      solo: false,
      midiData: { clips: [], template: baseTemplate, noteDensity: 0.46, intensity: 0.66, registerHint: 'mid', mood: 'chill', harmonicStyle: 'standard' }
    },
    lead: {
      name: 'Lead',
      type: 'lead',
      color: '#ff9ecf',
      volume: -7,
      pan: 0.04,
      muted: false,
      solo: false,
      midiData: { clips: [], template: baseTemplate, noteDensity: 0.5, intensity: 0.76, registerHint: 'high', mood: 'energetic', harmonicStyle: 'standard' }
    },
    guitar: {
      name: 'Guitar',
      type: 'guitar',
      color: '#ffcf7d',
      volume: -7,
      pan: -0.18,
      muted: false,
      solo: false,
      midiData: { clips: [], template: baseTemplate, noteDensity: 0.52, intensity: 0.68, registerHint: 'mid', mood: 'focused', harmonicStyle: 'standard' }
    },
    acoustic_guitar: {
      name: 'Acoustic Guitar',
      type: 'acoustic_guitar',
      color: '#ffcf7d',
      volume: -7,
      pan: -0.14,
      muted: false,
      solo: false,
      midiData: { clips: [], template: baseTemplate, noteDensity: 0.52, intensity: 0.7, registerHint: 'mid', mood: 'focused', harmonicStyle: 'standard' }
    },
    electric_guitar: {
      name: 'Electric Guitar',
      type: 'electric_guitar',
      color: '#ffcf7d',
      volume: -7,
      pan: -0.14,
      muted: false,
      solo: false,
      midiData: { clips: [], template: baseTemplate, noteDensity: 0.56, intensity: 0.72, registerHint: 'mid', mood: 'energetic', harmonicStyle: 'standard' }
    },
    synth: {
      name: 'Synth',
      type: 'synth',
      color: '#b785ff',
      volume: -7,
      pan: 0.12,
      muted: false,
      solo: false,
      midiData: { clips: [], template: baseTemplate, noteDensity: 0.48, intensity: 0.7, registerHint: 'mid', mood: 'chill', harmonicStyle: 'standard' }
    },
    strings: {
      name: 'Strings',
      type: 'strings',
      color: '#7fe7c4',
      volume: -6,
      pan: 0.08,
      muted: false,
      solo: false,
      midiData: { clips: [], template: 'cinematic', noteDensity: 0.46, intensity: 0.76, registerHint: 'high', mood: 'emotional', harmonicStyle: 'standard' }
    },
    violin: {
      name: 'Violin',
      type: 'violin',
      color: '#7fe7c4',
      volume: -6,
      pan: 0.08,
      muted: false,
      solo: false,
      midiData: { clips: [], template: 'cinematic', noteDensity: 0.52, intensity: 0.82, registerHint: 'high', mood: 'emotional', harmonicStyle: 'standard' }
    },
    cello: {
      name: 'Cello',
      type: 'cello',
      color: '#7fe7c4',
      volume: -6,
      pan: -0.06,
      muted: false,
      solo: false,
      midiData: { clips: [], template: 'cinematic', noteDensity: 0.48, intensity: 0.8, registerHint: 'mid', mood: 'emotional', harmonicStyle: 'standard' }
    },
    organ: {
      name: 'Organ',
      type: 'organ',
      color: '#ffd166',
      volume: -5,
      pan: 0,
      muted: false,
      solo: false,
      midiData: { clips: [], template: baseTemplate, noteDensity: 0.58, intensity: 0.74, registerHint: 'mid', mood: 'focused', harmonicStyle: 'standard' }
    },
    pluck: {
      name: 'Pluck',
      type: 'pluck',
      color: '#ff9ecf',
      volume: -7,
      pan: 0.06,
      muted: false,
      solo: false,
      midiData: { clips: [], template: baseTemplate, noteDensity: 0.6, intensity: 0.8, registerHint: 'high', mood: 'focused', harmonicStyle: 'standard' }
    },
    ambient: {
      name: 'Ambient',
      type: 'ambient',
      color: '#62c8a7',
      volume: -11,
      pan: 0.16,
      muted: false,
      solo: false,
      midiData: { clips: [], template: baseTemplate, noteDensity: 0.24, intensity: 0.44, registerHint: 'high', mood: 'emotional', harmonicStyle: 'standard' }
    },
    vocals: {
      name: 'Vocals',
      type: 'vocals',
      color: '#ff9ecf',
      volume: -4,
      pan: 0,
      muted: false,
      solo: false,
      midiData: { clips: [], template: baseTemplate, noteDensity: 0.44, intensity: 0.66, registerHint: 'high', mood: 'emotional', harmonicStyle: 'standard' }
    },
    fx: {
      name: 'FX',
      type: 'fx',
      color: '#45d483',
      volume: -10,
      pan: 0.2,
      muted: false,
      solo: false,
      midiData: { clips: [], template: baseTemplate, noteDensity: 0.3, intensity: 0.5, registerHint: 'high', mood: 'focused', harmonicStyle: 'standard' }
    },
    sitar: {
      name: 'Sitar',
      type: 'sitar',
      role: 'lead',
      color: '#968772',
      volume: -9,
      pan: 0.1,
      muted: false,
      solo: false,
      gmProgram: 104,
      midiData: { clips: [], template: baseTemplate, noteDensity: 0.32, intensity: 0.62, registerHint: 'high', mood: 'chill', harmonicStyle: 'standard' }
    },
    other: {
      name: 'Track',
      type: 'other',
      color: '#9aa3b2',
      volume: -6,
      pan: 0,
      muted: false,
      solo: false,
      midiData: { clips: [], template: baseTemplate, noteDensity: 0.5, intensity: 0.6, registerHint: 'mid', mood: 'focused', harmonicStyle: 'standard' }
    }
  };

  const baseTrack = trackMap[type] ?? trackMap.other!;
  let instrumentId = defaultInstrumentForTrackType(type);
  if (type === 'drums' || type === 'percussion') {
    const kitId = defaultDrumKitForGenre(style).instrumentId;
    if (isInstrumentId(kitId)) {
      instrumentId = kitId;
    }
  }

  const created: Track = {
    id: crypto.randomUUID(),
    clips: [],
    instrumentId,
    ...baseTrack,
    type,
    userCreated: false,
    name: trackMap[type]?.name ?? (type.charAt(0).toUpperCase() + type.slice(1).replace('_', ' '))
  };
  if (type === 'sitar') {
    return stampSitarIdentity(created, created.name);
  }
  if (type === 'acoustic_guitar') {
    return stampAcousticGuitarIdentity(created, created.name);
  }
  return created;
}

function defaultCreateSections(project: MusicProject): Section[] {
  const verse = project.arrangement.find((section) => section.type === 'verse');
  const first = verse ?? project.arrangement[0];
  return first ? [first] : [];
}

function parametersWithDefaultSections(
  parameters: Record<string, unknown>,
  track: Track,
  project: MusicProject
): Record<string, unknown> {
  if (parameters.section || parameters.sections || parameters.sectionId) {
    return parameters;
  }
  const types = [...new Set(
    getTrackClips(track)
      .map((clip) => clip.section)
      .filter((section): section is ArrangementSection => Boolean(section))
  )];
  if (types.length === 1) {
    return { ...parameters, section: types[0] };
  }
  if (types.length > 1) {
    return { ...parameters, sections: types };
  }
  const fallback = project.arrangement[0]?.type;
  return fallback ? { ...parameters, section: fallback } : parameters;
}

function recordMutationScope(
  scope: {
    allowedTrackIds: string[];
    allowedSectionIds: string[];
    protectTrackIds: string[];
    protectRoles: string[];
    createdTrackIds: string[];
    editedTrackIds: string[];
    allowedBarRange?: BarRange;
  },
  parameters: Record<string, unknown>,
  trackId: string,
  sections: Section[],
  allocation: 'create' | 'modify'
): void {
  const extraAllowed = readStringList(parameters, 'allowedTrackIds');
  for (const id of extraAllowed) {
    if (!scope.allowedTrackIds.includes(id)) {
      scope.allowedTrackIds.push(id);
    }
  }
  if (!scope.allowedTrackIds.includes(trackId)) {
    scope.allowedTrackIds.push(trackId);
  }
  if (allocation === 'create' && !scope.createdTrackIds.includes(trackId)) {
    scope.createdTrackIds.push(trackId);
  }
  if (allocation === 'modify' && !scope.editedTrackIds.includes(trackId)) {
    scope.editedTrackIds.push(trackId);
  }
  for (const section of sections) {
    if (!scope.allowedSectionIds.includes(section.id)) {
      scope.allowedSectionIds.push(section.id);
    }
  }
  for (const id of readStringList(parameters, 'allowedSectionIds')) {
    if (!scope.allowedSectionIds.includes(id)) {
      scope.allowedSectionIds.push(id);
    }
  }
  for (const id of readStringList(parameters, 'protectTrackIds')) {
    if (!scope.protectTrackIds.includes(id)) {
      scope.protectTrackIds.push(id);
    }
  }
  for (const role of readStringList(parameters, 'protectRoles')) {
    if (!scope.protectRoles.includes(role)) {
      scope.protectRoles.push(role);
    }
  }
  const range = readAllowedBarRange(parameters);
  if (range && !scope.allowedBarRange) {
    scope.allowedBarRange = range;
  }
}

function nextUniqueTrackName(project: MusicProject, baseName: string): string {
  const used = new Set(project.tracks.map((track) => track.name.toLowerCase()));
  const trimmed = baseName.trim() || 'Track';
  if (!used.has(trimmed.toLowerCase())) {
    return trimmed;
  }
  let suffix = 2;
  while (used.has(`${trimmed} ${suffix}`.toLowerCase())) {
    suffix += 1;
  }
  return `${trimmed} ${suffix}`;
}

function ensureLaunchCoreTracks(
  project: MusicProject,
  projectState: GenerationState,
  targetTrackIds: Set<string>
): void {
  const add = (type: TrackType, name: string, instrumentId: string, role: Track['role'], extra?: Partial<Track>) => {
    const track = allocateNewInstrumentTrack(project, type, name, projectState.style);
    if (isAudioInstrumentId(instrumentId)) {
      Object.assign(track, applyTrackInstrumentSelection(track, instrumentId));
    }
    if (role) track.role = role;
    if (extra) Object.assign(track, extra);
    targetTrackIds.add(track.id);
    persistStateIntoTrack(track, stateFromTrack(track, projectState));
  };

  if (!project.tracks.some((track) => track.type === 'drums' || track.role === 'drums' || track.role === 'rhythm')) {
    add('drums', 'Drums', 'dustyDrums', 'drums');
  }
  if (!project.tracks.some((track) => track.type === 'bass' || track.type === 'synth_bass' || track.role === 'bass')) {
    add('bass', 'Bass', 'warmTapeBass', 'bass');
  }
  if (!project.tracks.some((track) => (
    track.role === 'harmony'
    || track.type === 'piano'
    || track.type === 'electric_piano'
    || track.type === 'organ'
    || track.type === 'guitar'
  ))) {
    add('piano', 'Chords', 'rhodes', 'harmony');
  }
  if (!project.tracks.some((track) => (
    track.role === 'texture'
    || track.type === 'pads'
    || track.type === 'ambient'
    || track.type === 'ambient_pad'
  ))) {
    add('pads', 'Warm Pad', 'warmPad', 'texture');
  }
  const plan = project.metadata?.musicPlan;
  const planTracks = plan && typeof plan === 'object' && Array.isArray((plan as { tracks?: unknown }).tracks)
    ? (plan as { tracks: Array<{ type?: string }> }).tracks
    : [];
  const planWantsMelody = planTracks.some((track) => track.type === 'melody' || track.type === 'lead');
  if (
    planWantsMelody
    && !project.tracks.some((track) => (
      track.role === 'lead'
      || track.role === 'melody'
      || track.type === 'lead'
      || track.isPrimaryMelody
    ))
  ) {
    add('lead', 'Melody', 'lofiBell', 'lead', { isPrimaryMelody: true });
  }
}

/** Contextual add only: always a new layer. Never call ensureTrack / createTrackWithName. */
function allocateNewInstrumentTrack(
  project: MusicProject,
  type: TrackType,
  name: string,
  style: MusicStyle
): Track {
  const baseTrack = createDefaultTrack(type, style);
  const newTrack: Track = {
    ...baseTrack,
    id: crypto.randomUUID(),
    name: nextUniqueTrackName(project, name),
    type,
    clips: [],
    userCreated: false,
    midiData: {
      ...baseTrack.midiData,
      clips: [],
    },
  };

  project.tracks = [...project.tracks, newTrack];
  return newTrack;
}

function createTrackWithName(
  project: MusicProject,
  type: TrackType,
  name: string,
  style: MusicStyle
): Track {
  const existingTrack = project.tracks.find((t) => t.name === name || t.type === type);
  if (existingTrack) {
    return existingTrack;
  }

  const baseTrack = createDefaultTrack(type, style);
  console.log('[TRACE:createTrackWithName] baseTrack.name:', baseTrack.name);
  
  const newTrack: Track = {
    ...baseTrack,
    id: crypto.randomUUID(),
    name: name,
    type: type,
    clips: [],
    userCreated: false
  };

  project.tracks = [...project.tracks, newTrack];
  
  console.log('[TRACE:createTrackWithName] Created track:', {
    name: newTrack.name,
    type: newTrack.type
  });

  return newTrack;
}

function recommendedTrackTypesForStyle(style: MusicStyle): TrackType[] {
  switch (style) {
    case 'cinematic':
      return ['percussion', 'strings', 'piano', 'vocals', 'pads', 'fx'];
    case 'rock':
      return ['drums', 'bass', 'guitar', 'lead', 'piano'];
    case 'jazz':
      return ['drums', 'bass', 'piano', 'guitar', 'lead'];
    case 'ambient':
      return ['pads', 'strings', 'lead', 'ambient', 'fx'];
    case 'world':
    case 'bollywood':
      return ['percussion', 'bass', 'strings', 'lead', 'piano'];
    case 'edm':
      return ['drums', 'bass', 'lead', 'pads', 'fx'];
    case 'hiphop':
      return ['drums', 'bass', 'piano', 'lead', 'pads', 'percussion'];
    case 'lofi':
    default:
      return ['drums', 'bass', 'piano', 'pads', 'guitar', 'ambient'];
  }
}

interface OrchestratedTrack {
  role?: string;
  name: string;
  trackType: TrackType;
  instrumentId: string;
  gmProgram?: number;
  noteRangeMin?: number;
  noteRangeMax?: number;
  isPrimaryMelody?: boolean;
  isSecondaryMelody?: boolean;
  activeIn?: string[];
}

export function orchestratedTracksFromMusicPlanDescriptors(
  descriptors: readonly { type: string; instrumentHint?: string; density?: number }[],
  genre: MusicStyle,
  seed: string
): OrchestratedTrack[] {
  const decision = buildOrchestrationDecision(
    {
      genre,
      mood: 'chill',
      structure: [{ section: 'verse', bars: 8 }, { section: 'chorus', bars: 8 }],
      tracks: descriptors.map((d) => ({
        type: d.type,
        ...(d.instrumentHint ? { instrumentHint: d.instrumentHint } : {}),
        ...(typeof d.density === 'number' ? { density: d.density } : {}),
      })),
    },
    seed,
  );
  return toExplicitOrchestration(decision);
}

function coerceExplicitOrchestration(value: unknown): OrchestratedTrack[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const out: OrchestratedTrack[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const o = item as Record<string, unknown>;
    const trackType = normalizeTrackType(o.trackType);
    const instrumentId = typeof o.instrumentId === 'string' ? o.instrumentId : '';
    const name = typeof o.name === 'string' ? o.name : humanizeLabel(trackType);
    if (!instrumentId) {
      continue;
    }
    const role = typeof o.role === 'string' ? o.role : undefined;
    if (
      role === 'padTexture'
      && isTextureFamilyTrack({ trackType, instrumentId, name })
      && out.some((existing) => existing.role === 'padTexture' && isTextureFamilyTrack(existing))
    ) {
      continue;
    }
    out.push({
      ...(role ? { role } : {}),
      trackType,
      instrumentId,
      name,
      ...(typeof o.gmProgram === 'number' ? { gmProgram: o.gmProgram } : {}),
      ...(typeof o.noteRangeMin === 'number' ? { noteRangeMin: o.noteRangeMin } : {}),
      ...(typeof o.noteRangeMax === 'number' ? { noteRangeMax: o.noteRangeMax } : {}),
      ...(o.isPrimaryMelody === true ? { isPrimaryMelody: true as const } : {}),
      ...(o.isSecondaryMelody === true ? { isSecondaryMelody: true as const } : {}),
      ...(Array.isArray(o.activeIn) ? { activeIn: o.activeIn.filter((s): s is string => typeof s === 'string') } : {})
    });
  }
  return out.length > 0 ? out : undefined;
}

function extractTrackTypesFromBlueprint(blueprint: OrchestrationBlueprint): TrackType[] {
  const idToType: Record<string, TrackType> = {
    // Rhythm → drums
    kick: 'drums',
    snare: 'drums',
    hihat: 'drums',
    clap: 'drums',
    percussion: 'drums',
    timpani: 'drums',
    // Bass
    bass: 'bass',
    sub_bass: 'sub_bass',
    synth_bass: 'synth_bass',
    upright_bass: 'bass',
    // Harmony
    piano: 'piano',
    electric_piano: 'electric_piano',
    organ: 'organ',
    guitar: 'guitar',
    acoustic_guitar: 'acoustic_guitar',
    electric_guitar: 'electric_guitar',
    strings: 'strings',
    brass: 'synth',
    synth: 'synth',
    pads: 'pads',
    choir_pad: 'pads',
    harmonium: 'organ',
    // Melody
    lead: 'lead',
    synth_lead: 'synth_lead',
    pluck: 'pluck',
    violin: 'violin',
    cello: 'cello',
    flute: 'flute',
    saxophone: 'lead',
    trumpet: 'lead',
    bansuri: 'bansuri',
    sitar: 'sitar',
    shehnai: 'bansuri',
    electric_guitar_lead: 'electric_guitar',
    // Texture
    ambient: 'ambient',
    ambient_pad: 'ambient_pad',
    tanpura: 'ambient',
    // FX
    fx: 'fx',
    riser: 'riser',
    impact: 'impact',
    reverse_hit: 'fx',
    noise: 'noise',
  };

  const seen = new Set<TrackType>();
  const result: TrackType[] = [];

  for (const section of blueprint.sections) {
    for (const track of section.tracks) {
      const mapped = idToType[track.instrumentId] ?? 'other';
      if (!seen.has(mapped)) {
        seen.add(mapped);
        result.push(mapped);
      }
    }
  }

  return result;
}

function supplementOrchestrationFromBlueprint(
  existing: OrchestratedTrack[],
  _blueprint: OrchestrationBlueprint | undefined,
  instrumentMode: string | undefined
): OrchestratedTrack[] {
  if (instrumentMode === 'exclusive') return existing;
  // MusicPlan / orchestrationPlan is authoritative. Do not inject extra bass/strings/pads.
  return existing;
}

function createOrchestratedTrackList(config: {
  genre: MusicStyle;
  mood: 'chill' | 'focused' | 'emotional' | 'energetic';
  intensity: number;
  prompt: string;
  tempo?: number;
  instrumentMode?: 'exclusive' | 'additive';
  allowedInstruments?: TrackType[];
  explicitOrchestration?: OrchestratedTrack[];
}): OrchestratedTrack[] {
  if (config.explicitOrchestration && config.explicitOrchestration.length > 0) {
    if (config.instrumentMode === 'exclusive' && config.allowedInstruments && config.allowedInstruments.length > 0) {
      const allowed = new Set(config.allowedInstruments);
      const narrowed = config.explicitOrchestration.filter((track) => allowed.has(track.trackType));
      return narrowed.length > 0 ? narrowed : config.explicitOrchestration;
    }
    return config.explicitOrchestration;
  }

  const seed = `${config.genre}:${Date.now()}:${Math.random().toString(36).slice(2)}`;
  
  console.log('[createOrchestratedTrackList] INPUT config:', {
    genre: config.genre,
    mood: config.mood,
    intensity: config.intensity,
    prompt: config.prompt,
    instrumentMode: config.instrumentMode,
    allowedInstruments: config.allowedInstruments,
    hasInstrumentMode: 'instrumentMode' in config,
    hasAllowedInstruments: 'allowedInstruments' in config
  });
  
  const orchestrationParams: Parameters<typeof orchestrateTracks>[0] = {
    genre: config.genre,
    mood: config.mood,
    energy: config.intensity,
    prompt: config.prompt,
    seed
  };
  
  if (config.instrumentMode !== undefined) {
    orchestrationParams.instrumentMode = config.instrumentMode;
  }
  if (config.allowedInstruments !== undefined) {
    orchestrationParams.allowedInstruments = config.allowedInstruments;
  }
  
  const orchestration = orchestrateTracks(orchestrationParams);

  const tempo =
    typeof config.tempo === 'number' && Number.isFinite(config.tempo) ? Math.round(config.tempo) : 120;

  const boundPlans: TrackPlan[] = applyGmCatalogToTrackPlans(
    orchestration.tracks,
    config.genre,
    config.mood,
    tempo
  );
  
  console.log('[TrackOrchestrator] Generated tracks:', boundPlans.length);
  for (const track of boundPlans) {
    console.log(`  - ${track.name} (type: ${track.type}, instrument: ${track.instrumentId}, gm: ${track.gmProgram ?? 'n/a'})`);
  }
  
  return boundPlans.map((t) => ({
    name: t.name,
    trackType: t.type,
    instrumentId: t.instrumentId,
    ...(typeof t.gmProgram === 'number' ? { gmProgram: t.gmProgram } : {}),
    noteRangeMin: t.midiRange[0],
    noteRangeMax: t.midiRange[1],
    ...(t.isPrimaryMelody ? { isPrimaryMelody: true } : {}),
    ...(t.isSecondaryMelody ? { isSecondaryMelody: true } : {})
  }));
}

interface InferredTrack {
  trackType: TrackType;
  instrumentName: string;
}

function inferCreateSongTrackTypes(
  project: MusicProject,
  parameters: Record<string, unknown>
): InferredTrack[] {
  console.log('[TRACE:inferCreateSongTrackTypes] START');
  console.log('[TRACE:inferCreateSongTrackTypes] parameters.tracks:', JSON.stringify(parameters.tracks));
  console.log('[TRACE:inferCreateSongTrackTypes] parameters.instruments:', JSON.stringify(parameters.instruments));
  
  const requestedStyle = normalizeStyle(parameters.genre ?? parameters.style ?? project.metadata.style);

  console.log('[TRACE:inferCreateSongTrackTypes] genre:', requestedStyle);

  const stringTracks = extractStringTracks(parameters.tracks);
  const stringInstruments = extractStringTracks(parameters.instruments);
  const objectTracks = [
    ...normalizeTrackDirectives(parameters.tracks),
    ...normalizeTrackDirectives(parameters.instruments)
  ];

  console.log('[TRACE:inferCreateSongTrackTypes] stringTracks:', stringTracks);
  console.log('[TRACE:inferCreateSongTrackTypes] stringInstruments:', stringInstruments);
  console.log('[TRACE:inferCreateSongTrackTypes] objectTracks:', objectTracks.length);
  for (const obj of objectTracks) {
    console.log('  object directive:', JSON.stringify(obj));
  }

  const inferred: InferredTrack[] = [];

  for (const track of stringTracks) {
    const { trackType, name } = inferTrackRole(track);
    console.log(`[TRACE:inferCreateSongTrackTypes] string track "${track}" -> type: ${trackType}, name: ${name}`);
    inferred.push({ trackType, instrumentName: name });
  }

  for (const track of stringInstruments) {
    const { trackType, name } = inferTrackRole(track);
    console.log(`[TRACE:inferCreateSongTrackTypes] string instrument "${track}" -> type: ${trackType}, name: ${name}`);
    if (!inferred.some(t => t.trackType === trackType && t.instrumentName === name)) {
      inferred.push({ trackType, instrumentName: name });
    }
  }

  for (const directive of objectTracks) {
    const directiveObj = directive as unknown as Record<string, unknown>;
    const instrumentStr = typeof directiveObj.instrument === 'string' 
      ? directiveObj.instrument 
      : typeof directiveObj.name === 'string' 
        ? directiveObj.name 
        : undefined;
    if (instrumentStr) {
      const { trackType, name } = inferTrackRole(instrumentStr);
      console.log(`[TRACE:inferCreateSongTrackTypes] Object directive instrument "${instrumentStr}" -> type: ${trackType}, name: ${name}`);
      if (!inferred.some(t => t.trackType === trackType && t.instrumentName === name)) {
        inferred.push({ trackType, instrumentName: name });
      }
    } else if (!inferred.some(t => t.trackType === directive.trackType)) {
      const converted = convertTrackTypeToInstrument(directive.trackType, requestedStyle);
      console.log(`[TRACE:inferCreateSongTrackTypes] Converting trackType "${directive.trackType}" to instrument "${converted.instrument}" for style "${requestedStyle}"`);
      const { trackType } = inferTrackRole(converted.instrument);
      if (!inferred.some(t => t.instrumentName === converted.name)) {
        inferred.push({ trackType, instrumentName: converted.name });
      }
    }
  }

  console.log('[TRACE:inferCreateSongTrackTypes] Final inferred:', inferred.length, 'tracks');
  if (inferred.length > 0) {
    for (const track of inferred) {
      console.log(`  - "${track.instrumentName}" (type=${track.trackType})`);
    }
    console.log('[TRACE:inferCreateSongTrackTypes] END - returning inferred tracks');
    return inferred;
  }

  console.log('[TRACE:inferCreateSongTrackTypes] No explicit tracks, falling back to implicit tracks');

  const impliedInferred = new Set<TrackType>();

  if (typeof parameters.drumPattern === 'object' && parameters.drumPattern !== null) {
    impliedInferred.add('drums');
  }
  if (typeof parameters.bassStyle === 'string') {
    impliedInferred.add('bass');
  }
  if (Array.isArray(parameters.progression) || Array.isArray(parameters.chordProgression) || typeof parameters.chordStyle === 'string') {
    impliedInferred.add('piano');
  }
  if (typeof parameters.padStyle === 'string') {
    impliedInferred.add('pads');
  }
  if (typeof parameters.melodyIdea === 'string') {
    impliedInferred.add('lead');
  }

  if (impliedInferred.size > 0) {
    return [...impliedInferred].map(t => ({ trackType: t, instrumentName: humanizeLabel(t) }));
  }

  const existingTrackTypes = [...new Set(project.tracks.map((track) => track.type))];

  if (existingTrackTypes.length > 0) {
    return existingTrackTypes.map(t => ({ trackType: t, instrumentName: humanizeLabel(t) }));
  }

  console.log('[TRACE:inferCreateSongTrackTypes] Using TrackOrchestrator for full orchestration');
  
  const mood = (parameters.mood as 'chill' | 'focused' | 'emotional' | 'energetic') ?? 'focused';
  const intensity = typeof parameters.intensity === 'number' ? parameters.intensity : 0.7;
  const prompt = typeof parameters.prompt === 'string' ? parameters.prompt : '';
  
  try {
    const orchestratedTracks = createOrchestratedTrackList({
      genre: requestedStyle,
      mood,
      intensity,
      prompt,
      ...(typeof parameters.bpm === 'number' ? { tempo: parameters.bpm } : {})
    });
    console.log('[TRACE:inferCreateSongTrackTypes] Orchestrator generated:', orchestratedTracks.length, 'tracks');
    
    if (orchestratedTracks.length > 0) {
      return orchestratedTracks.map((track: OrchestratedTrack) => ({
        trackType: track.trackType,
        instrumentName: track.name
      }));
    }
  } catch (error) {
    console.warn('[TRACE:inferCreateSongTrackTypes] Orchestrator failed, using fallback:', error);
  }
  
  return recommendedTrackTypesForStyle(requestedStyle).map(t => ({ trackType: t, instrumentName: humanizeLabel(t) }));
}

function extractStringTracks(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map(item => item.trim());
}

function findTrack(project: MusicProject, target: unknown): Track | undefined {
  if (target == null || target === '') {
    return undefined;
  }

  if (typeof target === 'string') {
    const raw = target.trim();
    const byId = project.tracks.find((track) => track.id === raw);
    if (byId) {
      copilotTrace('findTrack', { target: raw, status: 'resolved', id: byId.id, via: 'id' });
      return byId;
    }
    const byName = project.tracks.filter((track) => track.name.toLowerCase() === raw.toLowerCase());
    if (byName.length === 1) {
      copilotTrace('findTrack', { target: raw, status: 'resolved', id: byName[0]!.id, via: 'name' });
      return byName[0];
    }
    if (byName.length > 1) {
      return undefined;
    }
    if (['flute', 'brass', 'sax', 'saxophone'].includes(raw.toLowerCase())) {
      return undefined;
    }
    const resolved = resolveCurrentProjectTrack(project, raw);
    copilotTrace('findTrack', {
      target: raw,
      status: resolved.status,
      id: resolved.status === 'resolved' ? resolved.track.id : undefined,
      via: 'semantic',
    });
    return resolved.status === 'resolved' ? resolved.track : undefined;
  }

  const { trackType, displayName } = resolveTrackTarget(target);
  if (displayName) {
    const byName = resolveCurrentProjectTrack(project, displayName);
    if (byName.status === 'resolved') {
      return byName.track;
    }
  }

  const byType = resolveCurrentProjectTrack(project, trackType);
  return byType.status === 'resolved' ? byType.track : undefined;
}

function ensureTrack(
  project: MusicProject, 
  target: unknown, 
  style: MusicStyle,
  instrumentName?: string
): Track {
  const existing = findTrack(project, target);

  if (existing) {
    return existing;
  }

  const { trackType, displayName, instrumentHint } = resolveTrackTarget(target);
  const resolvedName = instrumentName ?? displayName ?? humanizeLabel(trackType);

  if (resolvedName) {
    const byName = project.tracks.find((t) => t.name.toLowerCase() === resolvedName.toLowerCase());
    if (byName) {
      return byName;
    }
  }

  const nextTrack = createTrackWithName(project, trackType, resolvedName, style);
  applyResolvedInstrumentHint(nextTrack, instrumentHint);
  if (trackType === 'sitar' || instrumentHint === 'sitar') {
    Object.assign(nextTrack, stampSitarIdentity(nextTrack, resolvedName || 'Sitar'));
  }
  if (trackType === 'acoustic_guitar' || instrumentHint === 'guitar_acoustic') {
    Object.assign(nextTrack, stampAcousticGuitarIdentity(nextTrack, resolvedName || 'Acoustic Guitar'));
  }
  return nextTrack;
}



function recipeFromTrackMidiData(midiData?: TrackMidiData): GenerationRecipe {
  return {
    ...(Array.isArray(midiData?.chordProgression) ? { progression: midiData.chordProgression } : {}),
    ...(typeof midiData?.harmonyRhythmPattern === 'string' ? { harmonyRhythmPattern: midiData.harmonyRhythmPattern } : {}),
    ...(typeof midiData?.chordStyle === 'string' ? { chordStyle: midiData.chordStyle } : {}),
    ...(typeof midiData?.bassStyle === 'string' ? { bassStyle: midiData.bassStyle } : {}),
    ...(typeof midiData?.padStyle === 'string' ? { padStyle: midiData.padStyle } : {}),
    ...(typeof midiData?.melodyIdea === 'string' ? { melodyIdea: midiData.melodyIdea } : {}),
    ...(midiData?.drumPattern && typeof midiData.drumPattern === 'object' ? { drumPattern: midiData.drumPattern as DrumPatternRecipe } : {}),
    ...(midiData?.velocityProfile && typeof midiData.velocityProfile === 'object' ? { velocityProfile: midiData.velocityProfile as VelocityProfileRecipe } : {}),
    ...(midiData?.sections && typeof midiData.sections === 'object' ? { sections: midiData.sections as Partial<Record<ArrangementSection, SectionRecipe>> } : {})
  };
}

function recipeFromProject(project: MusicProject): GenerationRecipe {
  return {
    ...(Array.isArray(project.metadata.chordProgression) ? { progression: project.metadata.chordProgression as string[] } : {}),
    ...(typeof project.metadata.chordStyle === 'string' ? { chordStyle: project.metadata.chordStyle } : {}),
    ...(typeof project.metadata.bassStyle === 'string' ? { bassStyle: project.metadata.bassStyle } : {}),
    ...(typeof project.metadata.padStyle === 'string' ? { padStyle: project.metadata.padStyle } : {}),
    ...(typeof project.metadata.melodyIdea === 'string' ? { melodyIdea: project.metadata.melodyIdea } : {}),
    ...(typeof project.metadata.harmonyRhythmPattern === 'string' ? { harmonyRhythmPattern: project.metadata.harmonyRhythmPattern } : {}),
    ...(project.metadata.drumPattern && typeof project.metadata.drumPattern === 'object' ? { drumPattern: project.metadata.drumPattern as DrumPatternRecipe } : {}),
    ...(project.metadata.velocityProfile && typeof project.metadata.velocityProfile === 'object' ? { velocityProfile: project.metadata.velocityProfile as VelocityProfileRecipe } : {}),
    ...(project.metadata.sections && typeof project.metadata.sections === 'object' ? { sections: project.metadata.sections as Partial<Record<ArrangementSection, SectionRecipe>> } : {})
  };
}

function stateFromProject(project: MusicProject): GenerationState {
  return {
    style: normalizeStyle(project.metadata.style),
    mood: normalizeMood(project.metadata.mood),
    harmonicStyle: project.metadata.harmonicStyle === 'jazzy' ? 'jazzy' : 'standard',
    intensity: normalizeNumber(project.metadata.intensity, 0.72),
    noteDensity: normalizeNumber(project.metadata.noteDensity, 0.58),
    drumComplexity: normalizeNumber(project.metadata.drumComplexity, 0.56),
    registerHint: normalizeRegister(project.metadata.registerHint, 'mid'),
    recipe: recipeFromProject(project)
  };
}

function stateFromTrack(track: Track, projectState: GenerationState): GenerationState {
  return {
    ...projectState,
    intensity: normalizeNumber(track.midiData?.intensity, projectState.intensity),
    noteDensity: normalizeNumber(track.midiData?.noteDensity, projectState.noteDensity),
    drumComplexity: normalizeNumber(track.midiData?.drumComplexity, projectState.drumComplexity),
    registerHint: normalizeRegister(track.midiData?.registerHint, projectState.registerHint),
    mood: normalizeMood(track.midiData?.mood ?? projectState.mood),
    harmonicStyle: track.midiData?.harmonicStyle === 'jazzy' ? 'jazzy' : projectState.harmonicStyle,
    recipe: mergeRecipe(projectState.recipe, recipeFromTrackMidiData(track.midiData))
  };
}

function applyActionToState(base: GenerationState, parameters: Record<string, unknown>, trackType?: TrackType): GenerationState {
  const recipePatch = normalizeRecipePatch(parameters, trackType);
  const requestedMood = parameters.mood ?? parameters.energy ?? parameters.feel;

  const state: GenerationState = {
    ...base,
    style: normalizeStyle(parameters.genre ?? parameters.style ?? base.style),
    mood: normalizeMood(requestedMood ?? base.mood),
    harmonicStyle:
      parameters.harmonicStyle === 'jazzy'
        ? 'jazzy'
        : parameters.harmonicStyle === 'standard'
          ? 'standard'
          : base.harmonicStyle,
    intensity: normalizeNumber(parameters.intensity, base.intensity),
    noteDensity: normalizeNumber(parameters.noteDensity, base.noteDensity),
    drumComplexity: normalizeNumber(parameters.drumComplexity, base.drumComplexity),
    registerHint: normalizeRegister(parameters.register ?? parameters.registerHint, base.registerHint),
    recipe: mergeRecipe(base.recipe, recipePatch)
  };

  if (trackType === 'drums' && parameters.intensity === undefined && typeof parameters.drumComplexity === 'number') {
    state.intensity = clamp(base.intensity + (state.drumComplexity - base.drumComplexity) * 0.35, 0.1, 1);
  }

  if (trackType === 'drums' && parameters.noteDensity === undefined && parameters.drumPattern) {
    state.noteDensity = clamp(base.noteDensity + 0.08, 0.1, 1);
  }

  return state;
}

function persistStateIntoTrack(track: Track, state: GenerationState): void {
  const prev = track.midiData;
  track.midiData = {
    clips: getTrackClips(track),
    template: coreStyleFor(state.style),
    noteDensity: state.noteDensity,
    intensity: state.intensity,
    drumComplexity: state.drumComplexity,
    registerHint: state.registerHint,
    mood: state.mood,
    harmonicStyle: state.harmonicStyle,
    ...(typeof track.gmProgram === 'number' ? { gmProgram: track.gmProgram } : {}),
    ...(typeof prev?.noteRangeMin === 'number' ? { noteRangeMin: prev.noteRangeMin } : {}),
    ...(typeof prev?.noteRangeMax === 'number' ? { noteRangeMax: prev.noteRangeMax } : {}),
    ...(typeof prev?.gmProgram === 'number' && track.gmProgram === undefined ? { gmProgram: prev.gmProgram } : {}),
    ...(prev?.orchestrationActiveIn && prev.orchestrationActiveIn.length > 0
      ? { orchestrationActiveIn: [...prev.orchestrationActiveIn] }
      : {}),
    ...(state.recipe.progression ? { chordProgression: state.recipe.progression } : {}),
    ...(state.recipe.drumPattern ? { drumPattern: state.recipe.drumPattern as JsonValue } : {}),
    ...(state.recipe.velocityProfile ? { velocityProfile: state.recipe.velocityProfile as JsonValue } : {}),
    ...(state.recipe.bassStyle ? { bassStyle: state.recipe.bassStyle } : {}),
    ...(state.recipe.padStyle ? { padStyle: state.recipe.padStyle } : {}),
    ...(state.recipe.chordStyle ? { chordStyle: state.recipe.chordStyle } : {}),
    ...(state.recipe.melodyIdea ? { melodyIdea: state.recipe.melodyIdea } : {}),
    ...(state.recipe.harmonyRhythmPattern ? { harmonyRhythmPattern: state.recipe.harmonyRhythmPattern } : {}),
    ...(state.recipe.sections ? { sections: state.recipe.sections as JsonValue } : {})
  };
  track.clips = track.midiData.clips;
}

function stateToMetadata(state: GenerationState): Record<string, JsonValue> {
  return {
    style: state.style,
    mood: state.mood,
    harmonicStyle: state.harmonicStyle,
    intensity: state.intensity,
    noteDensity: state.noteDensity,
    drumComplexity: state.drumComplexity,
    registerHint: state.registerHint,
    ...(state.recipe.progression ? { chordProgression: state.recipe.progression } : {}),
    ...(state.recipe.drumPattern ? { drumPattern: state.recipe.drumPattern as JsonValue } : {}),
    ...(state.recipe.velocityProfile ? { velocityProfile: state.recipe.velocityProfile as JsonValue } : {}),
    ...(state.recipe.bassStyle ? { bassStyle: state.recipe.bassStyle } : {}),
    ...(state.recipe.padStyle ? { padStyle: state.recipe.padStyle } : {}),
    ...(state.recipe.chordStyle ? { chordStyle: state.recipe.chordStyle } : {}),
    ...(state.recipe.melodyIdea ? { melodyIdea: state.recipe.melodyIdea } : {}),
    ...(state.recipe.harmonyRhythmPattern ? { harmonyRhythmPattern: state.recipe.harmonyRhythmPattern } : {}),
    ...(state.recipe.sections ? { sections: state.recipe.sections as JsonValue } : {})
  };
}

function applyTrackDirective(track: Track, projectState: GenerationState, directive: TrackDirective): void {
  const mergedState: GenerationState = {
    ...stateFromTrack(track, projectState),
    ...(typeof directive.intensity === 'number' ? { intensity: directive.intensity } : {}),
    ...(typeof directive.noteDensity === 'number' ? { noteDensity: directive.noteDensity } : {}),
    ...(typeof directive.drumComplexity === 'number' ? { drumComplexity: directive.drumComplexity } : {}),
    ...(directive.harmonicStyle ? { harmonicStyle: directive.harmonicStyle } : {}),
    ...(directive.registerHint ? { registerHint: directive.registerHint } : {}),
    recipe: mergeRecipe(stateFromTrack(track, projectState).recipe, directive.recipe)
  };

  persistStateIntoTrack(track, mergedState);
}

function noteCountForTrack(track?: Track): number {
  return track ? getTrackClips(track).reduce((total, clip) => total + clip.notes.length, 0) : 0;
}

function clearMidiForTracks(project: MusicProject, trackIds?: Set<string>): void {
  project.tracks = project.tracks.map((track) => {
    if (trackIds && !trackIds.has(track.id)) {
      return track;
    }

    return setTrackClips({
      ...track,
      midiData: {
        ...(track.midiData ?? { clips: [] }),
        clips: []
      }
    }, []);
  });
}

function actionRequiresRegeneration(actionType: MusicAction['type']): boolean {
  return (
    actionType === 'create_song' ||
    actionType === 'add_section' ||
    actionType === 'duplicate_section' ||
    actionType === 'extend_section' ||
    actionType === 'delete_section' ||
    actionType === 'change_tempo' ||
    actionType === 'change_key'
  );
}

function resolveEditSections(project: MusicProject, parameters: Record<string, unknown>): Section[] {
  if (typeof parameters.sectionId === 'string' && parameters.sectionId.trim().length > 0) {
    const byId = project.arrangement.find((section) => section.id === parameters.sectionId);
    return byId ? [byId] : [];
  }

  if (Array.isArray(parameters.sections)) {
    const sectionTypes = parameters.sections
      .map((section) => normalizeSection(section))
      .filter((section): section is ArrangementSection => Boolean(section));

    if (sectionTypes.length > 0) {
      const matched = project.arrangement.filter((section) => sectionTypes.includes(section.type));
      return matched.length > 0 ? matched : [...project.arrangement];
    }
  }

  const sectionType = normalizeSection(parameters.section ?? parameters.target);
  if (sectionType) {
    return project.arrangement.filter((section) => section.type === sectionType);
  }

  return [...project.arrangement];
}

function resolveDropAction(parameters: Record<string, unknown>): boolean {
  if (parameters.drop === true) {
    return true;
  }

  if (typeof parameters.changes === 'object' && parameters.changes !== null) {
    const nested = parameters.changes as Record<string, unknown>;
    return nested.drop === true;
  }

  return false;
}

function shouldCreateClipForEdit(actionType: PendingEditAction['type'], parameters: Record<string, unknown>): boolean {
  return actionType === 'add_instrument' || resolveDropAction(parameters);
}

function resolveTrackProgression(track: Track, project: MusicProject, projectState: GenerationState): string[] {
  if (Array.isArray(track.midiData?.chordProgression) && track.midiData.chordProgression.length > 0) {
    return track.midiData.chordProgression;
  }

  if (Array.isArray(project.metadata.chordProgression) && project.metadata.chordProgression.length > 0) {
    return project.metadata.chordProgression as string[];
  }

  return projectState.recipe.progression ?? [];
}

function resolveEditTracks(
  project: MusicProject,
  edit: PendingEditAction,
  projectState: GenerationState
): Track[] {
  void projectState;
  const parameters = edit.parameters;
  const trackRef = parameters.trackType ?? parameters.trackName ?? parameters.instrument;

  let tracks: Track[] = [];
  if (resolveDropAction(parameters)) {
    tracks = project.tracks.filter((track) => (
      track.type === 'drums' ||
      track.type === 'percussion' ||
      track.type === 'bass' ||
      track.type === 'sub_bass' ||
      track.type === 'synth_bass'
    ));
  } else if (trackRef !== undefined) {
    if (edit.type === 'add_instrument' || edit.type === 'adjust_track') {
      const namedTarget = edit.type === 'adjust_track'
        ? (parameters.trackName ?? parameters.trackType ?? parameters.instrument)
        : trackRef;
      const existing = findTrack(project, namedTarget);
      tracks = existing ? [existing] : [];
    } else {
      const track = findTrack(project, trackRef);
      tracks = track ? [track] : [];
    }
  } else {
    const targetSections = resolveEditSections(project, parameters);
    if (targetSections.length === 0) {
      return [];
    }
    const targetSectionIds = new Set(targetSections.map((section) => section.id));
    tracks = project.tracks.filter((track) =>
      getTrackClips(track).some((clip) => !clip.sectionId || targetSectionIds.has(clip.sectionId))
    );
  }

  const allowedIds = readStringList(parameters, 'allowedTrackIds');
  if (allowedIds.length > 0) {
    const allowed = new Set(allowedIds);
    tracks = tracks.filter((track) => allowed.has(track.id));
  }

  const protectIds = new Set(readStringList(parameters, 'protectTrackIds'));
  const protectRoles = readStringList(parameters, 'protectRoles');
  return tracks.filter((track) =>
    !protectIds.has(track.id)
    && !protectRoles.some((role) => trackMatchesProtectRole(track, role))
  );
}

function findClipForSection(track: Track, section: Section) {
  return getTrackClips(track).find((clip) => (
    clip.sectionId === section.id ||
    (clip.section === section.type && clip.startBar === section.startBar)
  ));
}

function clipOverlapsBarRange(
  clip: { startBar: number; length?: number; lengthBars?: number },
  range: BarRange
): boolean {
  const length = Math.max(1, clip.length ?? clip.lengthBars ?? 1);
  const clipEnd = clip.startBar + length;
  return clip.startBar < range.endBar && clipEnd > range.startBar;
}

function applyPendingEdits(
  project: MusicProject,
  pendingEdits: PendingEditAction[],
  projectState: GenerationState,
  patchBaselines: Map<string, { intensity?: number; noteDensity?: number }>
): MusicProject {
  if (pendingEdits.length === 0) {
    return project;
  }

  const nextProject = cloneProject(project);
  const originalTracks = new Map(project.tracks.map((track) => [track.id, track]));

  pendingEdits.forEach((edit) => {
    const targetSections = resolveEditSections(nextProject, edit.parameters);
    const targetTracks = resolveEditTracks(nextProject, edit, projectState);
    const range = readAllowedBarRange(edit.parameters);

    targetTracks.forEach((track) => {
      let nextClips = [...getTrackClips(track)];

      targetSections.forEach((section) => {
        const existingClip = nextClips.find((clip) => (
          clip.sectionId === section.id ||
          (clip.section === section.type && clip.startBar === section.startBar)
        ));

        if (!existingClip && !shouldCreateClipForEdit(edit.type, edit.parameters)) {
          return;
        }

        const clipStartBar = existingClip?.startBar ?? section.startBar;
        if (range && existingClip && !clipOverlapsBarRange(existingClip, range)) {
          return;
        }

        const existingNotes = existingClip?.notes ?? [];
        const notesForPatch = range
          ? partitionNotesByBarRange(existingNotes, clipStartBar, range).inside
          : existingNotes;
        const notesOutside = range
          ? partitionNotesByBarRange(existingNotes, clipStartBar, range).outside
          : [];

        const baseline = patchBaselines.get(track.id);
        const patchInput = {
          ...edit.parameters,
          addInstrument: edit.type === 'add_instrument',
          key: nextProject.key,
          bpm: nextProject.bpm,
          style: projectState.style,
          mood: projectState.mood,
          progression: resolveTrackProgression(track, nextProject, projectState),
          timeSignature: nextProject.timeSignature,
          ...(typeof baseline?.intensity === 'number' ? { patchBaselineIntensity: baseline.intensity } : {}),
          ...(typeof baseline?.noteDensity === 'number' ? { patchBaselineNoteDensity: baseline.noteDensity } : {}),
        };

        const patch = generateMidiPatch({
          track,
          section: {
            id: section.id,
            section: section.type,
            barStart: section.startBar,
            barLength: section.length
          },
          existingNotes: notesForPatch,
          changes: patchInput
        });

        const patchOp = patch as { operations?: unknown[] };
        const hasPatchOps = Boolean(patchOp.operations && patchOp.operations.length > 0);
        const wantsTransforms = hasMusicalTransforms(edit.parameters);
        if (!hasPatchOps && !wantsTransforms) {
          return;
        }

        let patchedInside = notesForPatch;
        let stats = { notesAdded: 0, notesRemoved: 0, velocityChanges: 0 };
        if (hasPatchOps) {
          const patchResult = applyMidiPatchWithStats(notesForPatch, patchOp.operations, {
            startBar: clipStartBar,
            lengthBars: existingClip?.length ?? existingClip?.lengthBars ?? section.length
          });
          patchedInside = (patchResult.notes as import('../common/types').MidiNoteEvent[])
            .filter((entry) => !range || noteInBarRange(entry.startTick, clipStartBar, range));
          stats = patchResult.stats;
        }

        if (wantsTransforms) {
          const transformRange = range ?? {
            startBar: clipStartBar,
            endBar: clipStartBar + (existingClip?.length ?? existingClip?.lengthBars ?? section.length),
          };
          patchedInside = applyMusicalTransforms(
            patchedInside,
            {
              notes: patchedInside,
              clipStartBar,
              range: transformRange,
              timeSignature: nextProject.timeSignature ?? '4/4',
              trackType: track.type,
              seed: `${track.id}:${section.id}`,
            },
            parseMusicalTransformSpec(edit.parameters)
          ).filter((entry) => !range || noteInBarRange(entry.startTick, clipStartBar, range));
        }

        const notes = [...notesOutside, ...patchedInside];

        if (!existingClip && notes.length === 0) {
          return;
        }

        const clipFallback = {
          id: crypto.randomUUID(),
          trackId: track.id,
          sectionId: section.id,
          startBar: section.startBar,
          section: section.type,
          pattern: `patched-${section.type}-${track.type}`,
        };
        const patchedClip = syncClipFields({
          ...(existingClip ?? clipFallback),
          trackId: track.id,
          sectionId: existingClip?.sectionId ?? section.id,
          startBar: clipStartBar,
          section: existingClip?.section ?? section.type,
          length: existingClip?.length ?? existingClip?.lengthBars ?? section.length,
          pattern: existingClip?.pattern ?? clipFallback.pattern,
          notes,
          updatedAt: new Date().toISOString()
        });

        nextClips = nextClips
          .filter((clip) => clip.id !== existingClip?.id)
          .concat(patchedClip)
          .sort((left, right) => left.startBar - right.startBar);

        const patch2 = patch as { operation?: string; barsModified?: number };
        console.log('[EditEngine]', {
          target_section: section.type,
          operation: patch2.operation,
          bars_modified: patch2.barsModified,
          track: track.type,
          notes_added: stats.notesAdded,
          notes_removed: stats.notesRemoved,
          velocity_changes: stats.velocityChanges
        });
      });

      const updatedTrack = setTrackClips(track, nextClips);
      nextProject.tracks = nextProject.tracks.map((candidate) => candidate.id === updatedTrack.id ? updatedTrack : candidate);
    });
  });

  const sharedRange = pendingEdits
    .map((edit) => readAllowedBarRange(edit.parameters))
    .find((entry): entry is BarRange => Boolean(entry));
  if (sharedRange) {
    nextProject.tracks = nextProject.tracks.map((track) => (
      constrainTrackNotesToBarRange(originalTracks.get(track.id), track, sharedRange)
    ));
  }

  return nextProject;
}

function applyAdjustTrackMixPatches(project: MusicProject, actions: MusicAction[]): MusicProject {
  let nextProject = project;
  for (const action of actions) {
    if (action.type !== 'adjust_track') {
      continue;
    }
    const parameters = action.parameters;
    const trackName = typeof parameters.trackName === 'string' ? parameters.trackName : undefined;
    if (!trackName) {
      continue;
    }
    const index = nextProject.tracks.findIndex((track) => track.name === trackName);
    if (index < 0) {
      continue;
    }
    let track = nextProject.tracks[index]!;
    if (typeof parameters.volume === 'number') {
      track = { ...track, volume: parameters.volume };
    }
    if (typeof parameters.velocityScale === 'number') {
      const scale = parameters.velocityScale;
      const clips = getTrackClips(track).map((clip) => ({
        ...clip,
        notes: clip.notes.map((note) => ({
          ...note,
          velocity: Math.max(1, Math.min(127, Math.round(note.velocity * scale))),
        })),
      }));
      track = setTrackClips(track, clips);
    }
    const tracks = [...nextProject.tracks];
    tracks[index] = track;
    nextProject = { ...nextProject, tracks };
  }
  return nextProject;
}

export function applyActionsToProject(
  project: MusicProject,
  actions: MusicAction[],
  options: ApplyActionsOptions = {}
): MusicProject {
  throwIfAborted(options.signal);
  const shouldRecordHistory = options.recordHistory ?? true;
  const historyBefore = shouldRecordHistory ? cloneProject(project) : null;

  const nextProject = cloneProject(project);
  ensureArrangement(nextProject);
  const patchBaselines = new Map(
    project.tracks.map((track) => [
      track.id,
      {
        ...(typeof track.midiData?.intensity === 'number' ? { intensity: track.midiData.intensity } : {}),
        ...(typeof track.midiData?.noteDensity === 'number' ? { noteDensity: track.midiData.noteDensity } : {}),
      },
    ])
  );

  // Create deterministic token from prompt (same prompt = same song)
  // If no prompt (regenerate), use random token for variety
  const generationToken = createGenerationToken(options.userPrompt);
  const targetTrackIds = new Set<string>();
  const targetSections = new Set<ArrangementSection>();
  const pendingEdits: PendingEditAction[] = [];
  const addInstrumentTargets: Array<{
    trackId: string;
    sections: Section[];
    contextualInput?: ContextualGenerationInput;
    allocation: 'create' | 'modify';
    allowedBarRange?: BarRange;
  }> = [];
  const mutationScope: {
    allowedTrackIds: string[];
    allowedSectionIds: string[];
    protectTrackIds: string[];
    protectRoles: string[];
    createdTrackIds: string[];
    editedTrackIds: string[];
    allowedBarRange?: BarRange;
  } = {
    allowedTrackIds: [],
    allowedSectionIds: [],
    protectTrackIds: [],
    protectRoles: [],
    createdTrackIds: [],
    editedTrackIds: [],
  };
  let scopeActive = false;
  let regenerateAll = false;
  let projectState = stateFromProject(nextProject);
  const beforeDrumTrack = findTrack(project, 'drums');
  const beforeDrumNoteCount = noteCountForTrack(beforeDrumTrack);
  const liveActions =
    LAUNCH_GENERATION_BASELINE && actions.some((action) => action.type === 'create_song')
      ? actions.filter((action) => action.type !== 'add_instrument')
      : actions;

  for (const action of liveActions) {
    throwIfAborted(options.signal);
    const parameters = action.parameters as Record<string, unknown>;

    switch (action.type) {
      case 'create_song': {
        console.log('[TRACE:applyActionsToProject] create_song case START');
        console.log('[TRACE:applyActionsToProject] Full action:', JSON.stringify(action, null, 2));

        regenerateAll = true;
        
        projectState = applyActionToState(projectState, parameters);
        
        const instrumentMode = action.instrumentMode;
        const allowedInstruments = action.allowedInstruments;
        
        console.log('[TRACE:applyActionsToProject] Exclusivity settings extracted from action:', {
          instrumentMode,
          allowedInstruments,
          actionKeys: Object.keys(action)
        });
        
        nextProject.bpm = typeof parameters.bpm === 'number' ? parameters.bpm : nextProject.bpm;
        nextProject.key = typeof parameters.key === 'string' && parameters.key.length > 0 ? parameters.key : nextProject.key;
        if (typeof parameters.lengthBars === 'number') {
          nextProject.durationBars = Math.max(16, Math.round(parameters.lengthBars));
        }
        
        const requestedArrangement = arrangementFromUnknown(parameters.arrangement);
        if (requestedArrangement.length > 0) {
          nextProject.arrangement = requestedArrangement;
        }
        
        console.log('[TRACE:applyActionsToProject] Generating orchestration for:', {
          genre: projectState.style,
          mood: projectState.mood,
          intensity: projectState.intensity,
          instrumentMode,
          allowedInstruments
        });

        // Build GenerationContext to get orchestration blueprint
        const genCtx: GenerationContext = buildGenerationContext(
          generationToken,
          nextProject.key || 'A Minor',
          nextProject.bpm ?? 90,
          styleToGenreConfig(projectState.style),
          projectState.mood
        );

        // Log blueprint stats
        const bp = genCtx.orchestrationBlueprint;
        console.log('[NewEngine] ProjectComposer orchestration plan:', {
          totalTracks: bp.totalTracks,
          sections: bp.sections.length,
          instruments: [...new Set(bp.sections.flatMap((s) => s.tracks.map((t) => t.instrumentId)))]
        });

        // Derive TrackType suggestions from orchestration blueprint
        const blueprintTrackTypes = extractTrackTypesFromBlueprint(bp);
        console.log('[NewEngine] Blueprint-derived track types:', blueprintTrackTypes);

        // Use blueprint to inform track selection when no user-specified restrictions
        const effectiveAllowedInstruments: TrackType[] | undefined =
          !allowedInstruments && !parameters.explicitOrchestration && blueprintTrackTypes.length >= 3
            ? blueprintTrackTypes
            : allowedInstruments;

        // Store blueprints in metadata for midiGenerator consumption
        nextProject.metadata.orchestrationBlueprint = genCtx.orchestrationBlueprint as unknown as JsonValue;
        nextProject.metadata.arrangementBlueprint = genCtx.arrangementBlueprint as unknown as JsonValue;

        if (parameters.useAiMusicPlan === true) {
          nextProject.metadata.aiMusicPlanApplied = true as JsonValue;
          if (typeof parameters.thinkingSummary === 'string' && parameters.thinkingSummary.trim()) {
            nextProject.metadata.thinkingSummary = parameters.thinkingSummary.trim() as JsonValue;
          }
        }

        if (parameters.musicPlan && typeof parameters.musicPlan === 'object') {
          nextProject.metadata.musicPlan = parameters.musicPlan as JsonValue;
        }
        if (parameters.orchestrationPlan && typeof parameters.orchestrationPlan === 'object') {
          nextProject.metadata.orchestrationPlan = parameters.orchestrationPlan as JsonValue;
        }

        const musicalIntentParam = parameters.musicalIntent;
        if (
          musicalIntentParam !== undefined &&
          typeof musicalIntentParam === 'object' &&
          musicalIntentParam !== null &&
          Object.keys(musicalIntentParam as object).length > 0
        ) {
          nextProject.metadata.musicalIntent = musicalIntentParam as JsonValue;
        }

        const explicitOrchestration = coerceExplicitOrchestration(parameters.explicitOrchestration);

        const orchestratedTracks = createOrchestratedTrackList({
          genre: projectState.style,
          mood: projectState.mood,
          intensity: projectState.intensity,
          prompt: options.userPrompt ?? '',
          tempo: nextProject.bpm,
          ...(instrumentMode !== undefined ? { instrumentMode } : {}),
          ...(effectiveAllowedInstruments !== undefined ? { allowedInstruments: effectiveAllowedInstruments } : {}),
          ...(explicitOrchestration ? { explicitOrchestration } : {})
        });
        
        // Supplement explicit orchestration with blueprint-recommended types
        const supplementedTracks = supplementOrchestrationFromBlueprint(
          orchestratedTracks,
          explicitOrchestration ? bp : undefined,
          instrumentMode
        );

        console.log('[TRACE:applyActionsToProject] Creating', supplementedTracks.length, 'tracks (', orchestratedTracks.length, 'explicit +', supplementedTracks.length - orchestratedTracks.length, 'supplemental)');
        
        nextProject.tracks = [];
        const createdSignatures = new Set<string>();
        let createdTextureLane = false;
        
        supplementedTracks.forEach((rawOrchestrated) => {
          const orchestrated = remapLaunchOrchestrationTrack(rawOrchestrated);
          const signature = `${orchestrated.trackType}:${orchestrated.instrumentId}:${orchestrated.name}`;
          if (createdSignatures.has(signature)) return;
          const textureLane = orchestrated.role === 'padTexture' && isTextureFamilyTrack(orchestrated);
          if (textureLane && createdTextureLane) return;
          createdSignatures.add(signature);
          if (textureLane) createdTextureLane = true;
          
          const track = allocateNewInstrumentTrack(
            nextProject,
            orchestrated.trackType,
            orchestrated.name,
            projectState.style
          );
          if (orchestrated.instrumentId && isAudioInstrumentId(orchestrated.instrumentId)) {
            Object.assign(track, applyTrackInstrumentSelection(track, orchestrated.instrumentId));
          } else if (orchestrated.instrumentId) {
            track.instrumentId = orchestrated.instrumentId as AudioInstrumentId;
          }
          if (typeof orchestrated.gmProgram === 'number') {
            track.gmProgram = orchestrated.gmProgram;
          }
          const mappedRole = launchTrackRole(orchestrated.role);
          if (mappedRole) {
            track.role = mappedRole;
          }
          const priorClips = track.midiData?.clips ?? [];
          track.midiData = {
            ...(track.midiData ?? { clips: [] }),
            clips: priorClips,
            ...(typeof orchestrated.noteRangeMin === 'number' && typeof orchestrated.noteRangeMax === 'number'
              ? { noteRangeMin: orchestrated.noteRangeMin, noteRangeMax: orchestrated.noteRangeMax }
              : {}),
            ...(typeof orchestrated.gmProgram === 'number' ? { gmProgram: orchestrated.gmProgram } : {}),
            ...(!LAUNCH_GENERATION_BASELINE && orchestrated.activeIn && orchestrated.activeIn.length > 0
              ? { orchestrationActiveIn: orchestrated.activeIn }
              : {})
          };
          if (orchestrated.isPrimaryMelody) {
            track.isPrimaryMelody = true;
          }
          if (orchestrated.isSecondaryMelody) {
            track.isSecondaryMelody = true;
          }
          if (
            orchestrated.trackType === 'acoustic_guitar'
            || orchestrated.instrumentId === 'guitar_acoustic'
            || isAcousticGuitarTrack(track)
          ) {
            Object.assign(track, stampAcousticGuitarIdentity(track, orchestrated.name || 'Acoustic Guitar'));
          }
          console.log('[TRACE:applyActionsToProject] created track:', track.name, '(type:', track.type, ', instrument:', track.instrumentId, orchestrated.isPrimaryMelody ? ', PRIMARY MELODY' : '', orchestrated.isSecondaryMelody ? ', SECONDARY MELODY' : '', ')');
          targetTrackIds.add(track.id);
          persistStateIntoTrack(track, stateFromTrack(track, projectState));
        });

        if (LAUNCH_GENERATION_BASELINE) {
          ensureLaunchCoreTracks(nextProject, projectState, targetTrackIds);
        }

        if (promptMentionsSitar(options.userPrompt)) {
          substituteMelodyWithSitar(nextProject);
        }
        
        break;
      }
      case 'add_section': {
        const afterSection = findArrangementSection(nextProject, parameters.after) ?? nextProject.arrangement.at(-1);
        const sectionType = normalizeSection(parameters.sectionType ?? parameters.section) ?? 'verse';
        const length = typeof parameters.length === 'number'
          ? Math.max(1, Math.round(parameters.length))
          : typeof parameters.lengthBars === 'number'
            ? Math.max(1, Math.round(parameters.lengthBars))
            : 8;

        if (afterSection) {
          insertSectionAfter(nextProject, afterSection, {
            id: crypto.randomUUID(),
            type: sectionType,
            startBar: afterSection.startBar + afterSection.length,
            length
          });
          regenerateAll = true;
        }
        break;
      }
      case 'duplicate_section': {
        const sourceSection = findArrangementSection(nextProject, parameters.sectionId ?? parameters.section ?? parameters.target);
        if (sourceSection) {
          const duplicate = {
            ...sourceSection,
            id: crypto.randomUUID(),
            startBar: sourceSection.startBar + sourceSection.length
          };
          insertSectionAfter(nextProject, sourceSection, duplicate);
          duplicateSectionContent(nextProject, sourceSection, duplicate);
          regenerateAll = true;
        }
        break;
      }
      case 'extend_section': {
        const section = findArrangementSection(nextProject, parameters.sectionId ?? parameters.section ?? parameters.target);
        const delta = typeof parameters.length === 'number'
          ? Math.max(1, Math.round(parameters.length))
          : typeof parameters.lengthBars === 'number'
            ? Math.max(1, Math.round(parameters.lengthBars))
            : typeof parameters.amount === 'number'
              ? Math.max(1, Math.round(parameters.amount))
              : 4;

        if (section) {
          section.length += delta;
          const sectionIndex = nextProject.arrangement.findIndex((entry) => entry.id === section.id);
          if (sectionIndex >= 0) {
            shiftArrangementFrom(nextProject, sectionIndex + 1, delta);
          }
          regenerateAll = true;
        }
        break;
      }
      case 'delete_section': {
        const section = findArrangementSection(nextProject, parameters.sectionId ?? parameters.section ?? parameters.target);
        if (section) {
          const sectionIndex = nextProject.arrangement.findIndex((entry) => entry.id === section.id);
          nextProject.arrangement = nextProject.arrangement.filter((entry) => entry.id !== section.id);
          nextProject.tracks = nextProject.tracks.map((track) =>
            setTrackClips(track, getTrackClips(track).filter((clip) => clip.sectionId !== section.id))
          );
          if (sectionIndex >= 0) {
            shiftArrangementFrom(nextProject, sectionIndex, -section.length);
          }
          regenerateAll = true;
        }
        break;
      }
      case 'add_instrument': {
        const resolved = resolveTrackReferenceFromParameters(parameters);
        const requestedName =
          typeof parameters.trackName === 'string' && parameters.trackName.trim().length > 0
            ? parameters.trackName.trim()
            : resolved.displayName;
        const allocation = resolveTrackAllocation(action, options.userPrompt);
        const relational = hasRelationalReference(parameters);
        let track: Track;
        if (allocation === 'create') {
          track = allocateNewInstrumentTrack(
            nextProject,
            resolved.trackType,
            requestedName ?? humanizeLabel(resolved.trackType),
            projectState.style
          );
        } else {
          const existing = findTrack(
            nextProject,
            parameters.trackId ?? parameters.trackType ?? parameters.instrument ?? parameters.trackName
          );
          if (!existing) {
            throw new Error(
              `Could not find track “${String(parameters.trackName ?? parameters.trackType ?? 'target')}” to modify.`
            );
          }
          track = existing;
        }
        if (resolved.instrumentHint || resolved.trackType === 'sitar' || resolved.trackType === 'acoustic_guitar') {
          applyResolvedInstrumentHint(
            track,
            resolved.instrumentHint ?? (resolved.trackType === 'sitar' ? 'sitar' : 'guitar_acoustic')
          );
        }
        if (resolved.trackType === 'sitar' || resolved.instrumentHint === 'sitar') {
          Object.assign(track, stampSitarIdentity(track, requestedName ?? 'Sitar'));
        }
        if (resolved.trackType === 'acoustic_guitar' || resolved.instrumentHint === 'guitar_acoustic') {
          Object.assign(track, stampAcousticGuitarIdentity(track, requestedName ?? 'Acoustic Guitar'));
        }
        const replaceMatch = String(options.userPrompt ?? '').match(/\breplace\s+(?:the\s+)?([a-z0-9 \-]+?)\s+with\s+sitar\b/i);
        if (replaceMatch?.[1]) {
          const victim = findTrack(nextProject, replaceMatch[1].trim());
          if (victim && victim.id !== track.id) {
            victim.muted = true;
          }
        }
        const replaceAcoustic = String(options.userPrompt ?? '').match(/\breplace\s+(?:the\s+)?([a-z0-9 \-]+?)\s+with\s+(?:an?\s+)?acoustic guitar\b/i);
        if (replaceAcoustic?.[1]) {
          const victim = findTrack(nextProject, replaceAcoustic[1].trim());
          if (victim && victim.id !== track.id) {
            victim.muted = true;
          }
        }
        const trackState = applyActionToState(stateFromTrack(track, projectState), parameters, track.type);
        persistStateIntoTrack(track, trackState);
        const explicitSections = resolveEditSectionsFromParameters(nextProject, parameters);
        const sections =
          explicitSections.length > 0
            ? explicitSections
            : allocation === 'create'
              ? defaultCreateSections(nextProject)
              : resolveEditSections(nextProject, parameters);
        const allowedBarRange = readAllowedBarRange(parameters);
        const target: {
          trackId: string;
          sections: Section[];
          contextualInput?: ContextualGenerationInput;
          allocation: 'create' | 'modify';
          allowedBarRange?: BarRange;
        } = {
          trackId: track.id,
          sections,
          allocation,
          ...(allowedBarRange ? { allowedBarRange } : {}),
        };
        if (relational) {
          const contextParameters =
            parameters.section || parameters.sections || parameters.sectionId
              ? parameters
              : sections[0]
                ? { ...parameters, section: sections[0].type }
                : parameters;
          const resolvedContext = resolveMusicalEditContext(project, contextParameters);
          if (!resolvedContext.ok) {
            throw new Error(resolvedContext.error);
          }
          const primarySection = resolvedContext.context.targetSections[0] ?? sections[0];
          if (primarySection) {
            target.sections = resolvedContext.context.targetSections;
            target.contextualInput = toContextualGenerationInput(resolvedContext.context, primarySection);
          }
        }
        addInstrumentTargets.push(target);
        recordMutationScope(mutationScope, parameters, track.id, target.sections, allocation);
        scopeActive = true;
        break;
      }
      case 'generate_instrument': {
        break;
      }
      case 'generate_instrument_group': {
        break;
      }
      case 'modify_section': {
        const track = parameters.trackType || parameters.trackName ? findTrack(nextProject, parameters.trackType ?? parameters.trackName) : undefined;
        if (track) {
          const trackState = applyActionToState(stateFromTrack(track, projectState), parameters, track.type);
          persistStateIntoTrack(track, trackState);
        }
        pendingEdits.push({
          type: 'modify_section',
          parameters
        });
        const sectionTargets = resolveEditSections(nextProject, parameters);
        const scopedTracks = track
          ? [track]
          : nextProject.tracks.filter((candidate) =>
              !readStringList(parameters, 'protectTrackIds').includes(candidate.id)
              && !readStringList(parameters, 'protectRoles').some((role) => trackMatchesProtectRole(candidate, role))
            );
        for (const scoped of scopedTracks) {
          recordMutationScope(mutationScope, parameters, scoped.id, sectionTargets, 'modify');
        }
        scopeActive = true;
        break;
      }
      case 'adjust_track': {
        const allocation = resolveTrackAllocation(action, options.userPrompt);
        if (allocation === 'create') {
          throw new Error('adjust_track cannot create a new layer; use add_instrument with allocation “create”.');
        }
        const track = findTrack(nextProject, parameters.trackId ?? parameters.trackName ?? parameters.trackType);
        if (!track) {
          throw new Error(
            `Could not find track “${String(parameters.trackName ?? parameters.trackType ?? 'target')}” to modify.`
          );
        }
        const trackState = applyActionToState(stateFromTrack(track, projectState), parameters, track.type);
        persistStateIntoTrack(track, trackState);
        const relational = hasRelationalReference(parameters);
        if (relational) {
          const contextParameters = parametersWithDefaultSections(parameters, track, nextProject);
          const resolvedContext = resolveMusicalEditContext(project, contextParameters);
          if (!resolvedContext.ok) {
            throw new Error(resolvedContext.error);
          }
          const sections = resolvedContext.context.targetSections;
          const primarySection = sections[0];
          const allowedBarRange = readAllowedBarRange(parameters);
          const target: {
            trackId: string;
            sections: Section[];
            contextualInput?: ContextualGenerationInput;
            allocation: 'create' | 'modify';
            allowedBarRange?: BarRange;
          } = {
            trackId: track.id,
            sections,
            allocation: 'modify',
            ...(allowedBarRange ? { allowedBarRange } : {}),
          };
          if (primarySection) {
            target.contextualInput = toContextualGenerationInput(resolvedContext.context, primarySection);
          }
          addInstrumentTargets.push(target);
          recordMutationScope(mutationScope, parameters, track.id, sections, 'modify');
        } else {
          pendingEdits.push({
            type: 'adjust_track',
            parameters
          });
          recordMutationScope(
            mutationScope,
            parameters,
            track.id,
            resolveEditSections(nextProject, parameters),
            'modify'
          );
        }
        scopeActive = true;
        break;
      }
      case 'change_tempo': {
        if (typeof parameters.bpm === 'number') {
          nextProject.bpm = parameters.bpm;
          regenerateAll = true;
        }
        break;
      }
      case 'change_key': {
        if (typeof parameters.key === 'string' && parameters.key.length > 0) {
          nextProject.key = parameters.key;
          regenerateAll = true;
        }
        break;
      }
    }
  }

  nextProject.metadata = {
    ...nextProject.metadata,
    ...stateToMetadata(projectState)
  };
  const normalizedProject = ensureProjectArrangement(nextProject);

  const regenerationTimestamp = new Date().toISOString();
  const shouldGenerateMidi = actions.some((action) => actionRequiresRegeneration(action.type));
  const affectedTrackIds = shouldGenerateMidi
    ? regenerateAll
      ? new Set(normalizedProject.tracks.map((track) => track.id))
      : targetTrackIds.size > 0
        ? new Set(targetTrackIds)
        : undefined
    : undefined;

  if (shouldGenerateMidi && affectedTrackIds) {
    clearMidiForTracks(normalizedProject, affectedTrackIds);
  }

  throwIfAborted(options.signal);
  const baseProject = shouldGenerateMidi
    ? generateProjectMidi(normalizedProject, {
      style: projectState.style,
      mood: projectState.mood,
      harmonicStyle: projectState.harmonicStyle,
      intensity: projectState.intensity,
      noteDensity: projectState.noteDensity,
      drumComplexity: projectState.drumComplexity,
      recipe: projectState.recipe,
      generationToken,
      ...(options.signal ? { signal: options.signal } : {}),
      ...(options.userPrompt !== undefined ? { userPrompt: options.userPrompt } : {}),
      ...(regenerateAll ? {} : targetTrackIds.size > 0 ? { targetTrackIds: [...targetTrackIds] } : {}),
      ...(regenerateAll ? {} : targetSections.size > 0 ? { targetSections: [...targetSections] } : {})
    })
    : normalizedProject;

  const generationOptions = {
    style: projectState.style,
    mood: projectState.mood,
    harmonicStyle: projectState.harmonicStyle,
    intensity: projectState.intensity,
    noteDensity: projectState.noteDensity,
    drumComplexity: projectState.drumComplexity,
    recipe: projectState.recipe,
    generationToken,
    ...(options.userPrompt !== undefined ? { userPrompt: options.userPrompt } : {}),
  };

  let instrumentProject = baseProject;
  for (const target of addInstrumentTargets) {
    throwIfAborted(options.signal);
    const track = instrumentProject.tracks.find((entry) => entry.id === target.trackId);
    if (!track || target.sections.length === 0) {
      continue;
    }
    const previousTrack = instrumentProject.tracks.find((entry) => entry.id === target.trackId);
    instrumentProject = generateAddedInstrumentClips(
      instrumentProject,
      track,
      target.sections,
      {
        ...generationOptions,
        ...(target.contextualInput ? { contextualInput: target.contextualInput } : {}),
      }
    );
    if (target.allowedBarRange) {
      const generatedTrack = instrumentProject.tracks.find((entry) => entry.id === target.trackId);
      if (generatedTrack) {
        const constrained = constrainTrackNotesToBarRange(previousTrack, generatedTrack, target.allowedBarRange);
        instrumentProject = {
          ...instrumentProject,
          tracks: instrumentProject.tracks.map((candidate) => (
            candidate.id === constrained.id ? constrained : candidate
          )),
        };
      }
    }
    if (target.contextualInput) {
      const report = validateContextualEdit(
        project,
        instrumentProject,
        {
          relationship: target.contextualInput.relationship,
          targetSections: target.sections,
          reference: target.contextualInput.reference,
          harmony: target.contextualInput.harmony,
          rhythmProfile: target.contextualInput.rhythmProfile,
          density: target.contextualInput.density,
          register: target.contextualInput.register,
          velocity: target.contextualInput.velocity,
          ...(target.contextualInput.phraseHints
            ? { phraseHints: target.contextualInput.phraseHints }
            : {}),
          constraints: {
            ...target.contextualInput.constraints,
            allowedTrackIds: [track.id],
            allowedSectionIds: target.sections.map((section) => section.id),
          },
        },
        track.id,
        target.allocation
      );
      instrumentProject = {
        ...instrumentProject,
        metadata: {
          ...instrumentProject.metadata,
          contextualEditReport: {
            section: report.section.status,
            reference: report.reference.status,
            harmony: report.harmony.status,
            rhythm: report.rhythm.status,
            density: report.density.status,
            register: report.register.status,
            dynamics: report.dynamics.status,
            novelty: report.novelty.status,
            preservation: report.preservation.status,
          } as unknown as JsonValue,
        },
      };
      if (report.hardFail) {
        throw contextualEditError(report);
      }
    }
  }

  if (
    !LAUNCH_GENERATION_BASELINE &&
    options.studioLibrary?.clips.length &&
    (regenerateAll || addInstrumentTargets.length > 0 || shouldGenerateMidi)
  ) {
    const hydrateIds = regenerateAll
      ? undefined
      : [...targetTrackIds, ...addInstrumentTargets.map((target) => target.trackId)];
    instrumentProject = hydrateProjectFromStudioLibrary(instrumentProject, options.studioLibrary, {
      prompt: options.userPrompt ?? '',
      seed: options.userPrompt ?? generationToken,
      ...(hydrateIds && hydrateIds.length > 0 ? { trackIds: hydrateIds } : {})
    });
    instrumentProject = polishGeneratedProject(instrumentProject, projectState.style);
  }

  const editedProject = applyPendingEdits(instrumentProject, pendingEdits, projectState, patchBaselines);
  let generatedProject = applyAdjustTrackMixPatches(
    cleanupProjectTracks(syncProjectTracks(editedProject)),
    actions
  );

  if (scopeActive && !regenerateAll && mutationScope.allowedBarRange) {
    const range = mutationScope.allowedBarRange;
    generatedProject = {
      ...generatedProject,
      tracks: generatedProject.tracks.map((track) => (
        constrainTrackNotesToBarRange(
          project.tracks.find((entry) => entry.id === track.id),
          track,
          range
        )
      )),
    };
  }

  if (scopeActive && !regenerateAll) {
    const scopeResult = validateEditScope(project, generatedProject, mutationScope);
    if (!scopeResult.ok) {
      throw new Error(`Edit scope validation failed: ${scopeResult.reason}`);
    }
  }

  for (const tr of generatedProject.tracks) {
    if (
      tr.type === 'bass' ||
      tr.type === 'sub_bass' ||
      tr.type === 'synth_bass' ||
      /\bbass\b/i.test(tr.name)
    ) {
      const clips = getTrackClips(tr);
      const n = clips.reduce((a, c) => a + c.notes.length, 0);
      console.log(
        `[MidiPipeline] projectComposer:committed | "${tr.name}" (${tr.type}) | clips=${clips.length} notes=${n}`
      );
      const introTiles = clips
        .filter((c) => c.section === 'intro')
        .sort((a, b) => a.startBar - b.startBar)
        .map((c) => ({
          id: `${c.id.slice(0, 8)}…`,
          startBar: c.startBar,
          lengthBars: getClipLength(c),
          notes: c.notes.length
        }));
      if (introTiles.length > 0) {
        console.log(`[MidiPipeline] projectComposer:introTiles | "${tr.name}"`, introTiles);
      }
    }
  }

  const afterDrumTrack = findTrack(generatedProject, 'drums');
  const afterDrumNoteCount = noteCountForTrack(afterDrumTrack);

  console.log('=== PROJECT MIDI/APPLY COMPLETE ===', {
    trackCount: generatedProject.tracks.length,
    actions,
    usedPatchEditing: pendingEdits.length > 0,
    fullRegeneration: shouldGenerateMidi
  });
  console.log('Applied actions from Gemini: ' + JSON.stringify(actions, null, 2));
  console.log('Resolved project generation config: ' + JSON.stringify({
    style: projectState.style,
    mood: projectState.mood,
    harmonicStyle: projectState.harmonicStyle,
    intensity: projectState.intensity,
    noteDensity: projectState.noteDensity,
    drumComplexity: projectState.drumComplexity,
    chordProgression: projectState.recipe.progression ?? [],
    sections: projectState.recipe.sections ?? {}
  }, null, 2));
  console.log('Targeted tracks/sections: ' + JSON.stringify({
    targetTrackIds: regenerateAll ? generatedProject.tracks.map((track) => track.id) : [...targetTrackIds],
    targetSections: regenerateAll ? SECTION_NAMES : [...targetSections],
    pendingEdits
  }, null, 2));
  console.log(`Drum note count increased from ${beforeDrumNoteCount} to ${afterDrumNoteCount}`);

  const committedProject: MusicProject = {
    ...generatedProject,
    metadata: {
      ...generatedProject.metadata,
      ...stateToMetadata(projectState),
      midiGenerationTimestamp: regenerationTimestamp,
      aiDebugSummary: {
        appliedActionCount: actions.length,
        progression: generatedProject.metadata.chordProgression ?? [],
        thinkingSummary: generatedProject.metadata.thinkingSummary ?? '',
        harmonyRhythmPattern: generatedProject.metadata.harmonyRhythmPattern ?? '',
        regeneratedTracks: regenerateAll
          ? generatedProject.tracks.map((track) => track.name)
          : generatedProject.tracks.filter((track) => targetTrackIds.has(track.id)).map((track) => track.name),
        drumNoteCountBefore: beforeDrumNoteCount,
        drumNoteCountAfter: afterDrumNoteCount,
        drumNoteDelta: afterDrumNoteCount - beforeDrumNoteCount,
        midiGenerationTimestamp: regenerationTimestamp
      } as JsonValue
    },
    updatedAt: regenerationTimestamp
  };

  if (shouldRecordHistory && historyBefore) {
    projectHistory.execute(
      snapshotCommand(options.historyLabel ?? 'AI composition update', historyBefore, committedProject),
      historyBefore
    );
  }

  return committedProject;
}
