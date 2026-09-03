/**
 * General MIDI Level 1 melodic program catalog for MuseScore_General.sf3.
 *
 * For GM-compatible bank 0 melodic presets, SF2/SF3 preset program index matches
 * MIDI program change 0–127. Drum kits use MIDI channel 10 (0-based channel 9) with
 * percussion bank semantics; melodic program change is not used on that path.
 */

export interface GmInstrumentEntry {
  id: string;
  name: string;
  family: GmInstrumentFamily;
  /** GM program number (0–127); matches standard MIDI Program Change for bank 0. */
  gmProgram: number;
  /** Preset index in the melodic bank for this GM program (same as gmProgram for this project). */
  sf3PresetNumber: number;
  minNote: number;
  maxNote: number;
  minVelocity: number;
  maxVelocity: number;
  description: string;
}

export type GmInstrumentFamily =
  | 'Piano'
  | 'Chromatic Percussion'
  | 'Organ'
  | 'Guitar'
  | 'Bass'
  | 'Strings'
  | 'Ensemble'
  | 'Brass'
  | 'Reed'
  | 'Pipe'
  | 'Synth Lead'
  | 'Synth Pad'
  | 'Synth Effects'
  | 'Ethnic'
  | 'Percussive'
  | 'Sound Effects';

const GM_FAMILY_ORDER: readonly GmInstrumentFamily[] = [
  'Piano',
  'Chromatic Percussion',
  'Organ',
  'Guitar',
  'Bass',
  'Strings',
  'Ensemble',
  'Brass',
  'Reed',
  'Pipe',
  'Synth Lead',
  'Synth Pad',
  'Synth Effects',
  'Ethnic',
  'Percussive',
  'Sound Effects'
] as const;

/** Typical ranges per GM family (orchestration-oriented defaults). */
const FAMILY_RANGES: Record<
  GmInstrumentFamily,
  { minNote: number; maxNote: number; minVelocity: number; maxVelocity: number }
> = {
  Piano: { minNote: 21, maxNote: 108, minVelocity: 20, maxVelocity: 127 },
  'Chromatic Percussion': { minNote: 48, maxNote: 96, minVelocity: 35, maxVelocity: 127 },
  Organ: { minNote: 36, maxNote: 96, minVelocity: 25, maxVelocity: 127 },
  Guitar: { minNote: 40, maxNote: 88, minVelocity: 30, maxVelocity: 127 },
  Bass: { minNote: 28, maxNote: 67, minVelocity: 25, maxVelocity: 127 },
  Strings: { minNote: 55, maxNote: 96, minVelocity: 32, maxVelocity: 127 },
  Ensemble: { minNote: 48, maxNote: 96, minVelocity: 32, maxVelocity: 127 },
  Brass: { minNote: 48, maxNote: 96, minVelocity: 35, maxVelocity: 127 },
  Reed: { minNote: 50, maxNote: 96, minVelocity: 35, maxVelocity: 127 },
  Pipe: { minNote: 60, maxNote: 96, minVelocity: 30, maxVelocity: 127 },
  'Synth Lead': { minNote: 36, maxNote: 108, minVelocity: 40, maxVelocity: 127 },
  'Synth Pad': { minNote: 36, maxNote: 96, minVelocity: 25, maxVelocity: 115 },
  'Synth Effects': { minNote: 36, maxNote: 96, minVelocity: 40, maxVelocity: 127 },
  Ethnic: { minNote: 48, maxNote: 96, minVelocity: 35, maxVelocity: 127 },
  Percussive: { minNote: 60, maxNote: 96, minVelocity: 40, maxVelocity: 127 },
  'Sound Effects': { minNote: 0, maxNote: 127, minVelocity: 40, maxVelocity: 127 }
};

/** Official General MIDI Level 1 program names (programs 0–127). */
const GM_PROGRAM_NAMES = [
  'Acoustic Grand Piano',
  'Bright Acoustic Piano',
  'Electric Grand Piano',
  'Honky-tonk Piano',
  'Electric Piano 1',
  'Electric Piano 2',
  'Harpsichord',
  'Clavi',
  'Celesta',
  'Glockenspiel',
  'Music Box',
  'Vibraphone',
  'Marimba',
  'Xylophone',
  'Tubular Bells',
  'Dulcimer',
  'Drawbar Organ',
  'Percussive Organ',
  'Rock Organ',
  'Church Organ',
  'Reed Organ',
  'Accordion',
  'Harmonica',
  'Tango Accordion',
  'Acoustic Guitar (nylon)',
  'Acoustic Guitar (steel)',
  'Electric Guitar (jazz)',
  'Electric Guitar (clean)',
  'Electric Guitar (muted)',
  'Overdriven Guitar',
  'Distortion Guitar',
  'Guitar Harmonics',
  'Acoustic Bass',
  'Electric Bass (finger)',
  'Electric Bass (pick)',
  'Fretless Bass',
  'Slap Bass 1',
  'Slap Bass 2',
  'Synth Bass 1',
  'Synth Bass 2',
  'Violin',
  'Viola',
  'Cello',
  'Contrabass',
  'Tremolo Strings',
  'Pizzicato Strings',
  'Orchestral Harp',
  'Timpani',
  'String Ensemble 1',
  'String Ensemble 2',
  'Synth Strings 1',
  'Synth Strings 2',
  'Choir Aahs',
  'Voice Oohs',
  'Synth Voice',
  'Orchestra Hit',
  'Trumpet',
  'Trombone',
  'Tuba',
  'Muted Trumpet',
  'French Horn',
  'Brass Section',
  'Synth Brass 1',
  'Synth Brass 2',
  'Soprano Sax',
  'Alto Sax',
  'Tenor Sax',
  'Baritone Sax',
  'Oboe',
  'English Horn',
  'Bassoon',
  'Clarinet',
  'Piccolo',
  'Flute',
  'Recorder',
  'Pan Flute',
  'Blown Bottle',
  'Shakuhachi',
  'Whistle',
  'Ocarina',
  'Lead 1 (square)',
  'Lead 2 (sawtooth)',
  'Lead 3 (calliope)',
  'Lead 4 (chiff)',
  'Lead 5 (charang)',
  'Lead 6 (voice)',
  'Lead 7 (fifths)',
  'Lead 8 (bass + lead)',
  'Pad 1 (new age)',
  'Pad 2 (warm)',
  'Pad 3 (polysynth)',
  'Pad 4 (choir)',
  'Pad 5 (bowed)',
  'Pad 6 (metallic)',
  'Pad 7 (halo)',
  'Pad 8 (sweep)',
  'FX 1 (rain)',
  'FX 2 (soundtrack)',
  'FX 3 (crystal)',
  'FX 4 (atmosphere)',
  'FX 5 (brightness)',
  'FX 6 (goblins)',
  'FX 7 (echoes)',
  'FX 8 (sci-fi)',
  'Sitar',
  'Banjo',
  'Shamisen',
  'Koto',
  'Kalimba',
  'Bagpipe',
  'Fiddle',
  'Shanai',
  'Tinkle Bell',
  'Agogo',
  'Steel Drums',
  'Woodblock',
  'Taiko Drum',
  'Melodic Tom',
  'Synth Drum',
  'Reverse Cymbal',
  'Guitar Fret Noise',
  'Breath Noise',
  'Seashore',
  'Bird Tweet',
  'Telephone Ring',
  'Helicopter',
  'Applause',
  'Gunshot'
] as const;

const NOTE_RANGE_OVERRIDES: Partial<Record<number, { minNote: number; maxNote: number }>> = {
  40: { minNote: 55, maxNote: 103 },
  43: { minNote: 28, maxNote: 67 },
  46: { minNote: 23, maxNote: 103 },
  47: { minNote: 43, maxNote: 77 },
  56: { minNote: 55, maxNote: 95 },
  57: { minNote: 40, maxNote: 72 },
  58: { minNote: 22, maxNote: 58 },
  72: { minNote: 74, maxNote: 108 },
  73: { minNote: 60, maxNote: 96 },
  104: { minNote: 60, maxNote: 96 },
  105: { minNote: 52, maxNote: 76 },
  116: { minNote: 36, maxNote: 76 },
  117: { minNote: 36, maxNote: 76 },
  118: { minNote: 36, maxNote: 76 },
  119: { minNote: 55, maxNote: 55 },
  120: { minNote: 56, maxNote: 88 },
  121: { minNote: 36, maxNote: 96 },
  122: { minNote: 36, maxNote: 96 },
  123: { minNote: 60, maxNote: 96 },
  124: { minNote: 36, maxNote: 96 },
  125: { minNote: 36, maxNote: 96 },
  126: { minNote: 36, maxNote: 96 },
  127: { minNote: 36, maxNote: 96 }
};

const VELOCITY_OVERRIDES: Partial<Record<number, { minVelocity: number; maxVelocity: number }>> = {
  119: { minVelocity: 60, maxVelocity: 127 },
  120: { minVelocity: 24, maxVelocity: 127 },
  121: { minVelocity: 24, maxVelocity: 120 },
  122: { minVelocity: 16, maxVelocity: 127 },
  126: { minVelocity: 48, maxVelocity: 127 },
  127: { minVelocity: 64, maxVelocity: 127 }
};

function buildMelodicEntries(): readonly GmInstrumentEntry[] {
  if (GM_PROGRAM_NAMES.length !== 128) {
    throw new Error(`Expected 128 GM programs, got ${GM_PROGRAM_NAMES.length}.`);
  }

  return GM_PROGRAM_NAMES.map((name, gmProgram) => {
    const family = GM_FAMILY_ORDER[Math.floor(gmProgram / 8)]!;
    const base = FAMILY_RANGES[family];
    const noteOverride = NOTE_RANGE_OVERRIDES[gmProgram];
    const velOverride = VELOCITY_OVERRIDES[gmProgram];

    const minNote = noteOverride?.minNote ?? base.minNote;
    const maxNote = noteOverride?.maxNote ?? base.maxNote;
    const minVelocity = velOverride?.minVelocity ?? base.minVelocity;
    const maxVelocity = velOverride?.maxVelocity ?? base.maxVelocity;

    return {
      id: `gm-${gmProgram.toString().padStart(3, '0')}`,
      name,
      family,
      gmProgram,
      sf3PresetNumber: gmProgram,
      minNote,
      maxNote,
      minVelocity,
      maxVelocity,
      description: `General MIDI program ${gmProgram}: ${name}. ${family} preset (bank 0); sf3 preset index matches gmProgram for MuseScore_General.`
    };
  });
}

export const GM_MELODIC_INSTRUMENTS: readonly GmInstrumentEntry[] = buildMelodicEntries();

/** GM Channel 10 (1-based) — 0-based MIDI channel index 9. Standard drum kit map by note key. */
export interface GmDrumChannelEntry extends Omit<GmInstrumentEntry, 'gmProgram' | 'sf3PresetNumber'> {
  gmProgram: 0;
  sf3PresetNumber: 0;
  midiChannelZeroBased: 9;
  isPercussion: true;
}

export const GM_DRUM_CHANNEL_ENTRY: GmDrumChannelEntry = {
  id: 'gm-drum-channel',
  name: 'Standard GM Drum Kit',
  family: 'Percussive',
  gmProgram: 0,
  sf3PresetNumber: 0,
  midiChannelZeroBased: 9,
  isPercussion: true,
  minNote: 35,
  maxNote: 81,
  minVelocity: 1,
  maxVelocity: 127,
  description:
    'GM percussion via MIDI channel 10 (0-based channel 9). Program change 0 with drums mode on; each drum/cymbal maps to a specific note (GM standard keys ~35–81). Not selected by melodic program change once percussion bank is active.'
};

const melodicByProgramMap = new Map<number, GmInstrumentEntry>(
  GM_MELODIC_INSTRUMENTS.map((e) => [e.gmProgram, e])
);

/** All melodic GM entries keyed by program number (0–127). */
export const gmMelodicByProgram: ReadonlyMap<number, GmInstrumentEntry> = melodicByProgramMap;

/** Lookup melodic GM metadata by program number (0–127). */
export function getGmMelodicEntry(program: number): GmInstrumentEntry | undefined {
  const clamped = Math.max(0, Math.min(127, program));
  return melodicByProgramMap.get(clamped);
}

/**
 * Canonical program number to send to the soundfont engine for melodic channels.
 * Clamps to 0–127 and returns the GM table’s gmProgram (identity for valid presets).
 */
export function resolveSf3MelodicProgram(registryProgramNumber: number): number {
  const p = Math.max(0, Math.min(127, Math.round(registryProgramNumber)));
  const entry = melodicByProgramMap.get(p);
  return entry?.gmProgram ?? p;
}

export function isGmInstrumentFamily(value: string): value is GmInstrumentFamily {
  return (GM_FAMILY_ORDER as readonly string[]).includes(value);
}

/** All melodic GM instruments whose `family` matches (e.g. `"Strings"`, `"Piano"`). Unknown families yield []. */
export function getInstrumentsByFamily(family: string): GmInstrumentEntry[] {
  if (!isGmInstrumentFamily(family)) {
    return [];
  }
  return GM_MELODIC_INSTRUMENTS.filter((entry) => entry.family === family);
}

/**
 * MuseScore_General.sf3 bank 0 contains programs 0–127.
 * Sound Effects (120–127) are omitted from the instrument browser.
 */
export const GM_LIBRARY_PROGRAM_MAX = 119;

export function isGmLibraryProgram(program: number): boolean {
  return Number.isInteger(program) && program >= 0 && program <= GM_LIBRARY_PROGRAM_MAX;
}

export function gmInstrumentIdForProgram(program: number): string {
  return `gm-${program.toString().padStart(3, '0')}`;
}

export function parseGmInstrumentId(id: string): number | undefined {
  const match = /^gm-(\d{3})$/.exec(id);
  if (!match) {
    return undefined;
  }
  const program = Number(match[1]);
  return Number.isInteger(program) ? program : undefined;
}

/** GM programs listed in the Library (verified present in MuseScore_General.sf3, excluding SFX). */
export const GM_LIBRARY_INSTRUMENTS: readonly GmInstrumentEntry[] = GM_MELODIC_INSTRUMENTS.filter((entry) =>
  isGmLibraryProgram(entry.gmProgram)
);
