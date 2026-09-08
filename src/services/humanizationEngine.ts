import type { ArrangementSection, MidiGenNote, MusicalIntent, TrackType } from '../common/types';
import { isPaletteInstrumentId, preferPaletteInstrumentId } from '../audio/instruments/palette';
import {
  applyGrooveHumanization,
  applySwing,
  applyMicrotiming,
  applyVelocityHumanization,
  deterministicRange,
  deterministicUnit,
  type GroovePatternType
} from '../musicEngine/grooveHumanizer';

export type GrooveTemplate = 'lofi' | 'house' | 'trap' | 'none';

export interface HumanizeOptions {
  trackType: TrackType;
  bpm: number;
  seed: string;
  grooveTemplate: GrooveTemplate;
  /** From project metadata — phrase shaping and dynamic arc. */
  musicalIntent?: MusicalIntent;
  arrangementSection?: ArrangementSection;
  instrumentId?: string;
  skipRandomHumanization?: boolean;
}

interface TimingConfig {
  minMs: number;
  maxMs: number;
}

interface DurationConfig {
  minPercent: number;
  maxPercent: number;
}

const TIMING_CONFIGS: Record<string, TimingConfig> = {
  drums: { minMs: 2, maxMs: 4 },
  kick: { minMs: 2, maxMs: 4 },
  snare: { minMs: 2, maxMs: 4 },
  hihat: { minMs: 3, maxMs: 6 },
  clap: { minMs: 2, maxMs: 4 },
  percussion: { minMs: 3, maxMs: 6 },
  bass: { minMs: 5, maxMs: 8 },
  sub_bass: { minMs: 5, maxMs: 8 },
  synth_bass: { minMs: 4, maxMs: 7 },
  piano: { minMs: 8, maxMs: 12 },
  electric_piano: { minMs: 8, maxMs: 12 },
  organ: { minMs: 8, maxMs: 12 },
  pads: { minMs: 12, maxMs: 20 },
  ambient: { minMs: 12, maxMs: 20 },
  ambient_pad: { minMs: 12, maxMs: 20 },
  synth: { minMs: 10, maxMs: 16 },
  lead: { minMs: 6, maxMs: 10 },
  synth_lead: { minMs: 6, maxMs: 10 },
  pluck: { minMs: 4, maxMs: 8 },
  guitar: { minMs: 6, maxMs: 10 },
  acoustic_guitar: { minMs: 6, maxMs: 10 },
  electric_guitar: { minMs: 5, maxMs: 9 },
  strings: { minMs: 8, maxMs: 14 },
  violin: { minMs: 6, maxMs: 10 },
  cello: { minMs: 6, maxMs: 10 },
  fx: { minMs: 4, maxMs: 8 },
  riser: { minMs: 3, maxMs: 6 },
  impact: { minMs: 2, maxMs: 5 },
  vocals: { minMs: 5, maxMs: 10 }
};

const DURATION_CONFIGS: Record<string, DurationConfig> = {
  piano: { minPercent: 1.05, maxPercent: 1.12 },
  electric_piano: { minPercent: 1.05, maxPercent: 1.12 },
  organ: { minPercent: 1.05, maxPercent: 1.12 },
  pads: { minPercent: 1.10, maxPercent: 1.20 },
  ambient: { minPercent: 1.10, maxPercent: 1.20 },
  ambient_pad: { minPercent: 1.10, maxPercent: 1.20 },
  synth: { minPercent: 1.05, maxPercent: 1.15 },
  strings: { minPercent: 1.03, maxPercent: 1.08 },
  choir_pad: { minPercent: 1.10, maxPercent: 1.20 }
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function msToBeats(ms: number, bpm: number): number {
  return (ms / 1000) * (bpm / 60);
}

function beatsToMs(beats: number, bpm: number): number {
  return (beats / (bpm / 60)) * 1000;
}

function getTimingConfig(trackType: string): TimingConfig {
  return TIMING_CONFIGS[trackType] ?? { minMs: 8, maxMs: 12 };
}

function getDurationConfig(trackType: string): DurationConfig | null {
  return DURATION_CONFIGS[trackType] ?? null;
}

function mapTemplateToGroove(template: string | undefined): GrooveTemplate {
  switch (template) {
    case 'lofi':
      return 'lofi';
    case 'hiphop':
      return 'trap';
    case 'cinematic':
      return 'none';
    default:
      return 'none';
  }
}

function isDownbeat(time: number): boolean {
  const quarterNote = Math.round(time * 4);
  return Math.abs(time * 4 - quarterNote) < 0.005;
}

function isOffbeat(time: number): boolean {
  const eighthNotes = Math.round(time * 8);
  return Math.abs(time * 8 - eighthNotes) < 0.002 && eighthNotes % 2 === 1;
}

function getBeatPosition(time: number): number {
  const eighthNote = Math.round(time * 8);
  return eighthNote % 8;
}

function applyLofiGroove(notes: MidiGenNote[], seed: string): MidiGenNote[] {
  return notes.map((note, index) => {
    if (isOffbeat(note.time)) {
      const noteSeed = `${seed}:lofi:${index}:${note.midi}`;
      const delay = deterministicRange(noteSeed, 0.003, 0.008);
      return { ...note, time: note.time + delay };
    }
    return note;
  }).sort((a, b) => a.time - b.time || a.midi - b.midi);
}

function applyHouseGroove(notes: MidiGenNote[], seed: string): MidiGenNote[] {
  return applySwing(notes, 0.54, seed);
}

function applyTrapGroove(notes: MidiGenNote[], trackType: string, seed: string): MidiGenNote[] {
  if (trackType !== 'hihat' && trackType !== 'percussion') {
    return notes;
  }

  const sortedNotes = [...notes].sort((a, b) => a.time - b.time);
  const isHiHatRoll = sortedNotes.length >= 4;

  if (!isHiHatRoll) {
    return notes;
  }

  const sixteenthNotes = sortedNotes.filter(n => {
    const beatPos = getBeatPosition(n.time);
    return beatPos % 2 === 1;
  });

  if (sixteenthNotes.length < 4) {
    return notes;
  }

  return notes.map((note, index) => {
    if (isOffbeat(note.time)) {
      return note;
    }

    const rollNotes = notes.filter(n => 
      Math.abs(n.time - note.time) < 0.5 && 
      getBeatPosition(n.time) % 2 === 0
    );
    
    const noteIndexInRoll = rollNotes.findIndex(n => n.time === note.time);
    const rollLength = rollNotes.length;
    
    if (noteIndexInRoll === -1 || rollLength === 0) {
      return note;
    }

    const progress = noteIndexInRoll / Math.max(rollLength - 1, 1);
    const baseVelocity = 0.6 + (progress * 0.3);
    const randomVariation = deterministicRange(`${seed}:trap:${index}`, -0.03, 0.03);
    
    return {
      ...note,
      velocity: clamp(baseVelocity + randomVariation, 0.5, 0.95)
    };
  }).sort((a, b) => a.time - b.time || a.midi - b.midi);
}

function applyTimingHumanization(
  notes: MidiGenNote[],
  trackType: string,
  bpm: number,
  seed: string
): MidiGenNote[] {
  const config = getTimingConfig(trackType);
  const minBeats = msToBeats(config.minMs, bpm);
  const maxBeats = msToBeats(config.maxMs, bpm);

  return notes.map((note, index) => {
    const noteSeed = `${seed}:timing:${index}:${note.midi}`;
    const amplitude = deterministicRange(noteSeed, minBeats, maxBeats);
    const jitter = (deterministicUnit(`${noteSeed}:dir`) - 0.5) * 2;
    const offset = amplitude * jitter;

    return {
      ...note,
      time: Math.max(0, note.time + offset)
    };
  }).sort((a, b) => a.time - b.time || a.midi - b.midi);
}

function applyVelocityShaping(
  notes: MidiGenNote[],
  trackType: string,
  seed: string
): MidiGenNote[] {
  const isPercussive = ['drums', 'kick', 'snare', 'hihat', 'clap', 'percussion'].includes(trackType);
  const baseVariation = isPercussive ? 0.08 : 0.06;

  return notes.map((note, index) => {
    const noteSeed = `${seed}:velocity:${index}:${note.midi}`;
    const randomVar = deterministicRange(noteSeed, -baseVariation, baseVariation);
    
    let velocityOffset = randomVar;
    
    const beatPos = getBeatPosition(note.time);
    if (beatPos === 0 || beatPos === 4) {
      velocityOffset += baseVariation * 0.8;
    } else if (beatPos === 1 || beatPos === 5) {
      velocityOffset -= baseVariation * 0.5;
    }

    const adjustedVelocity = note.velocity + velocityOffset;
    return {
      ...note,
      velocity: clamp(adjustedVelocity, 0.12, 1)
    };
  }).sort((a, b) => a.time - b.time || a.midi - b.midi);
}

function applyDurationAdjustment(
  notes: MidiGenNote[],
  trackType: string,
  seed: string
): MidiGenNote[] {
  const config = getDurationConfig(trackType);
  
  if (!config) {
    if (trackType === 'bass' || trackType === 'sub_bass' || trackType === 'synth_bass') {
      return notes.map((note, index) => {
        const noteSeed = `${seed}:duration:${index}:${note.midi}`;
        const isSustained = note.duration > 0.5;
        
        if (isSustained) {
          const newDuration = note.duration * deterministicRange(noteSeed, 0.75, 0.85);
          return { ...note, duration: clamp(newDuration, 0.25, note.duration) };
        }
        return note;
      }).sort((a, b) => a.time - b.time || a.midi - b.midi);
    }
    return notes;
  }

  return notes.map((note, index) => {
    const noteSeed = `${seed}:duration:${index}:${note.midi}`;
    const multiplier = deterministicRange(noteSeed, config.minPercent, config.maxPercent);
    const newDuration = note.duration * multiplier;
    
    const maxExtension = 2.0;
    const cappedDuration = Math.min(newDuration, note.duration + maxExtension);
    
    return { ...note, duration: cappedDuration };
  }).sort((a, b) => a.time - b.time || a.midi - b.midi);
}

function applyTrapHiHatRamps(
  notes: MidiGenNote[],
  trackType: string,
  seed: string
): MidiGenNote[] {
  if (trackType !== 'hihat') {
    return notes;
  }

  const sortedNotes = [...notes].sort((a, b) => a.time - b.time);
  
  if (sortedNotes.length < 4) {
    return notes;
  }

  const rollPatterns = new Map<number, MidiGenNote[]>();
  
  for (const note of sortedNotes) {
    const barStart = Math.floor(note.time);
    const existing = rollPatterns.get(barStart) ?? [];
    existing.push(note);
    rollPatterns.set(barStart, existing);
  }

  let processedNotes = [...notes];

  for (const [, barNotes] of rollPatterns) {
    if (barNotes.length < 4) continue;

    const rollNotes = barNotes
      .filter(n => getBeatPosition(n.time) % 2 === 1)
      .sort((a, b) => a.time - b.time);

    if (rollNotes.length < 4) continue;

    processedNotes = processedNotes.map(note => {
      const rollIndex = rollNotes.findIndex(n => n.id === note.id);
      if (rollIndex === -1) return note;

      const progress = rollIndex / Math.max(rollNotes.length - 1, 1);
      const baseVelocity = 0.6 + (progress * 0.3);
      const randomVar = deterministicRange(`${seed}:hatramp:${note.time}`, -0.03, 0.03);
      const newVelocity = clamp(baseVelocity + randomVar, 0.55, 0.92);

      if (rollIndex === 0) {
        return { ...note, velocity: clamp(note.velocity + 0.05, 0.12, 1) };
      }

      return { ...note, velocity: newVelocity };
    });
  }

  return processedNotes.sort((a, b) => a.time - b.time || a.midi - b.midi);
}

function applyPhraseFinalBreath(
  notes: MidiGenNote[],
  trackType: string,
  intent: MusicalIntent | undefined,
  seed: string
): MidiGenNote[] {
  if (!intent?.melodicRole || notes.length < 2) {
    return notes;
  }
  const isMelodic =
    trackType === 'lead' ||
    trackType === 'synth_lead' ||
    trackType === 'pluck' ||
    trackType === 'piano' ||
    trackType === 'electric_piano';
  if (!isMelodic) {
    return notes;
  }
  const sorted = [...notes].sort((a, b) => a.time - b.time || a.midi - b.midi);
  const last = sorted[sorted.length - 1];
  if (!last) {
    return notes;
  }
  const taper = 0.06 + deterministicUnit(`${seed}:phrase-end`) * 0.06;
  return notes.map((n) =>
    n.id === last.id
      ? {
          ...n,
          duration: clamp(n.duration * (1.06 + taper * 0.5), 0.1, 4),
          velocity: clamp(n.velocity * (1 - taper * 0.4), 0.12, 1)
        }
      : n
  );
}

function applyMusicalIntentExpressive(
  notes: MidiGenNote[],
  trackType: string,
  section: ArrangementSection | undefined,
  intent: MusicalIntent | undefined,
  seed: string
): MidiGenNote[] {
  if (!intent?.dynamicArc || !section || notes.length === 0) {
    return notes;
  }
  const arc = intent.dynamicArc;
  if (arc === 'lift_to_chorus' && section === 'chorus') {
    const bump = 0.04 + deterministicUnit(`${seed}:lift`) * 0.05;
    return notes.map((n) => ({
      ...n,
      velocity: clamp(n.velocity * (1.06 + bump), 0.12, 1)
    }));
  }
  if (arc === 'crescendo' && (section === 'chorus' || section === 'build')) {
    const sorted = [...notes].sort((a, b) => a.time - b.time);
    const t0 = sorted[0]?.time ?? 0;
    const t1 = sorted[sorted.length - 1]?.time ?? t0 + 1;
    return notes.map((n) => {
      const w = t1 > t0 ? (n.time - t0) / (t1 - t0) : 0;
      const bump = w * 0.1;
      return { ...n, velocity: clamp(n.velocity * (1 + bump * 0.45), 0.12, 1) };
    });
  }
  return notes;
}

export function humanizeMidi(
  notes: MidiGenNote[],
  options: HumanizeOptions
): MidiGenNote[] {
  const { trackType, bpm, seed, grooveTemplate, musicalIntent, arrangementSection, instrumentId, skipRandomHumanization } = options;
  const seedBase = seed ?? `humanize:anon:${trackType}:${bpm}:${notes.length}`;

  if (notes.length === 0) {
    return notes;
  }

  const paletteInstrument = Boolean(
    skipRandomHumanization ||
      (instrumentId && isPaletteInstrumentId(preferPaletteInstrumentId(instrumentId)))
  );
  if (paletteInstrument) {
    return notes;
  }

  let processed = [...notes];

  const template = mapTemplateToGroove(grooveTemplate);
  
  if (template === 'lofi') {
    processed = applyLofiGroove(processed, seedBase);
  } else if (template === 'house') {
    processed = applyHouseGroove(processed, seedBase);
  } else if (template === 'trap') {
    processed = applyTrapGroove(processed, trackType, seedBase);
  }

  processed = applyTimingHumanization(processed, trackType, bpm, seedBase);
  processed = applyVelocityShaping(processed, trackType, seedBase);
  processed = applyDurationAdjustment(processed, trackType, seedBase);

  if (template === 'trap') {
    processed = applyTrapHiHatRamps(processed, trackType, seedBase);
  }

  processed = applyPhraseFinalBreath(processed, trackType, musicalIntent, seedBase);
  processed = applyMusicalIntentExpressive(processed, trackType, arrangementSection, musicalIntent, seedBase);

  return processed;
}

export function applyHumanization(
  trackType: TrackType,
  notes: MidiGenNote[],
  bpm: number,
  template?: string,
  seed?: string
): MidiGenNote[] {
  const effectiveSeed = seed ?? `humanize:apply:${trackType}:${bpm}:${notes.length}`;
  const templateGroove: GrooveTemplate = template === 'lofi' ? 'lofi' : template === 'hiphop' ? 'trap' : 'none';
  
  return humanizeMidi(notes, {
    trackType,
    bpm,
    seed: effectiveSeed,
    grooveTemplate: templateGroove
  });
}