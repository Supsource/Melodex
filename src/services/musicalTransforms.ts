import { barsToTicks, normalizeNoteVelocity } from '../common/clips';
import { blendQuantizeTimeTicks, parseBeatsPerBar } from '../common/midiQuantize';
import type { MidiNoteEvent, TrackType } from '../common/types';
import { noteAbsStartBar } from './interpreterProjectContext';
import { noteInBarRange, type BarRange } from './editPlan';

export type RhythmMode = 'subdivide' | 'syncopate' | 'activityRamp';
export type Subdivision = '8th' | '16th';

export interface RhythmicTransform {
  mode: RhythmMode;
  subdivision: Subdivision;
  amount: number;
  maxAddedNotes: number;
}

export interface DynamicTransform {
  arc: 'crescendo' | 'diminuendo';
  amount: number;
}

export interface DrumTransform {
  hatSubdivision?: Subdivision;
  ghostNotes?: number;
  closingFill?: boolean;
  maxAddedNotes: number;
}

export interface MusicalTransformSpec {
  rhythmic?: RhythmicTransform;
  dynamic?: DynamicTransform;
  drum?: DrumTransform;
}

export interface ApplyMusicalTransformsInput {
  notes: MidiNoteEvent[];
  clipStartBar: number;
  range: BarRange;
  timeSignature: string;
  trackType: TrackType;
  seed: string;
}

const HAT_PITCHES = new Set([42, 44, 46]);
const SNARE_PITCH = 38;
const KICK_PITCH = 36;
const DEFAULT_MAX_ADDED = 16;

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

function clamp01(value: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? clamp(value, 0, 1) : fallback;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return undefined;
  }
  return value as Record<string, unknown>;
}

function parseSubdivision(value: unknown): Subdivision {
  return value === '16th' ? '16th' : '8th';
}

export function parseMusicalTransformSpec(parameters: Record<string, unknown>): MusicalTransformSpec {
  const rhythmicRaw = asRecord(parameters.rhythmicTransform);
  const dynamicRaw = asRecord(parameters.dynamicTransform);
  const drumRaw = asRecord(parameters.drumTransform);

  const spec: MusicalTransformSpec = {};
  if (rhythmicRaw) {
    const mode = rhythmicRaw.mode;
    if (mode === 'subdivide' || mode === 'syncopate' || mode === 'activityRamp') {
      spec.rhythmic = {
        mode,
        subdivision: parseSubdivision(rhythmicRaw.subdivision),
        amount: clamp01(rhythmicRaw.amount as number, 0.6),
        maxAddedNotes: typeof rhythmicRaw.maxAddedNotes === 'number'
          ? Math.max(0, Math.floor(rhythmicRaw.maxAddedNotes))
          : DEFAULT_MAX_ADDED,
      };
    }
  }
  if (dynamicRaw && (dynamicRaw.arc === 'crescendo' || dynamicRaw.arc === 'diminuendo')) {
    spec.dynamic = {
      arc: dynamicRaw.arc,
      amount: clamp01(dynamicRaw.amount as number, 0.35),
    };
  }
  if (drumRaw && (
    drumRaw.hatSubdivision === '8th'
    || drumRaw.hatSubdivision === '16th'
    || typeof drumRaw.ghostNotes === 'number'
    || drumRaw.ghostNotes === true
    || drumRaw.closingFill === true
  )) {
    spec.drum = {
      ...(drumRaw.hatSubdivision === '8th' || drumRaw.hatSubdivision === '16th'
        ? { hatSubdivision: drumRaw.hatSubdivision }
        : {}),
      ...(typeof drumRaw.ghostNotes === 'number'
        ? { ghostNotes: clamp01(drumRaw.ghostNotes, 0) }
        : drumRaw.ghostNotes === true
          ? { ghostNotes: 0.5 }
          : {}),
      ...(drumRaw.closingFill === true ? { closingFill: true } : {}),
      maxAddedNotes: typeof drumRaw.maxAddedNotes === 'number'
        ? Math.max(0, Math.floor(drumRaw.maxAddedNotes))
        : DEFAULT_MAX_ADDED,
    };
  }
  return spec;
}

export function hasMusicalTransforms(parameters: Record<string, unknown>): boolean {
  const spec = parseMusicalTransformSpec(parameters);
  return Boolean(spec.rhythmic || spec.dynamic || spec.drum);
}

function subdivisionTicks(subdivision: Subdivision, timeSignature: string): number {
  const beats = parseBeatsPerBar(timeSignature);
  const barTicks = barsToTicks(1);
  const beatTicks = barTicks / Math.max(1, beats);
  return Math.max(1, Math.round(subdivision === '16th' ? beatTicks / 4 : beatTicks / 2));
}

function occupied(notes: MidiNoteEvent[], pitch: number, startTick: number): boolean {
  return notes.some((note) => note.pitch === pitch && Math.abs(note.startTick - startTick) < 2);
}

function makeId(seed: string, index: number): string {
  const raw = `${seed}:${index}`;
  let hash = 0;
  for (let i = 0; i < raw.length; i += 1) {
    hash = (hash * 31 + raw.charCodeAt(i)) | 0;
  }
  return `xf${(hash >>> 0).toString(16)}${index}`.slice(0, 16);
}

function cloneNote(
  source: MidiNoteEvent,
  startTick: number,
  durationTicks: number,
  velocity: number,
  pitch: number,
  id: string
): MidiNoteEvent {
  return {
    ...source,
    id,
    pitch,
    startTick: Math.max(0, Math.round(startTick)),
    durationTicks: Math.max(1, Math.round(durationTicks)),
    velocity: normalizeNoteVelocity(velocity),
  };
}

function subdivideNotes(
  notes: MidiNoteEvent[],
  clipStartBar: number,
  range: BarRange,
  spec: RhythmicTransform,
  timeSignature: string,
  seed: string
): MidiNoteEvent[] {
  const offset = subdivisionTicks(spec.subdivision, timeSignature);
  const sorted = [...notes].sort((a, b) => a.startTick - b.startTick);
  const take = Math.max(1, Math.ceil(sorted.length * spec.amount));
  const next = [...notes];
  let added = 0;
  let serial = 0;
  for (const note of sorted.slice(0, take)) {
    if (added >= spec.maxAddedNotes) {
      break;
    }
    const startTick = blendQuantizeTimeTicks(note.startTick + offset, Math.max(1, Math.round(offset / 2)), 1);
    if (!noteInBarRange(startTick, clipStartBar, range)) {
      continue;
    }
    if (occupied(next, note.pitch, startTick)) {
      continue;
    }
    next.push(cloneNote(
      note,
      startTick,
      Math.max(1, Math.round(note.durationTicks * 0.55)),
      Math.max(1, Math.round(note.velocity * 0.88)),
      note.pitch,
      makeId(seed, serial)
    ));
    serial += 1;
    added += 1;
  }
  return next;
}

function syncopateNotes(
  notes: MidiNoteEvent[],
  clipStartBar: number,
  range: BarRange,
  spec: RhythmicTransform,
  timeSignature: string
): MidiNoteEvent[] {
  const offset = Math.max(1, Math.round(subdivisionTicks(spec.subdivision, timeSignature) / 2));
  const sorted = [...notes].sort((a, b) => a.startTick - b.startTick);
  const takeCount = Math.max(1, Math.ceil(sorted.length * spec.amount));
  const shiftIds = new Set(sorted.slice(0, takeCount).map((note) => note.id));
  return notes.map((note) => {
    if (!shiftIds.has(note.id)) {
      return note;
    }
    const startTick = note.startTick + offset;
    if (!noteInBarRange(startTick, clipStartBar, range)) {
      return note;
    }
    return { ...note, startTick };
  });
}

function applyRhythm(
  notes: MidiNoteEvent[],
  input: ApplyMusicalTransformsInput,
  spec: RhythmicTransform
): MidiNoteEvent[] {
  if (spec.mode === 'syncopate') {
    return syncopateNotes(notes, input.clipStartBar, input.range, spec, input.timeSignature);
  }
  const source = spec.mode === 'activityRamp'
    ? notes.filter((note) => {
      const abs = noteAbsStartBar(note.startTick, input.clipStartBar);
      const mid = input.range.startBar + (input.range.endBar - input.range.startBar) / 2;
      return abs >= mid;
    })
    : notes;
  const extras = subdivideNotes(source, input.clipStartBar, input.range, spec, input.timeSignature, `${input.seed}:r`);
  const extraOnly = extras.filter((note) => !notes.some((existing) => existing.id === note.id));
  return [...notes, ...extraOnly];
}

function applyDynamics(
  notes: MidiNoteEvent[],
  input: ApplyMusicalTransformsInput,
  spec: DynamicTransform
): MidiNoteEvent[] {
  const span = Math.max(0.0001, input.range.endBar - input.range.startBar);
  return notes.map((note) => {
    const abs = noteAbsStartBar(note.startTick, input.clipStartBar);
    const t = clamp((abs - input.range.startBar) / span, 0, 1);
    const factor = spec.arc === 'crescendo' ? 1 + spec.amount * t : 1 - spec.amount * t;
    return {
      ...note,
      velocity: normalizeNoteVelocity(note.velocity * factor),
    };
  });
}

function addCapped(
  notes: MidiNoteEvent[],
  candidate: MidiNoteEvent,
  clipStartBar: number,
  range: BarRange,
  added: { count: number },
  maxAdded: number
): MidiNoteEvent[] {
  if (added.count >= maxAdded) {
    return notes;
  }
  if (!noteInBarRange(candidate.startTick, clipStartBar, range)) {
    return notes;
  }
  if (occupied(notes, candidate.pitch, candidate.startTick)) {
    return notes;
  }
  added.count += 1;
  return [...notes, candidate];
}

function applyDrums(
  notes: MidiNoteEvent[],
  input: ApplyMusicalTransformsInput,
  spec: DrumTransform
): MidiNoteEvent[] {
  const drumLike = input.trackType === 'drums'
    || input.trackType === 'percussion'
    || input.trackType === 'kick'
    || input.trackType === 'snare'
    || input.trackType === 'hihat'
    || input.trackType === 'clap';
  if (!drumLike) {
    return notes;
  }
  let next = [...notes];
  const added = { count: 0 };
  const seed = `${input.seed}:d`;
  let serial = 0;

  if (spec.hatSubdivision) {
    const step = subdivisionTicks(spec.hatSubdivision, input.timeSignature);
    const pulse = notes.filter((note) => note.pitch === KICK_PITCH || HAT_PITCHES.has(note.pitch));
    const hatPitch = notes.find((note) => HAT_PITCHES.has(note.pitch))?.pitch ?? 42;
    const origins = pulse.length > 0 ? pulse : notes;
    for (const origin of origins) {
      const startTick = origin.startTick + step;
      next = addCapped(
        next,
        cloneNote(origin, startTick, Math.max(1, Math.round(step * 0.4)), Math.max(1, Math.round(origin.velocity * 0.55)), hatPitch, makeId(seed, serial)),
        input.clipStartBar,
        input.range,
        added,
        spec.maxAddedNotes
      );
      serial += 1;
    }
  }

  const ghostAmount = spec.ghostNotes ?? 0;
  if (ghostAmount > 0) {
    const snares = notes.filter((note) => note.pitch === SNARE_PITCH);
    const off = subdivisionTicks('16th', input.timeSignature);
    const take = Math.max(1, Math.ceil(snares.length * ghostAmount));
    for (const snare of snares.slice(0, take)) {
      next = addCapped(
        next,
        cloneNote(snare, snare.startTick + off, Math.max(1, Math.round(snare.durationTicks * 0.5)), Math.max(1, Math.round(snare.velocity * 0.4)), SNARE_PITCH, makeId(seed, serial)),
        input.clipStartBar,
        input.range,
        added,
        spec.maxAddedNotes
      );
      serial += 1;
    }
  }

  if (spec.closingFill) {
    const lastBarStart = input.range.endBar - 1;
    const lastBarRange: BarRange = { startBar: lastBarStart, endBar: input.range.endBar };
    const sources = notes.filter((note) => (
      (note.pitch === KICK_PITCH || note.pitch === SNARE_PITCH)
      && noteInBarRange(note.startTick, input.clipStartBar, lastBarRange)
    ));
    const fallback = notes.filter((note) => note.pitch === KICK_PITCH || note.pitch === SNARE_PITCH);
    const fillSource = sources.length > 0 ? sources : fallback.slice(-2);
    const sixteenth = subdivisionTicks('16th', input.timeSignature);
    for (const source of fillSource) {
      next = addCapped(
        next,
        cloneNote(source, source.startTick + sixteenth, Math.max(1, Math.round(sixteenth * 0.8)), source.velocity, source.pitch, makeId(seed, serial)),
        input.clipStartBar,
        lastBarRange,
        added,
        spec.maxAddedNotes
      );
      serial += 1;
    }
  }

  return next;
}

export function applyMusicalTransforms(
  notes: MidiNoteEvent[],
  input: ApplyMusicalTransformsInput,
  spec: MusicalTransformSpec = parseMusicalTransformSpec({})
): MidiNoteEvent[] {
  let next = [...notes];
  if (spec.rhythmic) {
    next = applyRhythm(next, input, spec.rhythmic);
  }
  if (spec.dynamic) {
    next = applyDynamics(next, input, spec.dynamic);
  }
  if (spec.drum) {
    next = applyDrums(next, input, spec.drum);
  }
  return next.filter((note) => noteInBarRange(note.startTick, input.clipStartBar, input.range));
}
