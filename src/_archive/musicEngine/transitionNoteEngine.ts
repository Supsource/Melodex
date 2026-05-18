/**
 * transitionNoteEngine.ts
 *
 * Adds passing notes, anticipations, pickups, and fills at:
 * - section boundaries
 * - bar endings
 * - pre-chorus moments
 * - phrase boundaries
 *
 * This runs after initial generation but before humanization.
 * All additions are deterministic, harmonically aware, and groove-preserving.
 */

import type { MidiNoteEvent, ArrangementSection, TrackRole } from '../common/types';
import { deterministicUnit, deterministicRange } from './grooveHumanizer';
import type { DensityProfile } from './densityProfiles';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface TransitionConfig {
  genreId: string;
  role: TrackRole;
  section: ArrangementSection;
  nextSection?: ArrangementSection;
  barLength: number;
  intensity: number;
  seed: string;
  profile: DensityProfile;
  getChordTonesFn?: (time: number) => number[];
  isFirstSection?: boolean;
  isLastSection?: boolean;
}

// ---------------------------------------------------------------------------
// Main entry point
// ---------------------------------------------------------------------------

export function applyTransitionNotes(
  notes: MidiNoteEvent[],
  barStart: number,
  barLength: number,
  config: TransitionConfig
): MidiNoteEvent[] {
  if (notes.length === 0) return notes;

  const additions: MidiNoteEvent[] = [];
  const seed = `${config.seed}:trans`;
  const sectionEndTime = barStart - 1 + barLength;

  const sorted = [...notes].sort((a, b) => a.time - b.time);

  addAnticipations(sorted, additions, barStart, config, seed);
  addBarEndings(sorted, additions, barStart, barLength, config, seed);
  addPassingTones(sorted, additions, config, seed);
  addPickups(sorted, additions, barStart, config, seed);
  addPreChorusFill(sorted, additions, sectionEndTime, config, seed);

  if (additions.length === 0) return notes;

  return [...notes, ...additions]
    .sort((a, b) => a.time - b.time || a.midi - b.midi);
}

// ---------------------------------------------------------------------------
// Anticipations: sneak in a chord tone just before beat 1 of next section
// ---------------------------------------------------------------------------

function addAnticipations(
  sorted: MidiNoteEvent[],
  additions: MidiNoteEvent[],
  barStart: number,
  config: TransitionConfig,
  seed: string
): void {
  if (config.isFirstSection || !config.nextSection) return;

  const anticipTargetTime = barStart - 1 - 0.125;
  const hasNoteAtTarget = sorted.some(
    (n) => Math.abs(n.time - anticipTargetTime) < 0.1
  );
  if (hasNoteAtTarget) return;

  const dice = deterministicUnit(`${seed}:antic:${barStart}`);
  if (dice >= config.profile.anticipationProbability) return;

  const tones = config.getChordTonesFn?.(barStart - 1) ?? [];
  if (tones.length === 0) return;

  const midi = tones[Math.floor(deterministicUnit(`${seed}:antic-midi:${barStart}`) * tones.length)] ?? tones[0] ?? 60;
  const velocity = clamp(
    0.5 * config.intensity * deterministicRange(`${seed}:antic-vel:${barStart}`, 0.6, 0.9),
    0.12,
    0.85
  );

  additions.push(makeTransitionNote(
    midi,
    anticipTargetTime,
    0.1,
    velocity,
    `${seed}:antic:${barStart}`
  ));
}

// ---------------------------------------------------------------------------
// Bar endings: add fill notes at the end of bars (beats 3.5-3.75)
// ---------------------------------------------------------------------------

function addBarEndings(
  sorted: MidiNoteEvent[],
  additions: MidiNoteEvent[],
  barStart: number,
  barLength: number,
  config: TransitionConfig,
  seed: string
): void {
  if (config.role === 'drums' || config.role === 'rhythm') {
    addDrumFillEndings(sorted, additions, barStart, barLength, config, seed);
    return;
  }

  for (let bar = 0; bar < barLength; bar++) {
    const barTime = barStart - 1 + bar;
    const barEndBeat = barTime + 1;

    const isLastBarOfSection = bar === barLength - 1;
    const dice = deterministicUnit(`${seed}:bar-end:${bar}`);
    const fillChance = isLastBarOfSection
      ? config.profile.anticipationProbability * 1.5
      : config.profile.anticipationProbability * 0.5;

    if (dice >= fillChance) continue;

    const endingBeat = deterministicUnit(`${seed}:end-beat:${bar}`) > 0.5 ? 3.75 : 3.5;
    const noteTime = barTime + endingBeat / 4;

    const hasExisting = sorted.some(
      (n) => Math.abs(n.time - noteTime) < 0.1
    );
    if (hasExisting) continue;

    const tones = config.getChordTonesFn?.(noteTime) ?? [];
    if (tones.length === 0) continue;

    const toneIdx = Math.floor(deterministicUnit(`${seed}:end-tone:${bar}`) * tones.length);
    const midi = tones[Math.min(toneIdx, tones.length - 1)] ?? tones[0] ?? 60;

    let octShift = 0;
    if (deterministicUnit(`${seed}:end-oct:${bar}`) < config.profile.octaveJumpProbability) {
      octShift = deterministicUnit(`${seed}:end-oct-dir:${bar}`) > 0.5 ? 12 : -12;
    }

    additions.push(makeTransitionNote(
      clamp(midi + octShift, config.profile.octaveRange[0], config.profile.octaveRange[1]),
      noteTime,
      0.12,
      clamp(0.4 * config.intensity, 0.15, 0.7),
      `${seed}:end:${bar}`
    ));
  }
}

// ---------------------------------------------------------------------------
// Drum fill endings: add snare/kick fills at bar endings
// ---------------------------------------------------------------------------

function addDrumFillEndings(
  sorted: MidiNoteEvent[],
  additions: MidiNoteEvent[],
  barStart: number,
  barLength: number,
  config: TransitionConfig,
  seed: string
): void {
  for (let bar = 0; bar < barLength; bar++) {
    const barTime = barStart - 1 + bar;
    const barEnd = barTime + 1;

    const isLastBar = bar === barLength - 1 && !config.isLastSection;
    const isEvery4th = bar > 0 && bar % 4 === 3;

    if (!isLastBar && !isEvery4th) continue;

    const fillProb = isLastBar ? 0.5 : 0.25;
    if (deterministicUnit(`${seed}:drum-fill:${bar}`) >= fillProb) continue;

    const pattern8th = deterministicUnit(`${seed}:fill-8th:${bar}`) > 0.5;
    const steps = pattern8th ? [3.5, 3.75] : [3.25, 3.5, 3.75];
    const midiBase = deterministicUnit(`${seed}:fill-pitch:${bar}`) > 0.5 ? 36 : 38;

    steps.forEach((step, i) => {
      const noteTime = barTime + step / 4;
      if (noteTime >= barEnd) return;

      const hasExisting = sorted.some((n) => Math.abs(n.time - noteTime) < 0.08);
      if (hasExisting) return;

      const velocity = clamp(
        0.5 + 0.15 * config.intensity - i * 0.04,
        0.18,
        0.85
      );
      const pitch = i % 2 === 0 ? midiBase : (midiBase === 36 ? 38 : 36);
      additions.push(makeTransitionNote(
        pitch,
        noteTime,
        0.06,
        velocity,
        `${seed}:fill:${bar}:${i}`
      ));
    });
  }
}

// ---------------------------------------------------------------------------
// Passing tones: add chromatic/scale passing notes between adjacent chord tones
// ---------------------------------------------------------------------------

function addPassingTones(
  sorted: MidiNoteEvent[],
  additions: MidiNoteEvent[],
  config: TransitionConfig,
  seed: string
): void {
  if (config.role === 'drums' || config.role === 'rhythm') return;
  if (sorted.length < 2) return;

  for (let i = 0; i < sorted.length - 1; i++) {
    const current = sorted[i]!;
    const next = sorted[i + 1]!;

    const gapBeats = (next.time - current.time - current.duration) * 4;
    if (gapBeats < 1.5 || gapBeats > 4) continue;

    const passTime = current.time + current.duration + gapBeats / 8 / 4;
    if (passTime >= next.time) continue;

    const dice = deterministicUnit(`${seed}:pass:${i}`);
    if (dice >= config.profile.passingToneFrequency) continue;

    const diff = next.midi - current.midi;
    const absDiff = Math.abs(diff);
    if (absDiff < 3 || absDiff > 12) continue;

    const passingMidi = Math.round(current.midi + diff * 0.5);
    const velocity = clamp(
      (current.velocity + next.velocity) * 0.35 * deterministicRange(`${seed}:pass-vel:${i}`, 0.6, 0.9),
      0.12,
      0.7
    );

    additions.push(makeTransitionNote(
      passingMidi,
      passTime,
      0.08,
      velocity,
      `${seed}:pass:${i}`
    ));
  }
}

// ---------------------------------------------------------------------------
// Pickups: add pickup notes at section starts (beats -0.25 to -0.5)
// ---------------------------------------------------------------------------

function addPickups(
  sorted: MidiNoteEvent[],
  additions: MidiNoteEvent[],
  barStart: number,
  config: TransitionConfig,
  seed: string
): void {
  if (config.isFirstSection) return;
  if (config.role === 'drums' || config.role === 'rhythm') return;

  const pickupTime = barStart - 1 - 0.25;
  const hasNote = sorted.some((n) => Math.abs(n.time - pickupTime) < 0.15);
  if (hasNote) return;

  const dice = deterministicUnit(`${seed}:pickup:${barStart}`);
  if (dice >= config.profile.passingToneFrequency * 0.6) return;

  const tones = config.getChordTonesFn?.(barStart - 1) ?? [];
  if (tones.length === 0) return;

  const midi = tones[Math.floor(deterministicUnit(`${seed}:pick-midi:${barStart}`) * tones.length)] ?? tones[0] ?? 60;
  const octShift = deterministicUnit(`${seed}:pick-oct:${barStart}`) < config.profile.octaveJumpProbability * 0.5
    ? 12
    : 0;

  additions.push(makeTransitionNote(
    clamp(midi + octShift, config.profile.octaveRange[0], config.profile.octaveRange[1]),
    pickupTime,
    0.1,
    clamp(0.45 * config.intensity, 0.15, 0.7),
    `${seed}:pickup:${barStart}`
  ));
}

// ---------------------------------------------------------------------------
// Pre-chorus fill: add energy buildup at the end of pre-chorus sections
// ---------------------------------------------------------------------------

function addPreChorusFill(
  sorted: MidiNoteEvent[],
  additions: MidiNoteEvent[],
  sectionEndTime: number,
  config: TransitionConfig,
  seed: string
): void {
  if (config.nextSection !== 'chorus') return;
  if (config.role === 'texture' || config.role === 'fx') return;

  const fillStart = sectionEndTime - 0.5;
  const fillEnd = sectionEndTime - 0.05;

  if (config.role === 'drums' || config.role === 'rhythm') {
    const pattern = [3.25, 3.375, 3.5, 3.625, 3.75, 3.875];
    pattern.forEach((beat, i) => {
      const noteTime = fillStart + (beat - 3) / 4;
      if (noteTime >= fillEnd) return;
      const pitch = i % 3 === 0 ? 36 : i % 3 === 1 ? 38 : 42;
      const velocity = clamp(0.4 + 0.3 * (i / pattern.length), 0.2, 0.85);
      additions.push(makeTransitionNote(
        pitch,
        noteTime,
        0.05,
        velocity,
        `${seed}:prechorus:${i}`
      ));
    });
  } else {
    const tones = config.getChordTonesFn?.(sectionEndTime - 0.5) ?? [];
    if (tones.length === 0) return;

    const midi = tones[Math.floor(deterministicUnit(`${seed}:pc-midi`) * tones.length)] ?? tones[0] ?? 60;
    additions.push(makeTransitionNote(
      clamp(midi + 12, config.profile.octaveRange[0], config.profile.octaveRange[1]),
      fillStart,
      0.12,
      clamp(0.55 * config.intensity, 0.25, 0.8),
      `${seed}:prechorus`
    ));
  }
}

// ---------------------------------------------------------------------------
// Helper
// ---------------------------------------------------------------------------

let _noteUid = 0;

function makeTransitionNote(
  midi: number,
  time: number,
  duration: number,
  velocity: number,
  seed: string
): MidiNoteEvent {
  _noteUid++;
  const id = `trn-${((_noteUid * 2654435761) >>> 0).toString(16).slice(0, 8)}`;
  return {
    id,
    pitch: midi,
    midi,
    time: Number(time.toFixed(4)),
    duration: Number(Math.max(0.04, duration).toFixed(4)),
    velocity: clamp(velocity, 0.08, 1),
    startTick: 0,
    durationTicks: 0,
    channel: 0,
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
