import { generateSongFromIntent } from '../generator/SongGenerator';
import { genSongToMusicProject } from './adapter';
import { buildSongIntent } from '../song-brain/SongBrain';
import { compileMusicPlanToSongIntent, type MusicPlanCompileInput, type ExistingTrackRef } from './compileMusicPlan';
import { buildFullSongHarmonicPlan } from '../harmony/HarmonicArchitect';
import { interpretNaturalLanguage, applyPatchToIntent } from '../patch/PatchEngine';
import { buildArrangementPlan, getActiveTracksForSection } from '../arrangement/ArrangementEngine';
import { createGenToken } from '../prng';
import { applySectionHumanization } from '../humanization/Microtiming';
import { generateDrumTrack } from '../rhythm/GrooveEngine';
import { generateBassLine } from '../generator/BassLine';
import { generateChordVoicing, type ChordVoicingOptions, type ChordVoicingStyle } from '../generator/ChordVoicer';
import type { ContextualGenerationInput } from '../../services/musicalEditContext';
import { noteSignature } from '../../services/musicalEditContext';
import { generateTexturePad } from '../generator/TexturePad';
import { generateSectionPhrases, buildMotifSignature, phrasesToNotes } from '../melody/MelodyArchitect';
import type { SongIntent, GenNote, GenClip, GenSong, SectionHarmonyPlan } from '../types';
import type { SectionIntent, InstrumentRole } from '../types/song';
import { PPQ, type TrackType } from '../../common/types';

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
      return 'melody';
    case 'pads':
    case 'ambient':
    case 'ambient_pad':
    case 'synth':
    case 'fx':
    default:
      return 'texture';
  }
}

export interface GenerateClipsForProjectTrackParams {
  intent: SongIntent;
  track: { id: string; type: string };
  section: { id: string; type: string; startBar: number; length: number };
  densityMultiplier?: number;
  seed?: string | number;
  contextualInput?: ContextualGenerationInput;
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
  const ctx = params.contextualInput;
  const workingIntent = ctx ? cloneIntentForContext(params.intent, ctx) : params.intent;
  const intentSection = resolveIntentSection(workingIntent, params.section);
  if (!intentSection) {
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
  };

  const voicingOptions = ctx ? voicingOptionsFromContext(ctx) : undefined;
  let notes = generateNotesForRole(
    role,
    generationSection,
    workingIntent,
    harmonicPlan,
    generationTrack,
    token,
    voicingOptions
  );
  if (ctx && notes.length > 0 && isCopyOfReference(notes, ctx)) {
    const retryOptions: ChordVoicingOptions = {
      ...voicingOptions,
      voicingStyle: voicingOptions?.voicingStyle === 'broken' ? 'rhythmic' : 'broken',
    };
    notes = generateNotesForRole(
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

  const humanized = applySectionHumanization(
    notes,
    generationSection.energy,
    generationSection.startBar,
    `${token}:human-${generationSection.id}-${params.track.id}`,
    params.intent.genre,
    role,
  );
  notes = notes.map((note, index) => ({
    ...note,
    startBeat: humanized[index]?.startBeat ?? note.startBeat,
    duration: humanized[index]?.duration ?? note.duration,
    velocity: humanized[index]?.velocity ?? note.velocity,
  }));

  const offsetNotes = notes.map((note) => ({
    ...note,
    startBeat: note.startBeat + (params.section.startBar - 1) * 4,
  })).sort((left, right) => left.startBeat - right.startBeat);

  return [{
    trackId: params.track.id,
    sectionId: params.section.id,
    startBar: params.section.startBar,
    length: params.section.length,
    notes: offsetNotes,
    type: 'midi',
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

  const song = generateSongFromIntent(intent);
  const project = genSongToMusicProject(song, `${params.genre} Song`);

  return {
    project,
    intent,
    song,
    dna: song.dna,
  };
}

function notesToGenNotes(notes: { pitch: number; startBeat: number; duration: number; velocity: number }[], channel: number, token: string): GenNote[] {
  return notes.map((n, i) => ({
    pitch: n.pitch,
    startBeat: n.startBeat,
    duration: n.duration,
    velocity: n.velocity,
    channel,
    id: `${token}-note-${i}`,
  }));
}

/**
 * Generate MIDI for a single track in a bounded bar range.
 * Returns GenClip[] scoped to sections overlapping the range.
 */
export function generateTrackRange(params: GenerateTrackRangeParams): GenClip[] {
  const { intent, trackId, startBar, lengthBars, seed } = params;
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

    let notes = generateNotesForRole(track.role, section, intent, harmonicPlan, track, token);

    if (notes.length > 0) {
      const humanized = applySectionHumanization(
        notes, section.energy, section.startBar,
        `${token}:human-${section.id}-${track.id}`,
        intent.genre, track.role,
      );
      notes = notes.map((n, i) => ({
        ...n,
        startBeat: humanized[i]?.startBeat ?? n.startBeat,
        duration: humanized[i]?.duration ?? n.duration,
        velocity: humanized[i]?.velocity ?? n.velocity,
      }));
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

function generateNotesForRole(
  role: string,
  section: SongIntent['sections'][number],
  intent: SongIntent,
  harmonicPlan: SectionHarmonyPlan,
  track: { id: string; channel: number; octave: number; densityMultiplier: number },
  token: string,
  voicingOptions?: ChordVoicingOptions
): GenNote[] {
  switch (role) {
    case 'rhythm':
      return notesToGenNotes(
        generateDrumTrack(section.length, section.type, section.energy, intent.genre, `${token}:drums-${section.id}`),
        track.channel, `${token}:drums-${section.id}`
      );
    case 'bass':
      return notesToGenNotes(
        generateBassLine(section.length, section.energy, harmonicPlan, intent, `${token}:bass-${section.id}`),
        track.channel, `${token}:bass-${section.id}`
      );
    case 'harmony':
      return notesToGenNotes(
        generateChordVoicing(
          section.length,
          section.energy,
          harmonicPlan,
          intent,
          track.octave,
          `${token}:chords-${section.id}`,
          voicingOptions
        ),
        track.channel, `${token}:chords-${section.id}`
      );
    case 'melody': {
      const motifIdx = Math.floor(section.index / 2) % intent.motifs.length;
      const motifSeed = intent.motifs[motifIdx]?.seed ?? intent.seed;
      const motif = buildMotifSignature(`melody-${section.id}-${motifSeed}`, 6);
      const scaleRoot = intent.scale.length > 0 ? (intent.scale[0] ?? 0) : 0;
      const basePitch = scaleRoot + 60;
      const phrases = generateSectionPhrases(
        section.type, section.length, motif, basePitch, track.octave,
        intent.scale, track.densityMultiplier, `${token}:melody-${section.id}`,
        harmonicPlan,
      );
      return notesToGenNotes(phrasesToNotes(phrases), track.channel, `${token}:melody-${section.id}`);
    }
    case 'texture':
      return notesToGenNotes(
        generateTexturePad(section.length, section.energy, harmonicPlan, intent, `${token}:pad-${section.id}`),
        track.channel, `${token}:pad-${section.id}`
      );
    case 'fx':
      if (section.dominantRole === 'climax' || section.dominantRole === 'release') {
        const motifIdx = Math.floor(section.index / 2) % intent.motifs.length;
        const motifSeed = intent.motifs[motifIdx]?.seed ?? intent.seed;
        const motif = buildMotifSignature(`melody-${section.id}-${motifSeed}`, 6);
        const scaleRoot = intent.scale.length > 0 ? (intent.scale[0] ?? 0) : 0;
        const basePitch = scaleRoot + 60;
        const phrases = generateSectionPhrases(
          section.type, section.length, motif, basePitch, track.octave + 1,
          intent.scale, 0.3, `${token}:melody-${section.id}`,
          harmonicPlan,
        );
        return notesToGenNotes(phrasesToNotes(phrases), track.channel, `${token}:melody-${section.id}`);
      }
      return [];
    default:
      return [];
  }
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
  const fullSong = generateSongFromIntent(intent);
  const fullProject = genSongToMusicProject(fullSong, 'Edited Song');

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
  const filteredProject = genSongToMusicProject(filteredSong, 'Edited Song');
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
  const project = genSongToMusicProject(song, 'Edited Song');

  return {
    project,
    intent: currentIntent,
    song,
  };
}
