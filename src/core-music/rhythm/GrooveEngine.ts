import type { SongIntent, PhraseNote, SectionType } from '../types';
import { deterministicPick, deterministicUnit, deterministicRange, deterministicInt } from '../prng';

interface MicrotimingTemplate {
  name: string;
  offsets: number[];
  velocities: number[];
}

interface VelocityProfile {
  accents: number[];
  ghostProb: number;
  ghostVel: number;
}

type DrumVoice = 'kick' | 'snare' | 'hihat' | 'clap' | 'percussion' | 'crash' | 'ride' | 'tom';

const MICROTIMING_TEMPLATES: Record<string, MicrotimingTemplate> = {
  straight: {
    name: 'Straight',
    offsets: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    velocities: [1, 0.8, 0.9, 0.7, 1, 0.7, 0.85, 0.6, 0.95, 0.75, 0.85, 0.65, 0.9, 0.7, 0.8, 0.6],
  },
  lofi_lazy: {
    name: 'Lo-fi Lazy',
    offsets: [0, 0.06, 0, 0.08, 0, 0.06, 0, 0.08, 0, 0.05, 0, 0.07, 0, 0.06, 0, 0.08],
    velocities: [0.9, 0.5, 0.75, 0.45, 0.85, 0.45, 0.7, 0.4, 0.8, 0.5, 0.7, 0.45, 0.85, 0.5, 0.75, 0.45],
  },
  swung: {
    name: 'Swing',
    offsets: [0, 0.12, 0, 0.14, 0, 0.12, 0, 0.14, 0, 0.12, 0, 0.14, 0, 0.12, 0, 0.14],
    velocities: [1, 0.6, 0.85, 0.55, 0.95, 0.6, 0.8, 0.5, 0.95, 0.6, 0.85, 0.55, 0.9, 0.6, 0.8, 0.5],
  },
  trap_push: {
    name: 'Trap Push',
    offsets: [0, 0.1, 0, 0.12, 0, 0.1, 0, 0.12, 0, 0.08, 0, 0.1, 0, 0.08, 0, 0.1],
    velocities: [0.95, 0.65, 0.8, 0.55, 1, 0.6, 0.8, 0.5, 0.9, 0.6, 0.8, 0.55, 0.95, 0.6, 0.8, 0.5],
  },
  boom_bap: {
    name: 'Boom Bap',
    offsets: [0, 0.04, 0, 0.06, 0, 0.04, 0, 0.06, 0, 0.04, 0, 0.06, 0, 0.04, 0, 0.06],
    velocities: [1, 0.7, 0.9, 0.6, 1, 0.65, 0.85, 0.55, 0.95, 0.65, 0.85, 0.55, 0.95, 0.6, 0.85, 0.55],
  },
  house_drive: {
    name: 'House Drive',
    offsets: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    velocities: [1, 0.85, 0.9, 0.8, 1, 0.8, 0.9, 0.75, 0.9, 0.8, 0.85, 0.75, 0.9, 0.8, 0.85, 0.75],
  },
  swung_hard: {
    name: 'Swing Hard',
    offsets: [0, 0.18, 0.02, 0.21, 0, 0.18, 0.02, 0.21, 0, 0.18, 0.02, 0.21, 0, 0.18, 0.02, 0.21],
    velocities: [1, 0.5, 0.8, 0.45, 0.95, 0.5, 0.75, 0.4, 0.95, 0.5, 0.8, 0.45, 0.9, 0.5, 0.75, 0.4],
  },
};

const VELOCITY_PROFILES: Record<string, VelocityProfile> = {
  kick: {
    accents: [1, 0.7, 0.85, 0.65, 0.95, 0.65, 0.8, 0.6, 0.9, 0.65, 0.8, 0.6, 0.85, 0.6, 0.75, 0.55],
    ghostProb: 0.05,
    ghostVel: 0.25,
  },
  snare: {
    accents: [0.6, 0.5, 0.55, 0.45, 1, 0.55, 0.6, 0.45, 0.55, 0.45, 0.5, 0.4, 0.95, 0.5, 0.55, 0.45],
    ghostProb: 0.15,
    ghostVel: 0.3,
  },
  hihat: {
    accents: [0.75, 0.55, 0.7, 0.5, 0.8, 0.55, 0.7, 0.5, 0.75, 0.5, 0.7, 0.5, 0.8, 0.55, 0.7, 0.5],
    ghostProb: 0.1,
    ghostVel: 0.35,
  },
};

const DRUM_FILLS: Record<string, { sixteenths: number[]; velocities: number[] }> = {
  roll: {
    sixteenths: [12, 13, 14, 15],
    velocities: [0.5, 0.6, 0.7, 0.8],
  },
  crash: {
    sixteenths: [0, 8],
    velocities: [1, 0.9],
  },
  syncopated: {
    sixteenths: [2, 5, 11, 14],
    velocities: [0.7, 0.6, 0.8, 0.7],
  },
  buildup: {
    sixteenths: [8, 9, 10, 11, 12, 13, 14, 15],
    velocities: [0.5, 0.55, 0.6, 0.65, 0.7, 0.78, 0.85, 0.95],
  },
  tom_run: {
    sixteenths: [4, 7, 10, 13],
    velocities: [0.65, 0.7, 0.78, 0.85],
  },
};

function selectGroove(genre: string, seed: string): MicrotimingTemplate {
  const genreGrooves: Record<string, string[]> = {
    lofi: ['lofi_lazy', 'straight', 'swung'],
    bollywood: ['boom_bap', 'swung', 'straight'],
    edm: ['house_drive', 'straight', 'trap_push'],
    hiphop: ['boom_bap', 'trap_push', 'swung'],
    jazz: ['swung_hard', 'swung', 'straight'],
  };
  const options = genreGrooves[genre] ?? ['straight'];
  const name = deterministicPick(`${seed}:groove-select`, options);
  const template = MICROTIMING_TEMPLATES[name];
  return (template ?? MICROTIMING_TEMPLATES.straight) as MicrotimingTemplate;
}

export function applyMicrotiming(note: { startBeat: number; velocity: number; voice: DrumVoice }, groove: MicrotimingTemplate, profile: VelocityProfile, seed: string): { startBeat: number; velocity: number } {
  const beatIndex = Math.floor(note.startBeat * 4) % 16;
  const offsetSixteenth = ((note.startBeat * 4) % 1);
  const sixteenthIndex = Math.round(note.startBeat * 4) % 16;

  let timingOffset = groove.offsets[sixteenthIndex] ?? 0;
  if (deterministicUnit(`${seed}:micro-var-${note.startBeat}`) < 0.15) {
    timingOffset += deterministicRange(`${seed}:micro-jitter-${note.startBeat}`, -0.02, 0.02);
  }

  let velocity = note.velocity;
  const accentMul = profile.accents[sixteenthIndex] ?? 0.7;
  velocity *= accentMul;

  if (deterministicUnit(`${seed}:ghost-${note.startBeat}`) < profile.ghostProb) {
    velocity *= profile.ghostVel;
  }

  return {
    startBeat: note.startBeat + timingOffset,
    velocity: Math.min(1, Math.max(0.05, velocity)),
  };
}

export function generateKickPattern(bars: number, energy: number, seed: string): { startBeat: number; velocity: number }[] {
  const hits: { startBeat: number; velocity: number }[] = [];
  for (let bar = 0; bar < bars; bar++) {
    const beatOffset = bar * 4;
    hits.push({ startBeat: beatOffset, velocity: 0.95 }); // beat 1
    if (energy > 0.4) {
      hits.push({ startBeat: beatOffset + 2, velocity: 0.85 }); // beat 3
    }
    if (energy > 0.7) {
      hits.push({ startBeat: beatOffset + 1, velocity: 0.5 }); // 8th note
      hits.push({ startBeat: beatOffset + 3, velocity: 0.5 });
    }
    if (energy > 0.85) {
      hits.push({ startBeat: beatOffset + 0.5, velocity: 0.45 });
      hits.push({ startBeat: beatOffset + 2.5, velocity: 0.45 });
    }
  }
  return hits;
}

export function generateSnarePattern(bars: number, energy: number, sectionType: string, seed: string): { startBeat: number; velocity: number }[] {
  if (sectionType === 'intro' || sectionType === 'outro') return [];
  if (sectionType === 'break' && energy < 0.3) return [];

  const hits: { startBeat: number; velocity: number }[] = [];
  for (let bar = 0; bar < bars; bar++) {
    const beatOffset = bar * 4;
    hits.push({ startBeat: beatOffset + 1, velocity: 0.9 }); // beat 2
    hits.push({ startBeat: beatOffset + 3, velocity: 0.85 }); // beat 4
    if (energy > 0.8) {
      hits.push({ startBeat: beatOffset + 1.5, velocity: 0.5 });
      hits.push({ startBeat: beatOffset + 3.5, velocity: 0.5 });
    }
  }
  return hits;
}

export function generateHihatPattern(bars: number, energy: number, groove: MicrotimingTemplate, seed: string): { startBeat: number; velocity: number }[] {
  const hits: { startBeat: number; velocity: number }[] = [];
  const step = energy > 0.6 ? 0.25 : 0.5;

  for (let bar = 0; bar < bars; bar++) {
    const beatOffset = bar * 4;
    const stepsPerBar = Math.floor(4 / step);
    for (let i = 0; i < stepsPerBar; i++) {
      const rawBeat = beatOffset + i * step;
      const sixteenth = Math.round(rawBeat * 4) % 16;
      const offset = groove.offsets[sixteenth] ?? 0;
      const vel = groove.velocities[sixteenth] ?? 0.7;
      const isOpen = energy > 0.7 && deterministicUnit(`${seed}:open-${bar}-${i}`) < 0.1;
      hits.push({
        startBeat: rawBeat + offset,
        velocity: isOpen ? vel * 1.1 : vel * 0.8,
      });
    }
  }
  return hits;
}

export function generateDrumFill(
  endBeat: number,
  energy: number,
  seed: string,
): { startBeat: number; velocity: number; voice: DrumVoice }[] {
  const hits: { startBeat: number; velocity: number; voice: DrumVoice }[] = [];
  if (deterministicUnit(`${seed}:fill-chance`) > energy * 0.5) return hits;

  const fillNames = Object.keys(DRUM_FILLS);
  const fillName = deterministicPick(`${seed}:fill-type`, fillNames);
  const fill = DRUM_FILLS[fillName];
  if (!fill) return hits;

  for (let i = 0; i < fill.sixteenths.length; i++) {
    const sixteenth = fill.sixteenths[i];
    if (sixteenth === undefined) continue;
    const beatPos = endBeat - 1 + sixteenth / 4;
    hits.push({
      startBeat: beatPos,
      velocity: fill.velocities[i] ?? 0.5,
      voice: 'kick',
    });
  }
  return hits;
}

export function generateDrumTrack(
  bars: number,
  sectionType: string,
  energy: number,
  genre: string,
  seed: string,
): PhraseNote[] {
  const groove = selectGroove(genre, `${seed}:groove`);
  const kickProfile: VelocityProfile = VELOCITY_PROFILES.kick ?? { accents: [], ghostProb: 0, ghostVel: 0 };
  const snareProfile: VelocityProfile = VELOCITY_PROFILES.snare ?? { accents: [], ghostProb: 0, ghostVel: 0 };
  const hatProfile: VelocityProfile = VELOCITY_PROFILES.hihat ?? { accents: [], ghostProb: 0, ghostVel: 0 };

  const kicks = generateKickPattern(bars, energy, `${seed}:kick`);
  const snares = generateSnarePattern(bars, energy, sectionType, `${seed}:snare`);
  const hats = generateHihatPattern(bars, energy, groove, `${seed}:hat`);
  const fills = sectionType !== 'intro' && sectionType !== 'outro'
    ? generateDrumFill(bars * 4, energy, `${seed}:fill-${sectionType}`)
    : [];

  const allNotes: PhraseNote[] = [];

  for (const k of kicks) {
    const timed = applyMicrotiming({ ...k, voice: 'kick' }, groove, kickProfile, `${seed}:apply-kick`);
    allNotes.push({ pitch: 36, startBeat: timed.startBeat, duration: 0.5, velocity: timed.velocity });
  }
  for (const s of snares) {
    const timed = applyMicrotiming({ ...s, voice: 'snare' }, groove, snareProfile, `${seed}:apply-snare`);
    allNotes.push({ pitch: 38, startBeat: timed.startBeat, duration: 0.5, velocity: timed.velocity });
  }
  for (const h of hats) {
    const timed = applyMicrotiming({ ...h, voice: 'hihat' }, groove, hatProfile, `${seed}:apply-hat`);
    const pitch = deterministicUnit(`${seed}:hat-type-${h.startBeat}`) < 0.15 ? 42 : 42;
    allNotes.push({ pitch, startBeat: timed.startBeat, duration: 0.25, velocity: timed.velocity });
  }
  for (const f of fills) {
    allNotes.push({
      pitch: f.voice === 'kick' ? 36 : 38,
      startBeat: f.startBeat,
      duration: 0.25,
      velocity: f.velocity,
    });
  }

  return allNotes.sort((a, b) => a.startBeat - b.startBeat);
}
