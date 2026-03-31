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

interface GenerateMidiOptions {
  style: 'lofi' | 'hiphop' | 'cinematic';
  targetTrackIds?: string[];
  targetSections?: ArrangementSection[];
  intensity?: number;
  noteDensity?: number;
  mood?: 'chill' | 'focused' | 'emotional' | 'energetic';
  harmonicStyle?: 'standard' | 'jazzy';
  recipe?: GenerationRecipe;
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

interface GenerationRecipe {
  progression?: string[];
  chordStyle?: string;
  drumPattern?: DrumPatternRecipe;
  bassStyle?: string;
  padStyle?: string;
  melodyIdea?: string;
  velocityProfile?: VelocityProfileRecipe;
}

interface StyleProfile {
  bassOctave: number;
  hatEvery: number;
  chordOctave: number;
  includeSeventh: boolean;
  patternName: string;
  swing: number;
}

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

const STYLE_PROFILES: Record<GenerateMidiOptions['style'], StyleProfile> = {
  lofi: {
    bassOctave: 1,
    hatEvery: 0.5,
    chordOctave: 3,
    includeSeventh: true,
    patternName: 'dusty-loop',
    swing: 0.14
  },
  hiphop: {
    bassOctave: 1,
    hatEvery: 0.25,
    chordOctave: 3,
    includeSeventh: false,
    patternName: 'boom-bap',
    swing: 0.08
  },
  cinematic: {
    bassOctave: 2,
    hatEvery: 1,
    chordOctave: 4,
    includeSeventh: true,
    patternName: 'score-bed',
    swing: 0.02
  }
};

const SECTION_ORDER: ArrangementSectionConfig[] = [
  { section: 'intro', barStart: 1, barLength: 4 },
  { section: 'verse', barStart: 5, barLength: 8 },
  { section: 'chorus', barStart: 13, barLength: 8 },
  { section: 'bridge', barStart: 21, barLength: 4 },
  { section: 'outro', barStart: 25, barLength: 8 }
];

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function parseKey(key: string): { tonic: string; isMinor: boolean; scale: number[] } {
  const normalized = key.trim() || 'A Minor';
  const [tonicRaw, modeRaw] = normalized.split(/\s+/);
  const tonicCandidate = tonicRaw ?? 'A';
  const tonic = NOTE_TO_SEMITONE[tonicCandidate] !== undefined ? tonicCandidate : 'A';
  const isMinor = modeRaw?.toLowerCase().includes('minor') ?? true;

  return {
    tonic,
    isMinor,
    scale: isMinor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11]
  };
}

function midiToPitch(midi: number): string {
  const noteNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const note = noteNames[((midi % 12) + 12) % 12] ?? 'C';
  const octave = Math.floor(midi / 12) - 1;
  return `${note}${octave}`;
}

function note(midi: number, time: number, duration: number, velocity: number): MidiNoteEvent {
  return {
    id: crypto.randomUUID(),
    midi,
    pitch: midiToPitch(midi),
    time,
    duration,
    velocity
  };
}

function getRootMidi(tonic: string, octave: number): number {
  return 12 * (octave + 1) + (NOTE_TO_SEMITONE[tonic] ?? 9);
}

function normalizePatternSteps(value: unknown): number[] {
  return Array.isArray(value)
    ? value.filter((step): step is number => typeof step === 'number' && Number.isFinite(step)).sort((a, b) => a - b)
    : [];
}

function humanizeVelocity(base: number, lane: number, spread = 0.06): number {
  const offset = ((lane % 3) - 1) * spread;
  return clamp(base + offset, 0.18, 1);
}

function swingTime(step: number, swing: number): number {
  const fractional = step % 1;
  const isOffBeat = Math.abs(fractional - 0.5) < 0.001;
  return isOffBeat ? step + swing * 0.12 : step;
}

function parseChordSymbol(symbol: string, key: ReturnType<typeof parseKey>, octave: number): number[] {
  const match = symbol.trim().match(/^([A-G](?:#|b)?)(maj|min|m|dim|aug|sus2|sus4)?(\d+)?([#b]\d+)?(?:\/([A-G](?:#|b)?))?$/i);

  if (!match) {
    return getChordNotes(key, 1, octave, true, 'standard');
  }

  const [, rootToken = key.tonic, qualityToken, extensionToken, alterationToken, slashToken] = match;
  const rootName = rootToken[0]?.toUpperCase() + rootToken.slice(1);
  const rootSemitone = NOTE_TO_SEMITONE[rootName] ?? NOTE_TO_SEMITONE[key.tonic] ?? 9;
  const rootMidi = 12 * (octave + 1) + rootSemitone;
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

  const extension = extensionToken ? Number(extensionToken) : 0;
  const notes = [...intervals];

  if (extension >= 7) {
    notes.push((quality === 'dim' ? 9 : quality === 'min' || quality === 'm' ? 10 : 11));
  }

  if (extension >= 9) {
    notes.push(14);
  }

  if (extension >= 11) {
    notes.push(17);
  }

  if (extension >= 13) {
    notes.push(21);
  }

  if (alterationToken === '#9') {
    notes.push(15);
  }

  if (alterationToken === 'b9') {
    notes.push(13);
  }

  const voiced = notes.map((interval) => rootMidi + interval).sort((a, b) => a - b);

  if (slashToken) {
    const bassName = slashToken[0]?.toUpperCase() + slashToken.slice(1);
    const bassSemitone = NOTE_TO_SEMITONE[bassName];

    if (bassSemitone !== undefined) {
      voiced.unshift(12 * octave + bassSemitone);
    }
  }

  return voiced;
}

function getChordSymbolProgression(
  key: ReturnType<typeof parseKey>,
  style: GenerateMidiOptions['style'],
  mood: GenerateMidiOptions['mood'],
  harmonicStyle: GenerateMidiOptions['harmonicStyle'],
  recipe?: GenerationRecipe
): string[] {
  if (recipe?.progression && recipe.progression.length > 0) {
    return recipe.progression;
  }

  const tonic = key.isMinor ? `${key.tonic}m` : key.tonic;

  if (style === 'lofi' && harmonicStyle === 'jazzy') {
    return key.isMinor
      ? [`${tonic}9`, 'Dm9', 'G13', 'Cmaj7']
      : [`${tonic}maj7`, 'E7#9', 'Am9', 'D13'];
  }

  if (mood === 'emotional') {
    return key.isMinor ? [`${tonic}7`, 'Fmaj7', 'Cmaj7', 'G6'] : [`${tonic}maj7`, 'G/B', 'Am7', 'Fmaj7'];
  }

  return [];
}

function toMetadataValue<T extends JsonValue>(value: T | undefined): T | undefined {
  return value;
}

function getProgression(
  style: GenerateMidiOptions['style'],
  isMinor: boolean,
  mood: GenerateMidiOptions['mood']
): number[] {
  if (style === 'cinematic') {
    return mood === 'emotional' ? [1, 6, 4, 5] : isMinor ? [1, 6, 3, 7] : [1, 5, 6, 4];
  }

  if (style === 'hiphop') {
    return mood === 'energetic' ? [1, 4, 5, 4] : isMinor ? [1, 4, 6, 5] : [1, 6, 4, 5];
  }

  return mood === 'emotional' ? [1, 3, 6, 4] : isMinor ? [1, 6, 2, 5] : [1, 4, 5, 6];
}

function getChordNotes(
  key: ReturnType<typeof parseKey>,
  degree: number,
  octave: number,
  includeSeventh: boolean,
  harmonicStyle: GenerateMidiOptions['harmonicStyle']
): number[] {
  const tonicMidi = getRootMidi(key.tonic, octave);
  const degreeIndex = (degree - 1) % 7;
  const root = tonicMidi + (key.scale[degreeIndex] ?? 0);
  const thirdIndex = (degreeIndex + 2) % 7;
  const fifthIndex = (degreeIndex + 4) % 7;
  const seventhIndex = (degreeIndex + 6) % 7;
  const notes = [
    root,
    tonicMidi + (key.scale[thirdIndex] ?? 0),
    tonicMidi + (key.scale[fifthIndex] ?? 0)
  ];

  if (includeSeventh || harmonicStyle === 'jazzy') {
    notes.push(tonicMidi + (key.scale[seventhIndex] ?? 0));
  }

  if (harmonicStyle === 'jazzy') {
    notes.push(root + 14);
  }

  return notes.sort((a, b) => a - b);
}

function getArrangement(durationBars: number): ArrangementSectionConfig[] {
  const total = Math.max(32, durationBars);
  const scale = total / 32;

  return SECTION_ORDER.map((section) => ({
    section: section.section,
    barStart: Math.round((section.barStart - 1) * scale) + 1,
    barLength: Math.max(2, Math.round(section.barLength * scale))
  }));
}

function getSectionIntensity(section: ArrangementSection): number {
  if (section === 'intro' || section === 'outro') return 0.52;
  if (section === 'bridge') return 0.7;
  if (section === 'chorus') return 1;
  return 0.8;
}

function createClip(
  section: ArrangementSectionConfig,
  pattern: string,
  notes: MidiNoteEvent[]
): MidiClip {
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

function generateDrumNotes(
  section: ArrangementSectionConfig,
  style: GenerateMidiOptions['style'],
  intensity: number,
  density: number,
  recipe?: GenerationRecipe
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const profile = STYLE_PROFILES[style];
  const barOffset = section.barStart - 1;
  const pattern = recipe?.drumPattern;
  const kickSteps = normalizePatternSteps(pattern?.kick);
  const snareSteps = normalizePatternSteps(pattern?.snare);
  const hatSteps = normalizePatternSteps(pattern?.hat);
  const ghostSteps = normalizePatternSteps(pattern?.ghostSnare);
  const swing = typeof pattern?.swing === 'number' ? pattern.swing : profile.swing;
  const drumVelocities = recipe?.velocityProfile?.drums ?? [0.86, 0.72, 0.58];

  for (let bar = 0; bar < section.barLength; bar += 1) {
    const start = barOffset + bar;
    const resolvedKickSteps = kickSteps.length > 0 ? kickSteps : density > 0.65 || style !== 'cinematic' ? [0, 0.75] : [0];
    const resolvedSnareSteps = snareSteps.length > 0 ? snareSteps : [1, 3].map((beat) => beat / 2);
    const resolvedHatSteps = hatSteps.length > 0
      ? hatSteps
      : Array.from({ length: Math.max(1, Math.round(1 / profile.hatEvery)) }, (_, index) => index * profile.hatEvery);

    resolvedKickSteps.forEach((step, index) => {
      notes.push(note(36, start + swingTime(step, swing), 0.22, humanizeVelocity((drumVelocities[0] ?? 0.84) * intensity, index, 0.05)));
    });

    resolvedSnareSteps.forEach((step, index) => {
      notes.push(note(38, start + swingTime(step, swing), 0.18, humanizeVelocity((drumVelocities[1] ?? 0.72) * intensity, index, 0.04)));
    });

    ghostSteps.forEach((step, index) => {
      notes.push(note(37, start + swingTime(step, swing), 0.12, humanizeVelocity((drumVelocities[2] ?? 0.5) * intensity, index, 0.03)));
    });

    resolvedHatSteps.forEach((step, index) => {
      const pitch = index % 4 === 3 && density > 0.72 ? 46 : 42;
      const hatVelocity = (drumVelocities[2] ?? 0.54) + (index % 2 === 0 ? 0.08 : -0.02);
      notes.push(note(pitch, start + swingTime(step, swing), 0.08, clamp(hatVelocity + intensity * 0.18, 0.2, 0.95)));
    });

    if (density > 0.82 && style === 'hiphop' && ghostSteps.length === 0) {
      notes.push(note(37, start + swingTime(0.875, swing), 0.1, 0.48));
    }
  }

  return notes;
}

function generateBassNotes(
  section: ArrangementSectionConfig,
  style: GenerateMidiOptions['style'],
  key: ReturnType<typeof parseKey>,
  progression: number[],
  density: number,
  mood: GenerateMidiOptions['mood'],
  progressionSymbols: string[],
  recipe?: GenerationRecipe
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const rootOctave = STYLE_PROFILES[style].bassOctave;
  const bassVelocities = recipe?.velocityProfile?.bass ?? [0.76, 0.62];
  const bassStyle = recipe?.bassStyle?.toLowerCase() ?? '';

  for (let bar = 0; bar < section.barLength; bar += 1) {
    const chordDegree = progression[bar % progression.length] ?? 1;
    const chordNotes = progressionSymbols.length > 0
      ? parseChordSymbol(progressionSymbols[bar % progressionSymbols.length] ?? progressionSymbols[0] ?? `${key.tonic}m7`, key, rootOctave)
      : getChordNotes(key, chordDegree, rootOctave, false, 'standard');
    const root = chordNotes[0] ?? getRootMidi(key.tonic, rootOctave);
    const barTime = section.barStart - 1 + bar;
    notes.push(note(root, barTime, style === 'cinematic' ? 0.96 : 0.52, bassVelocities[0] ?? 0.74));

    if (density > 0.52) {
      const passingTone = bassStyle.includes('chromatic')
        ? root + 1
        : bassStyle.includes('passing')
          ? (chordNotes[1] ?? root + (mood === 'emotional' ? 3 : 7))
          : root + (mood === 'emotional' ? 3 : 7);
      notes.push(note(passingTone, barTime + 0.5, 0.3, bassVelocities[1] ?? 0.56));
    }

    if (density > 0.78 && bassStyle.includes('passing')) {
      notes.push(note((chordNotes[2] ?? root + 7), barTime + 0.75, 0.22, clamp((bassVelocities[1] ?? 0.56) - 0.06, 0.24, 0.88)));
    }
  }

  return notes;
}

function generateChordNotes(
  section: ArrangementSectionConfig,
  key: ReturnType<typeof parseKey>,
  progression: number[],
  style: GenerateMidiOptions['style'],
  intensity: number,
  harmonicStyle: GenerateMidiOptions['harmonicStyle'],
  progressionSymbols: string[],
  recipe?: GenerationRecipe
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const profile = STYLE_PROFILES[style];
  const chordVelocities = recipe?.velocityProfile?.chords ?? [0.64, 0.58, 0.52];
  const longHold = recipe?.chordStyle?.toLowerCase().includes('sustain') ?? false;

  for (let bar = 0; bar < section.barLength; bar += 2) {
    const symbol = progressionSymbols[Math.floor(bar / 2) % progressionSymbols.length];
    const degree = progression[Math.floor(bar / 2) % progression.length] ?? 1;
    const chord = symbol
      ? parseChordSymbol(symbol, key, profile.chordOctave)
      : getChordNotes(key, degree, profile.chordOctave, profile.includeSeventh, harmonicStyle);
    const chordTime = section.barStart - 1 + bar;
    const duration = longHold ? 1.95 : harmonicStyle === 'jazzy' ? 1.7 : 1.8;

    chord.forEach((midi, index) => {
      const voicedMidi = harmonicStyle === 'jazzy' && index === 0 ? midi - 12 : midi + (index >= 3 ? 12 : 0);
      notes.push(note(voicedMidi, chordTime, duration, clamp((chordVelocities[index] ?? chordVelocities[chordVelocities.length - 1] ?? 0.52) + intensity * 0.12, 0.3, 0.92)));
    });
  }

  return notes;
}

function generateTextureNotes(
  section: ArrangementSectionConfig,
  key: ReturnType<typeof parseKey>,
  progression: number[],
  intensity: number,
  harmonicStyle: GenerateMidiOptions['harmonicStyle'],
  progressionSymbols: string[],
  recipe?: GenerationRecipe
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const textureVelocities = recipe?.velocityProfile?.texture ?? [0.38, 0.32, 0.28];
  const padStyle = recipe?.padStyle?.toLowerCase() ?? '';

  for (let bar = 0; bar < section.barLength; bar += 4) {
    const symbol = progressionSymbols[Math.floor(bar / 4) % progressionSymbols.length];
    const degree = progression[Math.floor(bar / 4) % progression.length] ?? 1;
    const chord = symbol
      ? parseChordSymbol(symbol, key, 5)
      : getChordNotes(key, degree, 5, true, harmonicStyle);
    const barTime = section.barStart - 1 + bar;
    const duration = padStyle.includes('slow attack') ? Math.max(3.2, section.barLength / 2) : Math.max(2.5, section.barLength / 2);
    chord.slice(1).forEach((midi, index) => {
      const liftedMidi = padStyle.includes('wide') ? midi + 12 : midi;
      notes.push(note(liftedMidi, barTime, duration, clamp((textureVelocities[index] ?? 0.3) + intensity * 0.1, 0.18, 0.74)));
    });
  }

  return notes;
}

function generateFxNotes(section: ArrangementSectionConfig, key: ReturnType<typeof parseKey>): MidiNoteEvent[] {
  const topRoot = getRootMidi(key.tonic, 5);

  return [
    note(topRoot + 7, section.barStart - 1, 0.75, 0.34),
    note(topRoot + 12, section.barStart - 1 + Math.max(0.5, section.barLength - 0.5), 0.5, 0.22)
  ];
}

function buildSectionClip(
  track: Track,
  section: ArrangementSectionConfig,
  options: GenerateMidiOptions,
  key: ReturnType<typeof parseKey>,
  progression: number[],
  progressionSymbols: string[]
): MidiClip {
  const intensity = clamp((options.intensity ?? 0.72) * getSectionIntensity(section.section), 0.2, 1);
  const density = clamp(options.noteDensity ?? 0.58, 0.2, 1);
  const harmonicStyle = options.harmonicStyle ?? 'standard';
  const mood = options.mood ?? 'chill';
  const patternPrefix = STYLE_PROFILES[options.style].patternName;

  if (track.type === 'drums') {
    return createClip(section, `${patternPrefix}-drums`, generateDrumNotes(section, options.style, intensity, density, options.recipe));
  }

  if (track.type === 'bass') {
    return createClip(section, `${patternPrefix}-bass`, generateBassNotes(section, options.style, key, progression, density, mood, progressionSymbols, options.recipe));
  }

  if (track.type === 'piano') {
    return createClip(section, harmonicStyle === 'jazzy' ? 'jazzy-chords' : `${patternPrefix}-chords`, generateChordNotes(section, key, progression, options.style, intensity, harmonicStyle, progressionSymbols, options.recipe));
  }

  if (track.type === 'synth' || track.type === 'strings' || track.type === 'vocals') {
    return createClip(section, `${patternPrefix}-texture`, generateTextureNotes(section, key, progression, intensity, harmonicStyle, progressionSymbols, options.recipe));
  }

  if (track.type === 'fx' || track.type === 'other') {
    return createClip(section, `${patternPrefix}-fx`, generateFxNotes(section, key));
  }

  return createClip(section, `${patternPrefix}-fallback`, []);
}

function mergeClips(
  existing: MidiClip[],
  incoming: MidiClip[],
  targetSections?: ArrangementSection[]
): MidiClip[] {
  if (!targetSections || targetSections.length === 0) {
    return incoming;
  }

  const keep = existing.filter((clip) => !targetSections.includes(clip.section));
  return [...keep, ...incoming].sort((a, b) => a.barStart - b.barStart);
}

export function ensureArrangement(project: MusicProject): ArrangementSectionConfig[] {
  const arrangement = getArrangement(project.durationBars);
  project.metadata.arrangement = arrangement.map((section) => ({
    section: section.section,
    barStart: section.barStart,
    barLength: section.barLength
  }));
  return arrangement;
}

export function generateProjectMidi(
  project: MusicProject,
  options: GenerateMidiOptions
): MusicProject {
  const arrangement = ensureArrangement(project);
  const sections = options.targetSections?.length
    ? arrangement.filter((section) => options.targetSections?.includes(section.section))
    : arrangement;
  const key = parseKey(project.key);
  const progression = getProgression(options.style, key.isMinor, options.mood);
  const progressionSymbols = getChordSymbolProgression(
    key,
    options.style,
    options.mood,
    options.harmonicStyle,
    options.recipe
  );

  const tracks = project.tracks.map((track) => {
    if (options.targetTrackIds?.length && !options.targetTrackIds.includes(track.id)) {
      return track;
    }

    const generatedClips = sections.map((section) =>
      buildSectionClip(track, section, options, key, progression, progressionSymbols)
    );

    return {
      ...track,
      midiData: {
        clips: mergeClips(track.midiData?.clips ?? [], generatedClips, options.targetSections),
        template: options.style,
        noteDensity: options.noteDensity ?? track.midiData?.noteDensity ?? 0.58,
        intensity: options.intensity ?? track.midiData?.intensity ?? 0.72,
        registerHint: track.midiData?.registerHint ?? 'mid',
        mood: options.mood ?? track.midiData?.mood ?? 'chill'
      }
    };
  });

  return {
    ...project,
    tracks,
    metadata: {
      ...project.metadata,
      style: options.style,
      mood: options.mood ?? project.metadata.mood ?? 'chill',
      harmonicStyle: options.harmonicStyle ?? project.metadata.harmonicStyle ?? 'standard',
      chordProgression: progressionSymbols,
      bassStyle: options.recipe?.bassStyle ?? project.metadata.bassStyle,
      chordStyle: options.recipe?.chordStyle ?? project.metadata.chordStyle,
      padStyle: options.recipe?.padStyle ?? project.metadata.padStyle,
      melodyIdea: options.recipe?.melodyIdea ?? project.metadata.melodyIdea,
      drumPattern: options.recipe?.drumPattern ?? project.metadata.drumPattern,
      velocityProfile: options.recipe?.velocityProfile ?? project.metadata.velocityProfile
    }
  };
}
