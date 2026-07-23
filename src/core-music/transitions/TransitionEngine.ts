import type { SectionIntent, PhraseNote } from '../types';
import { deterministicUnit, deterministicRange, deterministicPick, deterministicInt } from '../prng';

// ---------------------------------------------------------------------------
// Transition types with musically appropriate content
// ---------------------------------------------------------------------------

export function generateTransitionNotes(
  fromSection: SectionIntent,
  toSection: SectionIntent,
  transitionType: string,
  scale: number[],
  seed: string,
): PhraseNote[] {
  switch (transitionType) {
    case 'buildup':
      return generateBuildup(fromSection, toSection, scale, seed);
    case 'breakdown':
      return generateBreakdown(fromSection, toSection, scale, seed);
    case 'lift':
      return generateLift(fromSection, toSection, scale, seed);
    case 'fill':
      return generateFill(fromSection, toSection, scale, seed);
    case 'drop':
      return generateDrop(fromSection, toSection, scale, seed);
    case 'crossfade':
      return generateCrossfade(fromSection, toSection, scale, seed);
    case 'cut':
    default:
      return generateCut(fromSection, toSection, scale, seed);
  }
}

// ---------------------------------------------------------------------------
// Buildup — escalating energy toward next section
// ---------------------------------------------------------------------------

function generateBuildup(from: SectionIntent, to: SectionIntent, scale: number[], seed: string): PhraseNote[] {
  const notes: PhraseNote[] = [];
  const transitionBar = to.startBar - 1;
  const beatStart = (transitionBar - 1) * 4;

  // Snare roll / riser effect
  const rollDensity = 16; // 16th notes
  for (let i = 0; i < rollDensity; i++) {
    const phase = i / rollDensity;
    const beat = beatStart + (i / rollDensity) * 8; // over 2 bars

    // Rising pitch on percussion-like tones
    notes.push({
      pitch: 38, // snare
      startBeat: beat,
      duration: 0.15,
      velocity: 0.3 + phase * 0.6,
    });
  }

  // Rising scale run in final bar
  const runStart = transitionBar * 4 - 4;
  for (let i = 0; i < 8; i++) {
    const scaleIdx = i % scale.length;
    const octaveOffset = Math.floor(i / scale.length);
    const scaleNote = scale[scaleIdx] ?? 0;
    const pitch = 60 + scaleNote + octaveOffset * 12;
    const beat = runStart + i * 0.5;

    notes.push({
      pitch,
      startBeat: beat,
      duration: 0.4,
      velocity: 0.4 + (i / 8) * 0.5,
    });
  }

  // Impact crash just before the next section downbeat (half-open clip window)
  notes.push({
    pitch: 49, // crash
    startBeat: to.startBar * 4 - 4 - 0.01,
    duration: 2.0,
    velocity: 0.95,
  });

  return notes;
}

// ---------------------------------------------------------------------------
// Breakdown — energy reduction, creating contrast
// ---------------------------------------------------------------------------

function generateBreakdown(from: SectionIntent, to: SectionIntent, scale: number[], seed: string): PhraseNote[] {
  const notes: PhraseNote[] = [];
  const beatStart = (to.startBar - 1) * 4;

  // Descending melody fragment
  for (let i = 0; i < 4; i++) {
    const scaleIdx = (scale.length - 1 - i) % scale.length;
    const scaleNote = scale[scaleIdx] ?? 0;
    const pitch = 72 + scaleNote - i * 2;

    notes.push({
      pitch: Math.max(48, pitch),
      startBeat: beatStart + i * 0.75,
      duration: 0.6,
      velocity: 0.6 - i * 0.1,
    });
  }

  // Fade-out texture
  notes.push({
    pitch: (scale[0] ?? 0) + 60,
    startBeat: beatStart + 3,
    duration: 1.5,
    velocity: 0.3,
  });

  return notes;
}

// ---------------------------------------------------------------------------
// Lift — upward momentum leading into chorus/drop
// ---------------------------------------------------------------------------

function generateLift(from: SectionIntent, to: SectionIntent, scale: number[], seed: string): PhraseNote[] {
  const notes: PhraseNote[] = [];
  const beatStart = (to.startBar - 1) * 4;

  // Rising arpeggio
  const root = scale[0] ?? 0;
  const third = scale[2] ?? (root + 3);
  const fifth = scale[4] ?? (root + 7);
  const pitchPattern = [root, third, fifth, root + 12, third + 12, fifth + 12];

  for (let i = 0; i < 6; i++) {
    const pitch = 60 + (pitchPattern[i] ?? 0);
    notes.push({
      pitch,
      startBeat: beatStart + i * 0.5,
      duration: 0.4,
      velocity: 0.5 + (i / 6) * 0.4,
    });
  }

  // Anticipation hit
  notes.push({
    pitch: 36, // kick
    startBeat: beatStart + 3.5,
    duration: 0.3,
    velocity: 0.85,
  });

  return notes;
}

// ---------------------------------------------------------------------------
// Fill — drum fill with energy transition
// ---------------------------------------------------------------------------

function generateFill(from: SectionIntent, to: SectionIntent, scale: number[], seed: string): PhraseNote[] {
  const notes: PhraseNote[] = [];
  const beatStart = (to.startBar - 1) * 4;

  // Tom roll descending
  const toms = [47, 45, 43, 41]; // High to low tom
  for (let i = 0; i < 4; i++) {
    const tomPitch = toms[i] ?? 43;
    notes.push({
      pitch: tomPitch,
      startBeat: beatStart + 2 + i * 0.5,
      duration: 0.3,
      velocity: 0.65 + i * 0.08,
    });
  }

  // Crash just before the next section downbeat (half-open clip window)
  notes.push({
    pitch: 49,
    startBeat: to.startBar * 4 - 4 - 0.01,
    duration: 1.5,
    velocity: 0.88,
  });

  // Kick accent
  notes.push({
    pitch: 36,
    startBeat: beatStart + 3.75,
    duration: 0.2,
    velocity: 0.9,
  });

  return notes;
}

// ---------------------------------------------------------------------------
// Drop — maximum impact moment
// ---------------------------------------------------------------------------

function generateDrop(from: SectionIntent, to: SectionIntent, scale: number[], seed: string): PhraseNote[] {
  const notes: PhraseNote[] = [];
  // Place impact just before the section downbeat so it survives half-open clip windows
  const dropBeat = to.startBar * 4 - 4 - 0.01;

  // Silence/tension in the bar before (no notes in first 3 beats)

  // Sub bass impact
  const root = scale[0] ?? 0;
  notes.push({
    pitch: root + 24, // Low sub
    startBeat: dropBeat,
    duration: 2.0,
    velocity: 1.0,
  });

  // Multi-layered crash
  notes.push({
    pitch: 49,
    startBeat: dropBeat,
    duration: 3.0,
    velocity: 1.0,
  });
  notes.push({
    pitch: 57, // second crash
    startBeat: dropBeat + 0.02,
    duration: 2.5,
    velocity: 0.9,
  });

  // Kick layered with the drop
  notes.push({
    pitch: 36,
    startBeat: dropBeat,
    duration: 0.5,
    velocity: 1.0,
  });

  // Reverse riser effect (represented as ascending notes before drop)
  for (let i = 0; i < 8; i++) {
    const phase = i / 8;
    notes.push({
      pitch: 38, // snare roll into drop
      startBeat: dropBeat - 2 + i * 0.25,
      duration: 0.12,
      velocity: 0.3 + phase * 0.65,
    });
  }

  return notes;
}

// ---------------------------------------------------------------------------
// Crossfade — gentle transition between sections
// ---------------------------------------------------------------------------

function generateCrossfade(from: SectionIntent, to: SectionIntent, scale: number[], seed: string): PhraseNote[] {
  const notes: PhraseNote[] = [];
  const beatStart = (to.startBar - 1) * 4;

  // Gentle tonal transition
  const root = scale[0] ?? 0;
  notes.push({
    pitch: root + 60,
    startBeat: beatStart,
    duration: 3.0,
    velocity: 0.35,
  });

  // Soft ride bell
  notes.push({
    pitch: 53, // ride bell
    startBeat: beatStart + 2,
    duration: 1.5,
    velocity: 0.4,
  });

  return notes;
}

// ---------------------------------------------------------------------------
// Cut — minimal transition, just a crash or accent
// ---------------------------------------------------------------------------

function generateCut(from: SectionIntent, to: SectionIntent, scale: number[], seed: string): PhraseNote[] {
  const notes: PhraseNote[] = [];

  if (to.energy > 0.5) {
    // Crash just before the section downbeat (half-open clip window)
    notes.push({
      pitch: 49,
      startBeat: to.startBar * 4 - 4 - 0.01,
      duration: 1.5,
      velocity: 0.7 + to.energy * 0.2,
    });
  }

  return notes;
}
