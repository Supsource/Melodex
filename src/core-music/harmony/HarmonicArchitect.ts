import type { SongIntent, SectionHarmonyPlan, ChordStep, ChordQuality } from '../types';
import { deterministicPick, deterministicUnit, deterministicInt } from '../prng';

const CHORD_QUALITIES: Record<string, { intervals: number[]; tension: number }> = {
  'maj':   { intervals: [0, 4, 7], tension: 0.2 },
  'min':   { intervals: [0, 3, 7], tension: 0.25 },
  'dim':   { intervals: [0, 3, 6], tension: 0.7 },
  'aug':   { intervals: [0, 4, 8], tension: 0.6 },
  'sus2':  { intervals: [0, 2, 7], tension: 0.4 },
  'sus4':  { intervals: [0, 5, 7], tension: 0.4 },
  '7':     { intervals: [0, 4, 7, 10], tension: 0.6 },
  'maj7':  { intervals: [0, 4, 7, 11], tension: 0.3 },
  'm7':    { intervals: [0, 3, 7, 10], tension: 0.4 },
  'm7b5':  { intervals: [0, 3, 6, 10], tension: 0.75 },
  'dim7':  { intervals: [0, 3, 6, 9], tension: 0.8 },
  '6':     { intervals: [0, 4, 7, 9], tension: 0.3 },
  'm6':    { intervals: [0, 3, 7, 9], tension: 0.35 },
  '9':     { intervals: [0, 4, 7, 10, 14], tension: 0.65 },
  'maj9':  { intervals: [0, 4, 7, 11, 14], tension: 0.35 },
  'm9':    { intervals: [0, 3, 7, 10, 14], tension: 0.5 },
  'add9':  { intervals: [0, 4, 7, 14], tension: 0.35 },
  'maj11': { intervals: [0, 4, 7, 11, 14, 17], tension: 0.5 },
  '13':    { intervals: [0, 4, 7, 10, 14, 21], tension: 0.7 },
};

const SECTION_PROGRESSIONS: Record<string, string[][]> = {
  intro: [
    ['I', 'IV', 'I', 'V'],
    ['i', 'VI', 'III', 'VII'],
    ['I', 'vi', 'IV', 'V'],
  ],
  verse: [
    ['I', 'V', 'vi', 'IV'],
    ['i', 'VI', 'III', 'VII'],
    ['ii', 'V', 'I', 'IV'],
    ['I', 'IV', 'V', 'IV'],
  ],
  chorus: [
    ['IV', 'I', 'V', 'I'],
    ['I', 'V', 'vi', 'IV'],
    ['VI', 'VII', 'i', 'V'],
    ['I', 'IV', 'vi', 'V'],
  ],
  bridge: [
    ['vi', 'IV', 'I', 'V'],
    ['III', 'VII', 'i', 'V'],
    ['IV', 'V', 'iii', 'vi'],
  ],
  pre_chorus: [
    ['V', 'IV', 'V', 'V'],
    ['IV', 'V', 'vi', 'V'],
    ['ii', 'V', 'I', 'V'],
  ],
  build: [
    ['I', 'V', 'vi', 'IV'],
    ['i', 'VII', 'VI', 'V'],
  ],
  break: [
    ['I', 'I', 'I', 'I'],
    ['i', 'i', 'VII', 'VII'],
  ],
  drop: [
    ['I', 'IV', 'V', 'I'],
    ['i', 'VI', 'VII', 'i'],
  ],
  outro: [
    ['I', 'IV', 'I', 'I'],
    ['i', 'VI', 'i', 'i'],
    ['I', 'V', 'vi', 'I'],
  ],
  interlude: [
    ['vi', 'IV', 'I', 'V'],
    ['i', 'VI', 'III', 'VII'],
  ],
};

const ROMAN_TO_INTERVAL: Record<string, number> = {
  'I': 0, 'II': 2, 'III': 4, 'IV': 5, 'V': 7, 'VI': 9, 'VII': 11,
  'i': 0, 'ii': 2, 'iii': 4, 'iv': 5, 'v': 7, 'vi': 9, 'vii': 11,
};

function romanNumeralToInterval(rn: string): number {
  return ROMAN_TO_INTERVAL[rn.replace(/[^ivIV]/g, '')] ?? 0;
}

function isRomanMinor(rn: string): boolean {
  const first = rn[0];
  return first !== undefined && rn === rn.toLowerCase() && rn.length > 0 && first !== first.toUpperCase();
}

function romanNumeralToQuality(rn: string, isMinorKey: boolean): ChordQuality {
  const minor = isRomanMinor(rn);
  const upper = rn.toUpperCase();

  if (upper === 'I' || upper === 'IV' || upper === 'V') {
    return minor ? 'min' : 'maj';
  }
  if (upper === 'II' || upper === 'III' || upper === 'VI') {
    return minor ? 'maj' : 'min';
  }
  if (upper === 'VII') {
    return isMinorKey ? 'maj' : 'dim';
  }
  return 'maj';
}

function buildChordForRoman(rn: string, tonic: number, isMinor: boolean): { rootMidi: number; quality: ChordQuality } {
  const clean = rn.replace(/[^ivIV]/g, '');
  const isLowercase = clean === clean.toLowerCase() && clean.length > 0;
  const upper = clean.toUpperCase();
  const interval = ROMAN_TO_INTERVAL[upper] ?? 0;
  const rootMidi = tonic + interval;
  const quality = romanNumeralToQuality(rn, isMinor);
  return { rootMidi, quality };
}

function voiceChordNotes(rootMidi: number, quality: ChordQuality, octave: number, density: number): number[] {
  const def = CHORD_QUALITIES[quality];
  if (!def) return [rootMidi + 12 * octave, rootMidi + 12 * octave + 4, rootMidi + 12 * octave + 7];

  const intervals = def.intervals;
  const noteCount = density < 0.4 ? 3 : density < 0.7 ? 4 : Math.min(intervals.length, 5);

  const notes: number[] = [];
  for (let i = 0; i < noteCount; i++) {
    const interval = intervals[i];
    if (interval === undefined) continue;
    const midiNote = rootMidi + interval + 12 * octave;
    if (midiNote >= 0 && midiNote <= 127) {
      notes.push(midiNote);
    }
  }
  return notes;
}

export function buildProgressionForSection(
  sectionType: string,
  sectionLen: number,
  tonic: number,
  isMinor: boolean,
  seed: string
): ChordStep[] {
  const templates = SECTION_PROGRESSIONS[sectionType] ?? SECTION_PROGRESSIONS.verse;
  if (!templates || templates.length === 0) return [];
  const progIdx = deterministicInt(`${seed}:prog-${sectionType}`, 0, templates.length - 1);
  const progression = templates[progIdx];
  if (!progression) return [];

  const steps: ChordStep[] = [];
  const chordsPerBar = 1;
  const totalChords = Math.floor(sectionLen * chordsPerBar);

  for (let i = 0; i < totalChords; i++) {
    const rn = progression[i % progression.length] ?? 'I';
    const { rootMidi, quality } = buildChordForRoman(rn, tonic, isMinor);
    const def = CHORD_QUALITIES[quality];
    const tension = def?.tension ?? 0.3;
    const chordNotes = voiceChordNotes(rootMidi % 12, quality, Math.floor(rootMidi / 12) + 3, 0.7);

    steps.push({
      bar: i,
      chord: rn,
      rootMidi: rootMidi % 12 + 48,
      quality,
      chordNotes,
      tension,
    });
  }

  return steps;
}

export function buildFullSongHarmonicPlan(intent: SongIntent, seed: string): SectionHarmonyPlan[] {
  const plans: SectionHarmonyPlan[] = [];

  for (const section of intent.sections) {
    const progression = buildProgressionForSection(
      section.type,
      section.length,
      intent.tonic,
      intent.isMinor,
      `${seed}:harmony-${section.id}`
    );

    const tensionArc = progression.map((step, i) => {
      const phase = section.length > 0 ? i / section.length : 0;
      let tension = step.tension;
      if (section.dominantRole === 'build_up') {
        tension += (1 - tension) * phase * 0.5;
      } else if (section.dominantRole === 'release' || section.dominantRole === 'climax') {
        tension *= 1 - phase * 0.4;
      }
      return Math.min(1, Math.max(0, tension));
    });

    const densityIdx = deterministicInt(`${seed}:voicing-${section.id}`, 0, 2);
    const voicingDensities: ('sparse' | 'medium' | 'dense')[] = ['sparse', 'medium', 'dense'];
    const vd = voicingDensities[densityIdx] ?? 'medium';

    plans.push({
      sectionId: section.id,
      progression: {
        romanNumerals: progression.map(p => p.chord),
        chords: progression,
        key: intent.key,
        tonic: intent.tonic,
        isMinor: intent.isMinor,
      },
      voicingDensity: vd,
      tensionArc,
    });
  }

  return plans;
}

export function getChordAtBar(plans: SectionHarmonyPlan[], sectionId: string, localBar: number): ChordStep | undefined {
  const plan = plans.find(p => p.sectionId === sectionId);
  if (!plan) return undefined;
  return plan.progression.chords[localBar];
}

export function voiceChord(
  rootMidi: number,
  quality: ChordQuality,
  density: 'sparse' | 'medium' | 'dense',
  octave: number
): number[] {
  const densityMap = { sparse: 0.3, medium: 0.6, dense: 0.9 };
  return voiceChordNotes(rootMidi, quality, octave, densityMap[density]);
}

export function getSectionTensionAtBar(plans: SectionHarmonyPlan[], sectionId: string, localBar: number): number {
  const plan = plans.find(p => p.sectionId === sectionId);
  if (!plan || !plan.tensionArc[localBar]) return 0.5;
  return plan.tensionArc[localBar];
}
