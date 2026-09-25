import { generateSongFromIntent, buildMelodyForSection } from '../generator/SongGenerator';
import { genSongToMusicProject } from './adapter';
import { polishGeneratedProject } from '../../services/mixBrain/polish';
import { LAUNCH_GENERATION_BASELINE } from '../../services/launchGenerationBaseline';
import type { MusicProject } from '../../common/types';
import { buildSongIntent } from '../song-brain/SongBrain';
import { compileMusicPlanToSongIntent, type MusicPlanCompileInput, type ExistingTrackRef } from './compileMusicPlan';
import { buildFullSongHarmonicPlan } from '../harmony/HarmonicArchitect';
import { interpretNaturalLanguage, applyPatchToIntent } from '../patch/PatchEngine';
import { buildArrangementPlan, getActiveTracksForSection } from '../arrangement/ArrangementEngine';
import { createGenToken } from '../prng';
import { applyPerformancePlan } from '../performance/applyPerformancePlan';
import { applyProductionAutomationToProject } from '../production-brain/applyProductionPlan';
import { ensureCompositionBrains } from '../song-brain/ensureCompositionBrains';
import { generateDrumTrack } from '../rhythm/GrooveEngine';
import { generateBassLine } from '../generator/BassLine';
import { generateChordVoicing, type ChordVoicingOptions, type ChordVoicingStyle } from '../generator/ChordVoicer';
import type { ContextualGenerationInput } from '../../services/musicalEditContext';
import { noteSignature } from '../../services/musicalEditContext';
import { generateTexturePad } from '../generator/TexturePad';
import type { SongIntent, GenNote, GenClip, GenSong, SectionHarmonyPlan } from '../types';
import type { SectionIntent, InstrumentRole } from '../types/song';
import { PPQ, type TrackType } from '../../common/types';
import { resolveRoleNotes } from '../composer/resolveRoleNotes';
import { generateSitarMelodyForSection, isSitarTrack } from '../../music/generators/sitar';
import {
  generateAcousticGuitarPartForSection,
  isAcousticGuitarTrack,
  projectHasBassFloor,
} from '../../music/generators/acousticGuitar';

function shouldHumanizeRole(role: string): boolean {
  return role === 'rhythm' || role === 'bass' || !LAUNCH_GENERATION_BASELINE;
}

export type GenerationRole = InstrumentRole['role'];

/** Map Melodex track types onto core-music generation roles. */
export function trackTypeToGenerationRole(trackType: string): GenerationRole {
  switch (trackType as TrackType) {
    case 'drums':
    case 'kick':
    case 'snare':
    case 'hihat':
    case 'percussion':
      return 'rhythm';
    case 'bass':
    case 'sub_bass':
    case 'synth_bass':
      return 'bass';
    case 'piano':
    case 'guitar':
    case 'acoustic_guitar':
    case 'electric_guitar':
    case 'strings':
    case 'organ':
    case 'violin':
    case 'cello':
      return 'harmony';
    case 'lead':
    case 'vocals':
    case 'sitar':
    case 'bansuri':
    case 'flute':
      return 'melody';
    case 'pads':
    case 'ambient':
    case 'ambient_pad':
    case 'synth':
      return 'texture';
    case 'fx':
      return 'fx';
    default:
      return 'texture';
  }
}

export interface GenerateClipsForProjectTrackParams {
  intent: SongIntent;
  track: { id: string; type: string; activeIn?: string[]; instrumentId?: string; gmProgram?: number; name?: string; role?: string };
  section: { id: string; type: string; startBar: number; length: number };
  densityMultiplier?: number;
  seed?: string | number;
  contextualInput?: ContextualGenerationInput;
  prompt?: string;
}

function kindsAllowSection(activeIn: string[] | undefined, sectionType: string): boolean {
  if (!activeIn || activeIn.length === 0) return true;
  const kinds = new Set(activeIn.map((k) => k.toLowerCase()));
  const type = sectionType.toLowerCase();
  if (kinds.has(type)) return true;
  if (type === 'pre_chorus' && (kinds.has('verse') || kinds.has('chorus'))) return true;
  if (type === 'drop' && kinds.has('chorus')) return true;
  if (type === 'interlude' && kinds.has('bridge')) return true;
  return false;
}

function resolveIntentSection(
  intent: SongIntent,
  section: GenerateClipsForProjectTrackParams['section']
): SectionIntent | undefined {
  return intent.sections.find((entry) => entry.id === section.id)
    ?? intent.sections.find((entry) => entry.type === section.type)
    ?? intent.sections.find((entry) => (
      section.startBar >= entry.startBar && section.startBar < entry.startBar + entry.length
    ));
}

/** Generate MIDI clips for an existing project track/section using the core-music pipeline. */
export function generateClipsForProjectTrack(params: GenerateClipsForProjectTrackParams): GenClip[] {
  const token = createGenToken(String(params.seed ?? `${params.track.id}:${params.section.id}`));
  ensureCompositionBrains(params.intent);
  const ctx = params.contextualInput;
  const workingIntent = ctx ? cloneIntentForContext(params.intent, ctx) : params.intent;
  const intentSection = resolveIntentSection(workingIntent, params.section);
  if (!intentSection) {
    return [];
  }
  const roleActiveIn = workingIntent.instrumentRoles.find((role) => role.trackId === params.track.id)?.activeIn
    ?? params.track.activeIn;
  if (!kindsAllowSection(roleActiveIn, params.section.type)) {
    return [];
  }

  const harmonicPlans = buildFullSongHarmonicPlan(workingIntent, token);
  let harmonicPlan = harmonicPlans.find((plan) => plan.sectionId === intentSection.id) ?? harmonicPlans[0];
  if (!harmonicPlan) {
    return [];
  }
  if (ctx) {
    harmonicPlan = applyContextualHarmony(harmonicPlan, ctx, intentSection.length);
  }

  const role = trackTypeToGenerationRole(params.track.type);
  const generationSection: SectionIntent = {
    ...intentSection,
    id: params.section.id,
    type: params.section.type as SectionIntent['type'],
    startBar: params.section.startBar,
    length: params.section.length,
    energy: ctx ? contextualSectionEnergy(intentSection.energy, ctx) : intentSection.energy,
  };

  const generationTrack = {
    id: params.track.id,
    channel: 0,
    octave: ctx ? octaveFromRegister(ctx.register.median, role) : role === 'bass' ? 2 : role === 'melody' ? 4 : 3,
    densityMultiplier: params.densityMultiplier ?? (ctx ? densityMultiplierFromContext(ctx) : 1),
    type: params.track.type,
    ...(params.track.instrumentId !== undefined ? { instrumentId: params.track.instrumentId } : {}),
    ...(params.track.gmProgram !== undefined ? { gmProgram: params.track.gmProgram } : {}),
  };

  const sitarResult = isSitarTrack(params.track)
    ? generateSitarMelodyForSection(
      generationSection,
      workingIntent,
      harmonicPlan,
      token,
      generationTrack.densityMultiplier,
      generationTrack.channel,
      params.prompt ?? `${workingIntent.genre} ${workingIntent.mood}`
    )
    : null;

  const acousticResult = !sitarResult && isAcousticGuitarTrack(params.track)
    ? generateAcousticGuitarPartForSection(
      generationSection,
      workingIntent,
      harmonicPlan,
      token,
      generationTrack.densityMultiplier,
      generationTrack.channel,
      params.prompt ?? `${workingIntent.genre} ${workingIntent.mood}`,
      {
        bassPresent: projectHasBassFloor(workingIntent.instrumentRoles),
        ...(params.track.role ? { role: params.track.role } : {}),
      }
    )
    : null;

  const voicingOptions = ctx ? voicingOptionsFromContext(ctx) : undefined;
  const resolved = resolveRoleNotes({
    intent: workingIntent,
    section: generationSection,
    role,
    channel: generationTrack.channel,
    generateAlgorithmic: () => acousticResult?.notes ?? sitarResult?.notes ?? generateAlgorithmicNotesForRole(
      role,
      generationSection,
      workingIntent,
      harmonicPlan,
      generationTrack,
      token,
      voicingOptions
    ),
  });
  let notes = resolved.notes;
  if (ctx && notes.length > 0 && isCopyOfReference(notes, ctx) && resolved.source !== 'composer') {
    const retryOptions: ChordVoicingOptions = {
      ...voicingOptions,
      voicingStyle: voicingOptions?.voicingStyle === 'broken' ? 'rhythmic' : 'broken',
    };
    notes = generateAlgorithmicNotesForRole(
      role,
      generationSection,
      workingIntent,
      harmonicPlan,
      generationTrack,
      `${token}:vary`,
      retryOptions
    );
  }
  if (notes.length === 0) {
    return [];
  }

  if (resolved.source !== 'composer' && shouldHumanizeRole(role)) {
    notes = applyPerformancePlan(notes, {
      genre: params.intent.genre,
      role,
      energy: generationSection.energy,
      seed: `${token}:human-${generationSection.id}-${params.track.id}`,
      sectionType: generationSection.type,
      trackId: params.track.id,
      ...(params.intent.performancePlan ? { plan: params.intent.performancePlan } : {}),
    });
  }

  const offsetNotes = notes.map((note) => ({
    ...note,
    startBeat: note.startBeat + (params.section.startBar - 1) * 4,
  })).sort((left, right) => left.startBeat - right.startBeat);

  const offsetEvents = (sitarResult?.expressiveEvents ?? []).map((event) => ({
    ...event,
    startBeat: event.startBeat + (params.section.startBar - 1) * 4,
  }));

  return [{
    trackId: params.track.id,
    sectionId: params.section.id,
    startBar: params.section.startBar,
    length: params.section.length,
    notes: offsetNotes,
    type: 'midi',
    ...(offsetEvents.length > 0 ? { expressiveEvents: offsetEvents } : {}),
  }];
}

export interface GenerateSongParams {
  tempo: number;
  key: string;
  genre: string;
  mood: string;
  seed?: number | undefined;
  durationBars?: number | undefined;
  musicPlan?: MusicPlanCompileInput;
  existingTracks?: ExistingTrackRef[];
  intent?: SongIntent;
  compositionMode?: import('../composer/types').CompositionMode;
  composerScore?: import('../composer/types').ComposerScore;
  composerSource?: import('../composer/types').ComposerSource;
  signal?: AbortSignal;
}

export interface EditSongParams {
  prompt: string;
  currentIntent?: object;
}

export interface GenerateTrackRangeParams {
  intent: SongIntent;
  trackId: string;
  startBar: number;
  lengthBars: number;
  seed?: number;
}

export interface RegenerateFromIntentParams {
  intent: SongIntent;
  targetTrackIds?: string[];
  targetSectionIds?: string[];
  signal?: AbortSignal;
}

export function generateSongFromParams(params: GenerateSongParams) {
  const intent = params.intent ?? (
    params.musicPlan
      ? compileMusicPlanToSongIntent(params.musicPlan, params.seed ?? 1, params.existingTracks)
      : buildSongIntent({
        tempo: params.tempo,
        key: params.key,
        genre: params.genre,
        mood: params.mood,
        seed: params.seed,
        durationBars: params.durationBars,
      })
  );

  if (params.compositionMode) intent.compositionMode = params.compositionMode;
  if (params.composerScore) intent.composerScore = params.composerScore;
  if (params.composerSource) intent.composerSource = params.composerSource;

  if (intent.composerSource) {
    console.log(`[Composer] COMPOSER_SOURCE=${intent.composerSource} mode=${intent.compositionMode ?? 'algorithmic'}`);
  }

  const song = generateSongFromIntent(intent, params.signal);
  const raw = genSongToMusicProject(song, `${params.genre} Song`);
  const withProduction = applyProductionAutomationToProject(raw as unknown as MusicProject, intent);
  const composerMeta = intent.compositionMode && intent.compositionMode !== 'algorithmic'
    ? {
      compositionMode: intent.compositionMode,
      ...(intent.composerSource ? { composerSource: intent.composerSource } : {}),
      ...(intent.composerIssues ? { composerIssues: intent.composerIssues } : {}),
      ...(intent.composerFallbacks ? { composerFallbacks: intent.composerFallbacks } : {}),
      ...(intent.composerCoverage ? { composerCoverage: intent.composerCoverage } : {}),
    }
    : {};
  const withStyle = {
    ...withProduction,
    metadata: {
      ...withProduction.metadata,
      style: params.genre,
      mood: params.mood,
      ...composerMeta,
    }
  };
  const project = LAUNCH_GENERATION_BASELINE
    ? (withStyle as unknown as MusicProject)
    : polishGeneratedProject(withStyle as unknown as MusicProject, params.genre, {
      neuralDrums: true
    });

  return {
    project,
    intent,
    song,
    dna: song.dna,
  };
}

function notesToGenNotes(notes: { pitch: number; startBeat: number; duration: number; velocity: number; articulation?: GenNote['articulation'] }[], channel: number, token: string): GenNote[] {
  return notes.map((n, i) => ({
    pitch: n.pitch,
    startBeat: n.startBeat,
    duration: n.duration,
    velocity: n.velocity,
    channel,
    id: `${token}-note-${i}`,
    ...(n.articulation && n.articulation !== 'normal' ? { articulation: n.articulation } : {}),
  }));
}

/**
 * Generate MIDI for a single track in a bounded bar range.
 * Returns GenClip[] scoped to sections overlapping the range.
 */
export function generateTrackRange(params: GenerateTrackRangeParams): GenClip[] {
  const { intent, trackId, startBar, lengthBars, seed } = params;
  ensureCompositionBrains(intent);
  const token = createGenToken((seed ?? intent.seed).toString());
  const harmonicPlans = buildFullSongHarmonicPlan(intent, token);
  const arrangementPlan = buildArrangementPlan(intent, token);

  const endBar = startBar + lengthBars;
  const overlappingSections = intent.sections.filter(
    (s: { startBar: number; length: number }) => s.startBar < endBar && s.startBar + s.length > startBar
  );

  const clips: GenClip[] = [];

  for (const section of overlappingSections) {
    const harmonicPlan = harmonicPlans.find((p) => p.sectionId === section.id);
    if (!harmonicPlan) continue;

    const activeTracks = getActiveTracksForSection(arrangementPlan, section.id);
    const track = activeTracks.find((t) => t.id === trackId);
    if (!track) continue;

    const resolved = resolveRoleNotes({
      intent,
      section,
      role: track.role,
      channel: track.channel,
      generateAlgorithmic: () => generateAlgorithmicNotesForRole(track.role, section, intent, harmonicPlan, track, token),
    });
    let notes = resolved.notes;

    if (notes.length > 0 && resolved.source !== 'composer' && shouldHumanizeRole(track.role)) {
      notes = applyPerformancePlan(notes, {
        genre: intent.genre,
        role: track.role,
        energy: section.energy,
        seed: `${token}:human-${section.id}-${track.id}`,
        sectionType: section.type,
        trackId: track.id,
        ...(intent.performancePlan ? { plan: intent.performancePlan } : {}),
      });
    }

    const offsetNotes = notes.map((n) => ({
      ...n,
      startBeat: n.startBeat + (section.startBar - 1) * 4,
    })).sort((a, b) => a.startBeat - b.startBeat);

    if (offsetNotes.length > 0) {
      clips.push({
        trackId: track.id,
        sectionId: section.id,
        startBar: section.startBar,
        length: section.length,
        notes: offsetNotes,
        type: 'midi',
      });
    }
  }

  return clips;
}

function generateAlgorithmicNotesForRole(
  role: string,
  section: SongIntent['sections'][number],
  intent: SongIntent,
  harmonicPlan: SectionHarmonyPlan,
  track: { id: string; channel: number; octave: number; densityMultiplier: number; type?: string; instrumentId?: string; gmProgram?: number },
  token: string,
  voicingOptions?: ChordVoicingOptions
): GenNote[] {
  switch (role) {
    case 'rhythm': {
      const groovePlan = intent.rhythmPlan?.sectionGrooves.find(
        (g) => g.sectionId === section.id || g.sectionType === section.type
      );
      return notesToGenNotes(
        groovePlan
          ? generateDrumTrack(
              section.length,
              section.type,
              section.energy,
              intent.genre,
              `${token}:drums-${section.id}`,
              groovePlan
            )
          : generateDrumTrack(
              section.length,
              section.type,
              section.energy,
              intent.genre,
              `${token}:drums-${section.id}`
            ),
        track.channel, `${token}:drums-${section.id}`
      );
    }
    case 'bass':
      return notesToGenNotes(
        generateBassLine(
          section.length,
          section.energy,
          harmonicPlan,
          intent,
          `${token}:bass-${section.id}-${track.id}`,
          track.type === 'sub_bass' ? { pitchShift: -12 } : undefined,
        ),
        track.channel, `${token}:bass-${section.id}-${track.id}`
      );
    case 'harmony': {
      if (isAcousticGuitarTrack(track)) {
        return generateAcousticGuitarPartForSection(
          section,
          intent,
          harmonicPlan,
          token,
          track.densityMultiplier,
          track.channel,
          `${intent.genre} ${intent.mood}`,
          { bassPresent: projectHasBassFloor(intent.instrumentRoles) }
        ).notes;
      }
      const matchGesture = Boolean(voicingOptions?.matchGesture?.events.length);
      const support = !matchGesture && (
        track.type === 'guitar'
        || track.type === 'electric_guitar'
        || track.octave >= 4
      );
      return notesToGenNotes(
        generateChordVoicing(
          section.length,
          section.energy,
          harmonicPlan,
          intent,
          track.octave,
          `${token}:chords-${section.id}-${track.id}`,
          support
            ? { ...voicingOptions, voicingStyle: 'arpeggio', registerCenter: 72, toneCount: 3, velocityScale: 0.78 }
            : voicingOptions
        ),
        track.channel, `${token}:chords-${section.id}-${track.id}`
      );
    }
    case 'melody': {
      if (isSitarTrack(track)) {
        return generateSitarMelodyForSection(
          section,
          intent,
          harmonicPlan,
          token,
          track.densityMultiplier,
          track.channel,
          `${intent.genre} ${intent.mood}`
        ).notes;
      }
      return buildMelodyForSection(
        section,
        intent,
        track.channel,
        token,
        track.octave,
        track.densityMultiplier,
        harmonicPlan
      );
    }
    case 'texture':
      return notesToGenNotes(
        generateTexturePad(
          section.length,
          section.energy,
          harmonicPlan,
          intent,
          `${token}:pad-${section.id}-${track.id}`,
          section.type,
        ),
        track.channel, `${token}:pad-${section.id}-${track.id}`
      );
    case 'fx':
      return notesToGenNotes(
        generateFxGestures(section, harmonicPlan, track, `${token}:fx-${section.id}-${track.id}`),
        track.channel, `${token}:fx-${section.id}-${track.id}`
      );
    default:
      return [];
  }
}

function generateFxGestures(
  section: SongIntent['sections'][number],
  harmonicPlan: SectionHarmonyPlan,
  track: { id: string; type?: string; octave: number; densityMultiplier: number },
  token: string
): { pitch: number; startBeat: number; duration: number; velocity: number; articulation?: GenNote['articulation'] }[] {
  const root = harmonicPlan.progression.chords[0]?.rootMidi ?? 48;
  const low = Math.max(24, Math.min(48, root - 12));
  const high = Math.max(72, Math.min(96, root + 36));
  const notes: { pitch: number; startBeat: number; duration: number; velocity: number; articulation?: GenNote['articulation'] }[] = [];
  const type = section.type;
  const energy = Math.max(0, Math.min(1, section.energy));
  const density = Math.max(0.25, Math.min(1.25, track.densityMultiplier || 1));

  if (type === 'intro') {
    notes.push({ pitch: high - 7, startBeat: 0, duration: Math.min(2, section.length * 2), velocity: 34 + Math.round(energy * 18), articulation: 'legato' });
  }

  if (type === 'build' || type === 'pre_chorus') {
    const start = Math.max(0, section.length * 4 - 4);
    notes.push({ pitch: high - 12, startBeat: start, duration: 3.5, velocity: 42 + Math.round(energy * 22), articulation: 'legato' });
    notes.push({ pitch: high - 5, startBeat: start + 2, duration: 1.75, velocity: 36 + Math.round(energy * 18), articulation: 'normal' });
  }

  if (type === 'chorus' || type === 'drop' || section.dominantRole === 'climax' || section.dominantRole === 'release') {
    notes.push({ pitch: low, startBeat: 0, duration: 0.5, velocity: 58 + Math.round(energy * 28), articulation: 'staccato' });
    if (section.length >= 8 && density > 0.5) {
      notes.push({ pitch: high, startBeat: section.length * 2, duration: 0.25, velocity: 34 + Math.round(energy * 16), articulation: 'staccato' });
    }
  }

  if (type === 'bridge' || type === 'break') {
    notes.push({ pitch: high - 19, startBeat: 0, duration: 1, velocity: 32 + Math.round(energy * 20), articulation: 'normal' });
  }

  if (type === 'outro') {
    notes.push({ pitch: low - 5, startBeat: Math.max(0, section.length * 4 - 2), duration: 1.5, velocity: 34 + Math.round(energy * 18), articulation: 'legato' });
  }

  void token;
  return notes;
}

function cloneIntentForContext(intent: SongIntent, ctx: ContextualGenerationInput): SongIntent {
  const clone: SongIntent = {
    ...intent,
    sections: intent.sections.map((section) => ({ ...section })),
  };
  if (ctx.harmony.kind === 'explicit' && ctx.harmony.symbols.length > 0) {
    clone.explicitProgression = [...ctx.harmony.symbols];
    delete clone.harmonyFallbackReason;
  }
  return clone;
}

function applyContextualHarmony(
  plan: SectionHarmonyPlan,
  ctx: ContextualGenerationInput,
  bars: number
): SectionHarmonyPlan {
  if (ctx.harmony.kind !== 'constraint') {
    return plan;
  }
  const chords = [...plan.progression.chords];
  const gestureBars = new Set((ctx.gesture?.events ?? []).map((event) => event.barIndex));
  for (let bar = 0; bar < bars; bar++) {
    const pcs = ctx.harmony.pitchClassesByBar[bar];
    if (!pcs || pcs.length === 0) {
      continue;
    }
    if (ctx.relationship === 'match' && gestureBars.size > 0 && !gestureBars.has(bar)) {
      continue;
    }
    const existing = chords[bar];
    chords[bar] = {
      bar,
      chord: 'constraint',
      rootMidi: existing?.rootMidi ?? (pcs[0]! + 48),
      quality: existing?.quality ?? 'maj',
      chordNotes: pitchClassesToChordNotes(pcs, ctx.register.median),
      tension: existing?.tension ?? 0.3,
    };
  }
  return {
    ...plan,
    progression: {
      ...plan.progression,
      chords,
    },
  };
}

function pitchClassesToChordNotes(pcs: number[], registerCenter: number): number[] {
  return [...pcs]
    .sort((a, b) => a - b)
    .map((pc) => {
      const baseOctave = Math.round((registerCenter - pc) / 12);
      const candidate = pc + baseOctave * 12;
      if (Math.abs(candidate - registerCenter) <= 6) {
        return candidate;
      }
      const down = candidate - 12;
      const up = candidate + 12;
      return Math.abs(down - registerCenter) < Math.abs(up - registerCenter) ? down : up;
    })
    .filter((pitch) => pitch >= 36 && pitch <= 96);
}

function contextualSectionEnergy(base: number, ctx: ContextualGenerationInput): number {
  const fromVelocity = Math.max(0.2, Math.min(0.9, ctx.velocity.mean / 127));
  const fromDensity = Math.max(0.2, Math.min(0.9, ctx.density.notesPerBar / 6));
  return Math.max(0.2, Math.min(0.92, (base + fromVelocity + fromDensity) / 3));
}

function octaveFromRegister(medianPitch: number, role: GenerationRole): number {
  if (role === 'bass') return 2;
  const octave = Math.round(medianPitch / 12) - 2;
  return Math.max(2, Math.min(5, octave));
}

function densityMultiplierFromContext(ctx: ContextualGenerationInput): number {
  return Math.max(0.45, Math.min(1.6, ctx.density.notesPerBar / 4));
}

function voicingOptionsFromContext(ctx: ContextualGenerationInput): ChordVoicingOptions {
  const options: ChordVoicingOptions = {
    voicingStyle: styleFromContext(ctx),
    velocityScale: Math.max(0.55, Math.min(1.25, ctx.velocity.mean / 90)),
    registerCenter: ctx.register.median,
    toneCount: Math.max(2, Math.min(5, Math.round(ctx.density.notesPerBar / 1.4))),
  };
  if (ctx.relationship === 'match' && ctx.gesture && ctx.gesture.events.length > 0) {
    options.matchGesture = { events: ctx.gesture.events };
    const maxHint = Math.max(1, ...ctx.gesture.events.map((event) => event.toneHint));
    options.toneCount = Math.max(2, Math.min(4, maxHint + 1));
    return options;
  }
  const pattern = rhythmPatternFromOnsets(ctx);
  if (pattern) {
    options.rhythmPattern = pattern;
  }
  return options;
}

function styleFromContext(ctx: ContextualGenerationInput): ChordVoicingStyle {
  if (ctx.phraseHints && ctx.phraseHints.intervals.some((interval) => Math.abs(interval) >= 3)) {
    return ctx.density.notesPerBar > 4 ? 'arpeggio' : 'broken';
  }
  if (ctx.rhythmProfile.medianIOI >= 2 || ctx.density.notesPerBar < 2) {
    return 'sustained';
  }
  if (ctx.rhythmProfile.medianIOI >= 1) {
    return 'block';
  }
  if (ctx.density.notesPerBar >= 8) {
    return 'rhythmic';
  }
  return 'broken';
}

function rhythmPatternFromOnsets(ctx: ContextualGenerationInput): ChordVoicingOptions['rhythmPattern'] {
  const attacks = [...new Set(ctx.rhythmProfile.onsetBeats.map((beat) => {
    const inBar = ((beat % 4) + 4) % 4;
    return Math.round(inBar * 4) / 4;
  }))].sort((a, b) => a - b);
  if (attacks.length < 1) {
    return undefined;
  }
  const durations = attacks.map((attack, index) => {
    const next = attacks[index + 1] ?? attack + 1;
    return Math.max(0.2, Math.min(2, next - attack));
  });
  const vel = Math.max(0.4, Math.min(0.85, ctx.velocity.mean / 127));
  return {
    attacks,
    durations,
    velocities: attacks.map(() => vel),
  };
}

function isCopyOfReference(notes: GenNote[], ctx: ContextualGenerationInput): boolean {
  if (ctx.reference.notes.length === 0) {
    return false;
  }
  const generatedSig = noteSignature(notes.map((note) => ({ pitch: note.pitch, startBeat: note.startBeat })));
  const referenceSig = noteSignature(
    ctx.reference.notes.map((note) => ({
      pitch: note.pitch,
      startBeat: note.startTick / PPQ,
    }))
  );
  return generatedSig === referenceSig && generatedSig.length > 0;
}

/**
 * Regenerate from a patched intent, optionally scoped to specific tracks/sections.
 * Unscoped tracks/sections pass through unchanged when both targetTrackIds and
 * targetSectionIds are provided.
 */
export function regenerateFromIntent(params: RegenerateFromIntentParams) {
  const { intent, targetTrackIds, targetSectionIds } = params;
  const fullSong = generateSongFromIntent(intent, params.signal);
  const fullProject = applyProductionAutomationToProject(
    genSongToMusicProject(fullSong, 'Edited Song') as unknown as MusicProject,
    intent
  );

  if (!targetTrackIds && !targetSectionIds) {
    return { project: fullProject, intent, song: fullSong };
  }

  const filteredTracks = fullSong.tracks.map((track) => {
    if (targetTrackIds && !targetTrackIds.includes(track.id)) {
      return { ...track, clips: [] };
    }
    if (targetSectionIds) {
      return {
        ...track,
        clips: track.clips.filter((c) => targetSectionIds.includes(c.sectionId)),
      };
    }
    return track;
  });

  const filteredSong: GenSong = { ...fullSong, tracks: filteredTracks.filter((t) => t.clips.length > 0) };
  const filteredProject = applyProductionAutomationToProject(
    genSongToMusicProject(filteredSong, 'Edited Song') as unknown as MusicProject,
    intent
  );
  return { project: filteredProject, intent, song: filteredSong };
}

export function editSongWithPrompt(params: EditSongParams) {
  const interpretation = interpretNaturalLanguage(params.prompt);
  if (!interpretation) return null;

  return {
    patches: interpretation.patches,
    summary: interpretation.summary,
  };
}

export function applyEdits(intent: object, patches: unknown[]) {
  let currentIntent = { ...intent } as any;

  for (const patch of patches as any[]) {
    if (patch.type && patch.operations) {
      currentIntent = applyPatchToIntent(currentIntent, patch);
    }
  }

  const song = generateSongFromIntent(currentIntent);
  const project = applyProductionAutomationToProject(
    genSongToMusicProject(song, 'Edited Song') as unknown as MusicProject,
    currentIntent
  );

  return {
    project,
    intent: currentIntent,
    song,
  };
}
