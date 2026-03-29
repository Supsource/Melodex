import type {
  ArrangementSection,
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
}

interface StyleProfile {
  bassOctave: number;
  hatEvery: number;
  chordOctave: number;
  includeSeventh: boolean;
  patternName: string;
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
    patternName: 'dusty-loop'
  },
  hiphop: {
    bassOctave: 1,
    hatEvery: 0.25,
    chordOctave: 3,
    includeSeventh: false,
    patternName: 'boom-bap'
  },
  cinematic: {
    bassOctave: 2,
    hatEvery: 1,
    chordOctave: 4,
    includeSeventh: true,
    patternName: 'score-bed'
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
  density: number
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const profile = STYLE_PROFILES[style];
  const barOffset = section.barStart - 1;

  for (let bar = 0; bar < section.barLength; bar += 1) {
    const start = barOffset + bar;
    notes.push(note(36, start, 0.22, clamp(0.8 * intensity, 0.35, 1)));
    notes.push(note(38, start + 0.5, 0.18, clamp(0.72 * intensity, 0.35, 1)));

    if (density > 0.65 || style !== 'cinematic') {
      notes.push(note(36, start + 0.75, 0.18, clamp(0.5 * intensity, 0.2, 0.95)));
    }

    if (density > 0.8 && style === 'hiphop') {
      notes.push(note(38, start + 0.875, 0.12, clamp(0.56 * intensity, 0.24, 0.92)));
    }

    for (let step = 0; step < 1; step += profile.hatEvery) {
      const hatVelocity = density > 0.75 ? 0.58 : 0.44;
      notes.push(note(42, start + step, 0.08, clamp(hatVelocity + intensity * 0.24, 0.2, 0.95)));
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
  mood: GenerateMidiOptions['mood']
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const rootOctave = STYLE_PROFILES[style].bassOctave;

  for (let bar = 0; bar < section.barLength; bar += 1) {
    const chordDegree = progression[bar % progression.length] ?? 1;
    const root = getChordNotes(key, chordDegree, rootOctave, false, 'standard')[0] ?? getRootMidi(key.tonic, rootOctave);
    const barTime = section.barStart - 1 + bar;
    notes.push(note(root, barTime, style === 'cinematic' ? 0.96 : 0.48, 0.74));

    if (density > 0.52) {
      notes.push(note(root + (mood === 'emotional' ? 3 : 7), barTime + 0.5, 0.36, 0.56));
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
  harmonicStyle: GenerateMidiOptions['harmonicStyle']
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  const profile = STYLE_PROFILES[style];

  for (let bar = 0; bar < section.barLength; bar += 2) {
    const degree = progression[Math.floor(bar / 2) % progression.length] ?? 1;
    const chord = getChordNotes(key, degree, profile.chordOctave, profile.includeSeventh, harmonicStyle);
    const chordTime = section.barStart - 1 + bar;

    chord.forEach((midi, index) => {
      notes.push(note(midi + (harmonicStyle === 'jazzy' && index === 0 ? -12 : 0), chordTime, 1.8, clamp(0.48 + intensity * 0.24, 0.3, 0.92)));
    });
  }

  return notes;
}

function generateTextureNotes(
  section: ArrangementSectionConfig,
  key: ReturnType<typeof parseKey>,
  progression: number[],
  intensity: number,
  harmonicStyle: GenerateMidiOptions['harmonicStyle']
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];

  for (let bar = 0; bar < section.barLength; bar += 4) {
    const degree = progression[Math.floor(bar / 4) % progression.length] ?? 1;
    const chord = getChordNotes(key, degree, 5, true, harmonicStyle);
    const barTime = section.barStart - 1 + bar;
    chord.slice(1).forEach((midi) => {
      notes.push(note(midi, barTime, Math.max(2.5, section.barLength / 2), clamp(0.3 + intensity * 0.16, 0.18, 0.74)));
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
  progression: number[]
): MidiClip {
  const intensity = clamp((options.intensity ?? 0.72) * getSectionIntensity(section.section), 0.2, 1);
  const density = clamp(options.noteDensity ?? 0.58, 0.2, 1);
  const harmonicStyle = options.harmonicStyle ?? 'standard';
  const mood = options.mood ?? 'chill';
  const patternPrefix = STYLE_PROFILES[options.style].patternName;

  if (track.type === 'drums') {
    return createClip(section, `${patternPrefix}-drums`, generateDrumNotes(section, options.style, intensity, density));
  }

  if (track.type === 'bass') {
    return createClip(section, `${patternPrefix}-bass`, generateBassNotes(section, options.style, key, progression, density, mood));
  }

  if (track.type === 'piano') {
    return createClip(section, harmonicStyle === 'jazzy' ? 'jazzy-chords' : `${patternPrefix}-chords`, generateChordNotes(section, key, progression, options.style, intensity, harmonicStyle));
  }

  if (track.type === 'synth' || track.type === 'strings' || track.type === 'vocals') {
    return createClip(section, `${patternPrefix}-texture`, generateTextureNotes(section, key, progression, intensity, harmonicStyle));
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

  const tracks = project.tracks.map((track) => {
    if (options.targetTrackIds?.length && !options.targetTrackIds.includes(track.id)) {
      return track;
    }

    const generatedClips = sections.map((section) =>
      buildSectionClip(track, section, options, key, progression)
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
      harmonicStyle: options.harmonicStyle ?? project.metadata.harmonicStyle ?? 'standard'
    }
  };
}
