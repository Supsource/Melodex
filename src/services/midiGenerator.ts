import type {
  ArrangementSection,
  JsonValue,
  MidiClip,
  MidiNoteEvent,
  MusicProject,
  Track,
  TrackMidiData
} from '../common/types';

interface ArrangementSectionConfig {
  section: ArrangementSection;
  barStart: number;
  barLength: number;
}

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
}

interface GenerateMidiOptions {
  style: 'lofi' | 'hiphop' | 'cinematic';
  targetTrackIds?: string[];
  targetSections?: ArrangementSection[];
  intensity?: number;
  noteDensity?: number;
  drumComplexity?: number;
  mood?: 'chill' | 'focused' | 'emotional' | 'energetic';
  harmonicStyle?: 'standard' | 'jazzy';
  recipe?: GenerationRecipe;
}

interface TrackGenerationState {
  style: 'lofi' | 'hiphop' | 'cinematic';
  mood: 'chill' | 'focused' | 'emotional' | 'energetic';
  harmonicStyle: 'standard' | 'jazzy';
  intensity: number;
  noteDensity: number;
  drumComplexity: number;
  registerHint: 'low' | 'mid' | 'high';
  recipe: GenerationRecipe;
}

const SECTION_ORDER: ArrangementSection[] = ['intro', 'verse', 'chorus', 'bridge', 'outro'];

const NOTE_TO_SEMITONE: Record<string, number> = {
  C: 0,
  'C#': 1,
  Db: 1,
  D: 2,
  'D#': 3,
  Eb: 3,
  E: 4,
  F: 5,
  'F#': 6,
  Gb: 6,
  G: 7,
  'G#': 8,
  Ab: 8,
  A: 9,
  'A#': 10,
  Bb: 10,
  B: 11
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function normalizeNumber(value: unknown, fallback: number, min = 0.1, max = 1): number {
  return typeof value === 'number' && Number.isFinite(value) ? clamp(value, min, max) : fallback;
}

function normalizeStringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }

  const values = value.filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0);
  return values.length > 0 ? values : undefined;
}

function normalizeNumberArray(value: unknown): number[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }

  const values = value.filter((entry): entry is number => typeof entry === 'number' && Number.isFinite(entry));
  return values.length > 0 ? values : undefined;
}

function mergeRecipe(base: GenerationRecipe, patch: GenerationRecipe): GenerationRecipe {
  const mergedSections =
    base.sections || patch.sections
      ? Object.fromEntries(
          SECTION_ORDER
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

function velocityProfileFromArray(values: number[], trackType: Track['type']): VelocityProfileRecipe {
  if (trackType === 'drums') return { drums: values };
  if (trackType === 'bass') return { bass: values };
  if (trackType === 'piano') return { chords: values };
  return { texture: values };
}

function recipeFromMidiData(midiData: TrackMidiData | undefined, trackType: Track['type']): GenerationRecipe {
  const velocityArray = normalizeNumberArray(midiData?.velocityProfile);

  return {
    ...(Array.isArray(midiData?.chordProgression) ? { progression: midiData.chordProgression } : {}),
    ...(typeof midiData?.chordStyle === 'string' ? { chordStyle: midiData.chordStyle } : {}),
    ...(typeof midiData?.bassStyle === 'string' ? { bassStyle: midiData.bassStyle } : {}),
    ...(typeof midiData?.padStyle === 'string' ? { padStyle: midiData.padStyle } : {}),
    ...(typeof midiData?.melodyIdea === 'string' ? { melodyIdea: midiData.melodyIdea } : {}),
    ...(midiData?.drumPattern && typeof midiData.drumPattern === 'object' ? { drumPattern: midiData.drumPattern as DrumPatternRecipe } : {}),
    ...(velocityArray ? { velocityProfile: velocityProfileFromArray(velocityArray, trackType) } : {}),
    ...(!velocityArray && midiData?.velocityProfile && typeof midiData.velocityProfile === 'object'
      ? { velocityProfile: midiData.velocityProfile as VelocityProfileRecipe }
      : {}),
    ...(midiData?.sections && typeof midiData.sections === 'object' ? { sections: midiData.sections as Partial<Record<ArrangementSection, SectionRecipe>> } : {})
  };
}

function recipeFromProject(project: MusicProject): GenerationRecipe {
  const progression = normalizeStringArray(project.metadata.chordProgression);

  return {
    ...(progression ? { progression } : {}),
    ...(typeof project.metadata.chordStyle === 'string' ? { chordStyle: project.metadata.chordStyle } : {}),
    ...(typeof project.metadata.bassStyle === 'string' ? { bassStyle: project.metadata.bassStyle } : {}),
    ...(typeof project.metadata.padStyle === 'string' ? { padStyle: project.metadata.padStyle } : {}),
    ...(typeof project.metadata.melodyIdea === 'string' ? { melodyIdea: project.metadata.melodyIdea } : {}),
    ...(project.metadata.drumPattern && typeof project.metadata.drumPattern === 'object' ? { drumPattern: project.metadata.drumPattern as DrumPatternRecipe } : {}),
    ...(project.metadata.velocityProfile && typeof project.metadata.velocityProfile === 'object' ? { velocityProfile: project.metadata.velocityProfile as VelocityProfileRecipe } : {}),
    ...(project.metadata.sections && typeof project.metadata.sections === 'object' ? { sections: project.metadata.sections as Partial<Record<ArrangementSection, SectionRecipe>> } : {})
  };
}

function parseKey(key: string): { tonic: string; isMinor: boolean } {
  const normalized = key.trim() || 'A Minor';
  const [tonicRaw, modeRaw] = normalized.split(/\s+/);
  const tonic = NOTE_TO_SEMITONE[tonicRaw ?? 'A'] !== undefined ? tonicRaw ?? 'A' : 'A';
  const isMinor = modeRaw?.toLowerCase().includes('minor') ?? true;
  return { tonic, isMinor };
}

function midiToPitch(midi: number): string {
  const noteNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  return `${noteNames[((midi % 12) + 12) % 12] ?? 'C'}${Math.floor(midi / 12) - 1}`;
}

function note(midi: number, time: number, duration: number, velocity: number): MidiNoteEvent {
  return { id: crypto.randomUUID(), midi, pitch: midiToPitch(midi), time, duration, velocity: clamp(velocity, 0.12, 1) };
}

function getRootMidi(tonic: string, octave: number): number {
  return 12 * (octave + 1) + (NOTE_TO_SEMITONE[tonic] ?? 9);
}

function parseChordSymbol(symbol: string, key: ReturnType<typeof parseKey>, octave: number): number[] {
  const match = symbol.trim().match(/^([A-G](?:#|b)?)(maj|min|m|dim|aug|sus2|sus4|add)?(\d+)?([#b]\d+)?(?:\/([A-G](?:#|b)?))?$/i);

  if (!match) {
    const root = getRootMidi(key.tonic, octave);
    return [root, root + (key.isMinor ? 3 : 4), root + 7];
  }

  const [, rootToken = key.tonic, qualityToken, extensionToken, alterationToken, slashToken] = match;
  const rootName = rootToken[0]?.toUpperCase() + rootToken.slice(1);
  const rootMidi = 12 * (octave + 1) + (NOTE_TO_SEMITONE[rootName] ?? NOTE_TO_SEMITONE[key.tonic] ?? 9);
  const quality = (qualityToken ?? '').toLowerCase();
  const intervals = quality === 'dim'
    ? [0, 3, 6]
    : quality === 'aug'
      ? [0, 4, 8]
      : quality === 'sus2'
        ? [0, 2, 7]
        : quality === 'sus4'
          ? [0, 5, 7]
          : quality === 'min' || quality === 'm'
            ? [0, 3, 7]
            : [0, 4, 7];

  const notes = [...intervals];
  const extension = extensionToken ? Number(extensionToken) : 0;

  if (extension >= 7) notes.push(quality === 'min' || quality === 'm' ? 10 : 11);
  if (extension >= 9) notes.push(14);
  if (extension >= 11) notes.push(17);
  if (extension >= 13) notes.push(21);
  if (quality === 'add' && extension === 9) notes.push(14);
  if (alterationToken === '#9') notes.push(15);
  if (alterationToken === 'b9') notes.push(13);

  const voiced = notes.map((interval) => rootMidi + interval).sort((a, b) => a - b);

  if (slashToken) {
    const bassName = slashToken[0]?.toUpperCase() + slashToken.slice(1);
    const bassSemitone = NOTE_TO_SEMITONE[bassName];
    if (bassSemitone !== undefined) voiced.unshift(12 * octave + bassSemitone);
  }

  return voiced;
}

function getFallbackProgression(key: ReturnType<typeof parseKey>, harmonicStyle: 'standard' | 'jazzy'): string[] {
  const tonic = key.isMinor ? `${key.tonic}m` : key.tonic;
  if (harmonicStyle === 'jazzy') {
    return key.isMinor ? [`${tonic}9`, 'Dm9', 'G13', 'Cmaj7'] : [`${tonic}maj9`, 'E7#9', 'Am9', 'D13'];
  }
  return key.isMinor ? [`${tonic}m7`, 'Fmaj7', 'Cmaj7', 'G7'] : [`${tonic}maj7`, 'Am7', 'Dm7', 'G7'];
}

function defaultSectionLengths(durationBars: number): Record<ArrangementSection, number> {
  if (durationBars <= 20) {
    return { intro: 4, verse: 8, chorus: 8, bridge: 0, outro: 0 };
  }

  return { intro: 4, verse: 8, chorus: 8, bridge: 4, outro: Math.max(4, durationBars - 24) };
}

function resolveArrangement(project: MusicProject): ArrangementSectionConfig[] {
  const sections = project.metadata.sections && typeof project.metadata.sections === 'object'
    ? project.metadata.sections as Partial<Record<ArrangementSection, SectionRecipe>>
    : {};
  const defaults = defaultSectionLengths(project.durationBars);
  let barStart = 1;
  const arrangement: ArrangementSectionConfig[] = [];

  for (const section of SECTION_ORDER) {
    const configuredLength = sections[section]?.durationBars;
    const barLength = Math.max(0, Math.round(configuredLength ?? defaults[section] ?? 0));

    if (barLength <= 0) {
      continue;
    }

    arrangement.push({ section, barStart, barLength });
    barStart += barLength;
  }

  if (arrangement.length === 0) {
    arrangement.push({ section: 'verse', barStart: 1, barLength: Math.max(8, project.durationBars) });
  }

  return arrangement;
}

function sectionDefaults(section: ArrangementSection): SectionRecipe {
  if (section === 'intro') return { intensity: 0.42, noteDensity: 0.48, drumComplexity: 0.4, velocityScale: 0.82 };
  if (section === 'chorus') return { intensity: 0.92, noteDensity: 0.88, drumComplexity: 0.86, velocityScale: 1.08 };
  if (section === 'bridge') return { intensity: 0.7, noteDensity: 0.62, drumComplexity: 0.55, velocityScale: 0.96 };
  if (section === 'outro') return { intensity: 0.46, noteDensity: 0.42, drumComplexity: 0.36, velocityScale: 0.78 };
  return { intensity: 0.68, noteDensity: 0.66, drumComplexity: 0.6, velocityScale: 0.94 };
}

function normalizePatternSteps(value: number[] | undefined): number[] {
  return (value ?? []).filter((step) => Number.isFinite(step)).sort((a, b) => a - b);
}

function trackGenerationState(track: Track, project: MusicProject, options: GenerateMidiOptions): TrackGenerationState {
  const projectRecipe = mergeRecipe(recipeFromProject(project), options.recipe ?? {});
  const trackRecipe = mergeRecipe(projectRecipe, recipeFromMidiData(track.midiData, track.type));

  return {
    style: track.midiData?.template ?? options.style,
    mood: (track.midiData?.mood ?? options.mood ?? project.metadata.mood ?? 'chill') as TrackGenerationState['mood'],
    harmonicStyle: track.midiData?.harmonicStyle === 'jazzy'
      ? 'jazzy'
      : options.harmonicStyle === 'jazzy' || project.metadata.harmonicStyle === 'jazzy'
        ? 'jazzy'
        : 'standard',
    intensity: normalizeNumber(track.midiData?.intensity, options.intensity ?? 0.72),
    noteDensity: normalizeNumber(track.midiData?.noteDensity, options.noteDensity ?? 0.58),
    drumComplexity: normalizeNumber(track.midiData?.drumComplexity, options.drumComplexity ?? 0.56),
    registerHint: track.midiData?.registerHint === 'low' || track.midiData?.registerHint === 'mid' || track.midiData?.registerHint === 'high'
      ? track.midiData.registerHint
      : 'mid',
    recipe: trackRecipe
  };
}

function sectionState(base: TrackGenerationState, section: ArrangementSection): TrackGenerationState {
  const defaults = sectionDefaults(section);
  const configured = base.recipe.sections?.[section] ?? {};
  const intensity = clamp(base.intensity * (configured.intensity ?? defaults.intensity ?? 0.7), 0.1, 1);
  const noteDensity = clamp(base.noteDensity * (configured.noteDensity ?? defaults.noteDensity ?? 0.7), 0.1, 1);
  const drumComplexity = clamp(base.drumComplexity * (configured.drumComplexity ?? defaults.drumComplexity ?? 0.6), 0.1, 1);
  const velocityScale = configured.velocityScale ?? defaults.velocityScale ?? 1;
  const drumPattern = base.recipe.drumPattern
    ? { ...base.recipe.drumPattern, ...(typeof configured.swing === 'number' ? { swing: configured.swing } : {}) }
    : base.recipe.drumPattern;

  const velocityProfile = base.recipe.velocityProfile
    ? {
        ...(base.recipe.velocityProfile.drums ? { drums: base.recipe.velocityProfile.drums.map((value) => clamp(value * velocityScale, 0.18, 1)) } : {}),
        ...(base.recipe.velocityProfile.chords ? { chords: base.recipe.velocityProfile.chords.map((value) => clamp(value * velocityScale, 0.18, 1)) } : {}),
        ...(base.recipe.velocityProfile.bass ? { bass: base.recipe.velocityProfile.bass.map((value) => clamp(value * velocityScale, 0.18, 1)) } : {}),
        ...(base.recipe.velocityProfile.texture ? { texture: base.recipe.velocityProfile.texture.map((value) => clamp(value * velocityScale, 0.18, 1)) } : {})
      }
    : undefined;

  return {
    ...base,
    intensity,
    noteDensity,
    drumComplexity,
    recipe: mergeRecipe(base.recipe, {
      ...(drumPattern ? { drumPattern } : {}),
      ...(velocityProfile ? { velocityProfile } : {})
    })
  };
}

function createClip(section: ArrangementSectionConfig, pattern: string, notes: MidiNoteEvent[]): MidiClip {
  return {
    id: crypto.randomUUID(),
    section: section.section,
    barStart: section.barStart,
    barLength: section.barLength,
    pattern,
    notes,
    updatedAt: new Date().toISOString()
  };
}

function noteCount(clips: MidiClip[]): number {
  return clips.reduce((total, clip) => total + clip.notes.length, 0);
}

function humanizeVelocity(base: number, lane: number, spread = 0.05): number {
  const offset = ((lane % 3) - 1) * spread;
  return clamp(base + offset, 0.18, 1);
}

function swingTime(step: number, swing: number): number {
  const fractional = step % 1;
  return Math.abs(fractional - 0.5) < 0.001 || Math.abs(fractional - 0.25) < 0.001 || Math.abs(fractional - 0.75) < 0.001
    ? step + swing * 0.12
    : step;
}

function defaultDrumPattern(density: number, complexity: number): DrumPatternRecipe {
  const busy = density + complexity > 1.25;
  return {
    kick: busy ? [0, 0.75, 1.5, 2.5, 3.25] : density > 0.58 ? [0, 1.5, 2.75] : [0, 2.5],
    snare: [1, 3],
    hat: busy ? [0, 0.5, 0.75, 1, 1.5, 1.75, 2, 2.5, 2.75, 3, 3.5, 3.75] : [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5],
    ghostSnare: complexity > 0.56 ? [2.875, 3.25] : [],
    swing: 0.12
  };
}

function generateDrumNotes(section: ArrangementSectionConfig, state: TrackGenerationState): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const density = clamp(state.noteDensity, 0.1, 1);
  const complexity = clamp(state.drumComplexity, 0.1, 1);
  const pattern = { ...defaultDrumPattern(density, complexity), ...(state.recipe.drumPattern ?? {}) };
  const kick = normalizePatternSteps(pattern.kick);
  const snare = normalizePatternSteps(pattern.snare);
  const hat = normalizePatternSteps(pattern.hat);
  const ghostSnare = normalizePatternSteps(pattern.ghostSnare);
  const swing = typeof pattern.swing === 'number' ? pattern.swing : 0.12;
  const velocities = state.recipe.velocityProfile?.drums ?? [0.78, 0.64, 0.52];

  for (let bar = 0; bar < section.barLength; bar += 1) {
    const barTime = section.barStart - 1 + bar;

    kick.forEach((step, index) => {
      notes.push(note(36, barTime + swingTime(step, swing), 0.18, humanizeVelocity((velocities[0] ?? 0.78) * state.intensity, index)));
    });

    snare.forEach((step, index) => {
      notes.push(note(38, barTime + swingTime(step, swing), 0.16, humanizeVelocity((velocities[1] ?? 0.64) * state.intensity, index, 0.04)));
    });

    ghostSnare.forEach((step, index) => {
      notes.push(note(37, barTime + swingTime(step, swing), 0.1, humanizeVelocity((velocities[2] ?? 0.5) * state.intensity, index, 0.03)));
    });

    hat.forEach((step, index) => {
      const pitch = complexity > 0.75 && index % 6 === 5 ? 46 : 42;
      const velocity = clamp((velocities[2] ?? 0.52) + (index % 2 === 0 ? 0.08 : -0.03) + complexity * 0.08, 0.2, 0.95);
      notes.push(note(pitch, barTime + swingTime(step, swing), pitch === 46 ? 0.16 : 0.08, velocity));
    });

    if (complexity > 0.72 && section.section === 'chorus') {
      [3.25, 3.5, 3.75].forEach((step, index) => {
        notes.push(note(index === 2 ? 43 : 38, barTime + swingTime(step, swing), 0.08, clamp(0.62 + complexity * 0.18, 0.24, 0.96)));
      });
    }
  }

  return notes;
}

function generateBassNotes(section: ArrangementSectionConfig, state: TrackGenerationState, key: ReturnType<typeof parseKey>, progression: string[]): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const octave = state.registerHint === 'high' ? 2 : 1;
  const velocities = state.recipe.velocityProfile?.bass ?? [0.72, 0.6, 0.52];
  const bassStyle = state.recipe.bassStyle?.toLowerCase() ?? '';

  for (let bar = 0; bar < section.barLength; bar += 1) {
    const chord = parseChordSymbol(progression[bar % progression.length] ?? progression[0] ?? `${key.tonic}m7`, key, octave);
    const root = chord[0] ?? getRootMidi(key.tonic, octave);
    const third = chord[1] ?? root + 3;
    const fifth = chord[2] ?? root + 7;
    const seventh = chord[3] ?? root + 10;
    const time = section.barStart - 1 + bar;

    notes.push(note(root, time, 0.48, velocities[0] ?? 0.72));
    if (state.noteDensity > 0.5) notes.push(note(bassStyle.includes('third') ? third : fifth, time + 0.5, 0.22, velocities[1] ?? 0.6));
    if (state.harmonicStyle === 'jazzy' || bassStyle.includes('passing')) notes.push(note(seventh, time + 0.75, 0.16, velocities[2] ?? 0.5));
  }

  return notes;
}

function generateChordNotes(section: ArrangementSectionConfig, state: TrackGenerationState, key: ReturnType<typeof parseKey>, progression: string[]): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const octave = state.registerHint === 'low' ? 2 : state.registerHint === 'high' ? 4 : 3;
  const velocities = state.recipe.velocityProfile?.chords ?? [0.66, 0.56, 0.5, 0.44];

  for (let bar = 0; bar < section.barLength; bar += 2) {
    const symbol = progression[Math.floor(bar / 2) % progression.length] ?? progression[0] ?? `${key.tonic}m7`;
    const chord = parseChordSymbol(symbol, key, octave);
    const voiced = state.harmonicStyle === 'jazzy'
      ? [((chord[0] ?? 48) - 12), ...(chord.slice(1).map((midi, index) => midi + (index >= 2 ? 12 : 0)))]
      : chord.slice(0, 3);
    const time = section.barStart - 1 + bar;
    const duration = state.harmonicStyle === 'jazzy' ? 1.75 : 1.55;

    voiced.forEach((midi, index) => {
      notes.push(note(midi, time, duration, clamp((velocities[index] ?? velocities[velocities.length - 1] ?? 0.44) * state.intensity, 0.22, 0.95)));
    });
  }

  return notes;
}

function generateTextureNotes(section: ArrangementSectionConfig, state: TrackGenerationState, key: ReturnType<typeof parseKey>, progression: string[]): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const velocities = state.recipe.velocityProfile?.texture ?? [0.38, 0.32, 0.28];
  const padStyle = state.recipe.padStyle?.toLowerCase() ?? '';

  for (let bar = 0; bar < section.barLength; bar += 4) {
    const chord = parseChordSymbol(progression[Math.floor(bar / 4) % progression.length] ?? progression[0] ?? `${key.tonic}m7`, key, 5);
    const time = section.barStart - 1 + bar;
    const duration = padStyle.includes('slow attack') ? 3.6 : 2.8;

    chord.slice(1, 4).forEach((midi, index) => {
      notes.push(note(padStyle.includes('wide') ? midi + 12 : midi, time, duration, velocities[index] ?? 0.28));
    });
  }

  return notes;
}

function generateFxNotes(section: ArrangementSectionConfig, key: ReturnType<typeof parseKey>): MidiNoteEvent[] {
  const root = getRootMidi(key.tonic, 5);
  return [
    note(root + 7, section.barStart - 1, 0.75, 0.32),
    note(root + 12, section.barStart - 1 + Math.max(0.5, section.barLength - 0.5), 0.5, 0.24)
  ];
}

function clipPatternName(track: Track, section: ArrangementSectionConfig, state: TrackGenerationState): string {
  if (track.type === 'drums') {
    const pattern = state.recipe.drumPattern ?? {};
    return `ai-${section.section}-drums-k${pattern.kick?.length ?? 0}-s${pattern.snare?.length ?? 0}-h${pattern.hat?.length ?? 0}`;
  }

  if (track.type === 'piano') {
    const progression = state.recipe.progression ?? [];
    return `ai-${section.section}-${state.harmonicStyle}-${progression[Math.floor((section.barStart - 1) / 2) % Math.max(progression.length, 1)] ?? 'chords'}`;
  }

  return `ai-${section.section}-${track.type}`;
}

function buildSectionClip(track: Track, section: ArrangementSectionConfig, baseState: TrackGenerationState, key: ReturnType<typeof parseKey>, progression: string[]): MidiClip {
  const state = sectionState(baseState, section.section);
  const pattern = clipPatternName(track, section, state);

  if (track.type === 'drums') return createClip(section, pattern, generateDrumNotes(section, state));
  if (track.type === 'bass') return createClip(section, pattern, generateBassNotes(section, state, key, progression));
  if (track.type === 'piano') return createClip(section, pattern, generateChordNotes(section, state, key, progression));
  if (track.type === 'synth' || track.type === 'strings' || track.type === 'vocals') return createClip(section, pattern, generateTextureNotes(section, state, key, progression));
  return createClip(section, pattern, generateFxNotes(section, key));
}

function mergeClips(existing: MidiClip[], incoming: MidiClip[], targetSections?: ArrangementSection[]): MidiClip[] {
  if (!targetSections || targetSections.length === 0) {
    return incoming;
  }

  const keep = existing.filter((clip) => !targetSections.includes(clip.section));
  return [...keep, ...incoming].sort((a, b) => a.barStart - b.barStart);
}

export function ensureArrangement(project: MusicProject): ArrangementSectionConfig[] {
  const arrangement = resolveArrangement(project);
  project.metadata.arrangement = arrangement.map((section) => ({
    section: section.section,
    barStart: section.barStart,
    barLength: section.barLength
  })) as JsonValue;
  return arrangement;
}

export function generateProjectMidi(project: MusicProject, options: GenerateMidiOptions): MusicProject {
  const arrangement = ensureArrangement(project);
  const key = parseKey(project.key);
  const sections = options.targetSections?.length ? arrangement.filter((section) => options.targetSections?.includes(section.section)) : arrangement;

  const tracks = project.tracks.map((track) => {
    if (options.targetTrackIds?.length && !options.targetTrackIds.includes(track.id)) {
      return track;
    }

    const state = trackGenerationState(track, project, options);
    const progression = state.recipe.progression && state.recipe.progression.length > 0
      ? state.recipe.progression
      : getFallbackProgression(key, state.harmonicStyle);
    const generatedClips = sections.map((section) => buildSectionClip(track, section, state, key, progression));
    const previousCount = noteCount(track.midiData?.clips ?? []);
    const nextCount = noteCount(generatedClips);

    console.log(`Generated chord progression: ${progression.join(' -> ')}`);
    console.log(`Track "${track.name}" section note count ${previousCount} -> ${nextCount}`);

    return {
      ...track,
      midiData: {
        clips: mergeClips(track.midiData?.clips ?? [], generatedClips, options.targetSections),
        template: state.style,
        noteDensity: state.noteDensity,
        intensity: state.intensity,
        drumComplexity: state.drumComplexity,
        registerHint: state.registerHint,
        mood: state.mood,
        harmonicStyle: state.harmonicStyle,
        ...(state.recipe.progression ? { chordProgression: state.recipe.progression } : {}),
        ...(state.recipe.drumPattern ? { drumPattern: state.recipe.drumPattern as JsonValue } : {}),
        ...(state.recipe.velocityProfile ? { velocityProfile: state.recipe.velocityProfile as JsonValue } : {}),
        ...(state.recipe.bassStyle ? { bassStyle: state.recipe.bassStyle } : {}),
        ...(state.recipe.padStyle ? { padStyle: state.recipe.padStyle } : {}),
        ...(state.recipe.chordStyle ? { chordStyle: state.recipe.chordStyle } : {}),
        ...(state.recipe.melodyIdea ? { melodyIdea: state.recipe.melodyIdea } : {}),
        ...(state.recipe.sections ? { sections: state.recipe.sections as JsonValue } : {})
      }
    };
  });

  const resolvedProgression = normalizeStringArray(project.metadata.chordProgression)
    ?? options.recipe?.progression
    ?? getFallbackProgression(key, options.harmonicStyle ?? 'standard');

  console.log('Per-track note counts: ' + JSON.stringify(
    tracks.map((track) => ({
      name: track.name,
      notes: noteCount(track.midiData?.clips ?? []),
      clips: track.midiData?.clips.map((clip) => ({ section: clip.section, pattern: clip.pattern, notes: clip.notes.length }))
    }))
  ));

  return {
    ...project,
    tracks,
    metadata: {
      ...project.metadata,
      style: options.style,
      mood: options.mood ?? project.metadata.mood ?? 'chill',
      harmonicStyle: options.harmonicStyle ?? project.metadata.harmonicStyle ?? 'standard',
      intensity: options.intensity ?? project.metadata.intensity ?? 0.72,
      noteDensity: options.noteDensity ?? project.metadata.noteDensity ?? 0.58,
      drumComplexity: options.drumComplexity ?? project.metadata.drumComplexity ?? 0.56,
      chordProgression: resolvedProgression,
      ...(options.recipe?.sections ? { sections: options.recipe.sections as JsonValue } : typeof project.metadata.sections === 'object' ? { sections: project.metadata.sections } : {}),
      ...((options.recipe?.drumPattern ?? project.metadata.drumPattern) && typeof (options.recipe?.drumPattern ?? project.metadata.drumPattern) === 'object'
        ? { drumPattern: (options.recipe?.drumPattern ?? project.metadata.drumPattern) as JsonValue }
        : {}),
      ...((options.recipe?.velocityProfile ?? project.metadata.velocityProfile) && typeof (options.recipe?.velocityProfile ?? project.metadata.velocityProfile) === 'object'
        ? { velocityProfile: (options.recipe?.velocityProfile ?? project.metadata.velocityProfile) as JsonValue }
        : {}),
      ...(typeof (options.recipe?.bassStyle ?? project.metadata.bassStyle) === 'string' ? { bassStyle: (options.recipe?.bassStyle ?? project.metadata.bassStyle) as string } : {}),
      ...(typeof (options.recipe?.chordStyle ?? project.metadata.chordStyle) === 'string' ? { chordStyle: (options.recipe?.chordStyle ?? project.metadata.chordStyle) as string } : {}),
      ...(typeof (options.recipe?.padStyle ?? project.metadata.padStyle) === 'string' ? { padStyle: (options.recipe?.padStyle ?? project.metadata.padStyle) as string } : {}),
      ...(typeof (options.recipe?.melodyIdea ?? project.metadata.melodyIdea) === 'string' ? { melodyIdea: (options.recipe?.melodyIdea ?? project.metadata.melodyIdea) as string } : {})
    }
  };
}
