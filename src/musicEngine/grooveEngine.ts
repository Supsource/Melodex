import type { GenreDNA, ExtendedSection } from './genreDNA';
import { deterministicUnit } from './grooveHumanizer';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type GrooveFeel = 'straight' | 'swung' | 'half-time' | 'double-time' | 'shuffle';

export interface MicrotimingOffset {
  sixteenth: number;
  offsetBeats: number;
  velocityScale: number;
}

export interface GrooveTemplate {
  name: string;
  offsets: MicrotimingOffset[];
  feel: GrooveFeel;
}

export interface VelocityProfile {
  name: string;
  accents: number[];
  ghostProbability: number;
  ghostVelocity: number;
}

export interface DrumFillPattern {
  type: 'roll' | 'crash' | 'syncopated' | 'build-up' | 'tom-run';
  sixteenths: number[];
  velocity: number;
  timing: number;
}

export interface GroovePlan {
  section: ExtendedSection;
  template: GrooveTemplate;
  velocityProfile: VelocityProfile;
  fillPatterns: DrumFillPattern[];
  swing: number;
  humanizeAmount: number;
}

// ---------------------------------------------------------------------------
// Microtiming templates — per-genre/feel
// ---------------------------------------------------------------------------

const GROOVE_TEMPLATES: Record<string, MicrotimingOffset[]> = {
  'straight': [
    { sixteenth: 0, offsetBeats: 0, velocityScale: 1.0 },
    { sixteenth: 1, offsetBeats: 0, velocityScale: 0.8 },
    { sixteenth: 2, offsetBeats: 0, velocityScale: 0.9 },
    { sixteenth: 3, offsetBeats: 0, velocityScale: 0.75 },
    { sixteenth: 4, offsetBeats: 0, velocityScale: 1.0 },
    { sixteenth: 5, offsetBeats: 0, velocityScale: 0.8 },
    { sixteenth: 6, offsetBeats: 0, velocityScale: 0.9 },
    { sixteenth: 7, offsetBeats: 0, velocityScale: 0.75 },
    { sixteenth: 8, offsetBeats: 0, velocityScale: 1.0 },
    { sixteenth: 9, offsetBeats: 0, velocityScale: 0.8 },
    { sixteenth: 10, offsetBeats: 0, velocityScale: 0.9 },
    { sixteenth: 11, offsetBeats: 0, velocityScale: 0.75 },
    { sixteenth: 12, offsetBeats: 0, velocityScale: 1.0 },
    { sixteenth: 13, offsetBeats: 0, velocityScale: 0.8 },
    { sixteenth: 14, offsetBeats: 0, velocityScale: 0.9 },
    { sixteenth: 15, offsetBeats: 0, velocityScale: 0.75 },
  ],
  'lofi-lazy': [
    { sixteenth: 0, offsetBeats: 0, velocityScale: 1.0 },
    { sixteenth: 1, offsetBeats: 0.03, velocityScale: 0.6 },
    { sixteenth: 2, offsetBeats: 0.08, velocityScale: 0.85 },
    { sixteenth: 3, offsetBeats: 0.02, velocityScale: 0.55 },
    { sixteenth: 4, offsetBeats: 0.01, velocityScale: 1.0 },
    { sixteenth: 5, offsetBeats: 0.04, velocityScale: 0.6 },
    { sixteenth: 6, offsetBeats: 0.12, velocityScale: 0.8 },
    { sixteenth: 7, offsetBeats: 0.03, velocityScale: 0.55 },
    { sixteenth: 8, offsetBeats: 0.02, velocityScale: 0.95 },
    { sixteenth: 9, offsetBeats: 0.05, velocityScale: 0.6 },
    { sixteenth: 10, offsetBeats: 0.1, velocityScale: 0.85 },
    { sixteenth: 11, offsetBeats: 0.04, velocityScale: 0.5 },
    { sixteenth: 12, offsetBeats: 0.01, velocityScale: 1.0 },
    { sixteenth: 13, offsetBeats: 0.06, velocityScale: 0.55 },
    { sixteenth: 14, offsetBeats: 0.14, velocityScale: 0.8 },
    { sixteenth: 15, offsetBeats: 0.03, velocityScale: 0.5 },
  ],
  'swung': [
    { sixteenth: 0, offsetBeats: 0, velocityScale: 1.0 },
    { sixteenth: 1, offsetBeats: 0.02, velocityScale: 0.7 },
    { sixteenth: 2, offsetBeats: 0.15, velocityScale: 0.85 },
    { sixteenth: 3, offsetBeats: 0.02, velocityScale: 0.6 },
    { sixteenth: 4, offsetBeats: 0.01, velocityScale: 1.0 },
    { sixteenth: 5, offsetBeats: 0.03, velocityScale: 0.7 },
    { sixteenth: 6, offsetBeats: 0.16, velocityScale: 0.85 },
    { sixteenth: 7, offsetBeats: 0.03, velocityScale: 0.6 },
    { sixteenth: 8, offsetBeats: 0, velocityScale: 1.0 },
    { sixteenth: 9, offsetBeats: 0.04, velocityScale: 0.65 },
    { sixteenth: 10, offsetBeats: 0.17, velocityScale: 0.85 },
    { sixteenth: 11, offsetBeats: 0.02, velocityScale: 0.55 },
    { sixteenth: 12, offsetBeats: 0.01, velocityScale: 1.0 },
    { sixteenth: 13, offsetBeats: 0.05, velocityScale: 0.65 },
    { sixteenth: 14, offsetBeats: 0.18, velocityScale: 0.85 },
    { sixteenth: 15, offsetBeats: 0.03, velocityScale: 0.55 },
  ],
  'trap-push': [
    { sixteenth: 0, offsetBeats: 0, velocityScale: 1.0 },
    { sixteenth: 1, offsetBeats: -0.02, velocityScale: 0.7 },
    { sixteenth: 2, offsetBeats: 0.05, velocityScale: 0.9 },
    { sixteenth: 3, offsetBeats: -0.01, velocityScale: 0.65 },
    { sixteenth: 4, offsetBeats: 0.01, velocityScale: 0.95 },
    { sixteenth: 5, offsetBeats: -0.02, velocityScale: 0.7 },
    { sixteenth: 6, offsetBeats: 0.04, velocityScale: 0.85 },
    { sixteenth: 7, offsetBeats: -0.01, velocityScale: 0.6 },
    { sixteenth: 8, offsetBeats: 0, velocityScale: 1.0 },
    { sixteenth: 9, offsetBeats: -0.03, velocityScale: 0.65 },
    { sixteenth: 10, offsetBeats: 0.06, velocityScale: 0.85 },
    { sixteenth: 11, offsetBeats: -0.02, velocityScale: 0.55 },
    { sixteenth: 12, offsetBeats: 0.01, velocityScale: 0.95 },
    { sixteenth: 13, offsetBeats: -0.02, velocityScale: 0.6 },
    { sixteenth: 14, offsetBeats: 0.05, velocityScale: 0.8 },
    { sixteenth: 15, offsetBeats: -0.01, velocityScale: 0.55 },
  ],
  'boom-bap-pocket': [
    { sixteenth: 0, offsetBeats: 0.01, velocityScale: 1.0 },
    { sixteenth: 1, offsetBeats: 0.05, velocityScale: 0.6 },
    { sixteenth: 2, offsetBeats: 0.02, velocityScale: 0.9 },
    { sixteenth: 3, offsetBeats: 0.06, velocityScale: 0.55 },
    { sixteenth: 4, offsetBeats: 0, velocityScale: 0.95 },
    { sixteenth: 5, offsetBeats: 0.04, velocityScale: 0.65 },
    { sixteenth: 6, offsetBeats: 0.03, velocityScale: 0.85 },
    { sixteenth: 7, offsetBeats: 0.07, velocityScale: 0.5 },
    { sixteenth: 8, offsetBeats: 0.01, velocityScale: 0.95 },
    { sixteenth: 9, offsetBeats: 0.05, velocityScale: 0.6 },
    { sixteenth: 10, offsetBeats: 0.03, velocityScale: 0.85 },
    { sixteenth: 11, offsetBeats: 0.06, velocityScale: 0.5 },
    { sixteenth: 12, offsetBeats: 0.02, velocityScale: 1.0 },
    { sixteenth: 13, offsetBeats: 0.05, velocityScale: 0.6 },
    { sixteenth: 14, offsetBeats: 0.04, velocityScale: 0.85 },
    { sixteenth: 15, offsetBeats: 0.07, velocityScale: 0.5 },
  ],
  'house-drive': [
    { sixteenth: 0, offsetBeats: 0, velocityScale: 1.0 },
    { sixteenth: 1, offsetBeats: 0, velocityScale: 0.75 },
    { sixteenth: 2, offsetBeats: 0, velocityScale: 0.8 },
    { sixteenth: 3, offsetBeats: 0, velocityScale: 0.7 },
    { sixteenth: 4, offsetBeats: 0, velocityScale: 1.0 },
    { sixteenth: 5, offsetBeats: 0, velocityScale: 0.75 },
    { sixteenth: 6, offsetBeats: 0, velocityScale: 0.8 },
    { sixteenth: 7, offsetBeats: 0, velocityScale: 0.7 },
    { sixteenth: 8, offsetBeats: 0, velocityScale: 1.0 },
    { sixteenth: 9, offsetBeats: 0, velocityScale: 0.75 },
    { sixteenth: 10, offsetBeats: 0, velocityScale: 0.8 },
    { sixteenth: 11, offsetBeats: 0, velocityScale: 0.7 },
    { sixteenth: 12, offsetBeats: 0, velocityScale: 1.0 },
    { sixteenth: 13, offsetBeats: 0, velocityScale: 0.75 },
    { sixteenth: 14, offsetBeats: 0, velocityScale: 0.8 },
    { sixteenth: 15, offsetBeats: 0, velocityScale: 0.7 },
  ],
  'swung-hard': [
    { sixteenth: 0, offsetBeats: 0, velocityScale: 1.0 },
    { sixteenth: 1, offsetBeats: 0.03, velocityScale: 0.6 },
    { sixteenth: 2, offsetBeats: 0.2, velocityScale: 0.8 },
    { sixteenth: 3, offsetBeats: 0.04, velocityScale: 0.5 },
    { sixteenth: 4, offsetBeats: 0.01, velocityScale: 1.0 },
    { sixteenth: 5, offsetBeats: 0.05, velocityScale: 0.6 },
    { sixteenth: 6, offsetBeats: 0.22, velocityScale: 0.8 },
    { sixteenth: 7, offsetBeats: 0.04, velocityScale: 0.5 },
    { sixteenth: 8, offsetBeats: 0.02, velocityScale: 0.95 },
    { sixteenth: 9, offsetBeats: 0.06, velocityScale: 0.55 },
    { sixteenth: 10, offsetBeats: 0.23, velocityScale: 0.8 },
    { sixteenth: 11, offsetBeats: 0.05, velocityScale: 0.45 },
    { sixteenth: 12, offsetBeats: 0.01, velocityScale: 1.0 },
    { sixteenth: 13, offsetBeats: 0.06, velocityScale: 0.55 },
    { sixteenth: 14, offsetBeats: 0.24, velocityScale: 0.75 },
    { sixteenth: 15, offsetBeats: 0.05, velocityScale: 0.45 },
  ],
  'shuffle': [
    { sixteenth: 0, offsetBeats: 0, velocityScale: 1.0 },
    { sixteenth: 1, offsetBeats: 0.01, velocityScale: 0.5 },
    { sixteenth: 2, offsetBeats: 0.18, velocityScale: 0.8 },
    { sixteenth: 3, offsetBeats: 0.02, velocityScale: 0.45 },
    { sixteenth: 4, offsetBeats: 0, velocityScale: 0.95 },
    { sixteenth: 5, offsetBeats: 0.03, velocityScale: 0.5 },
    { sixteenth: 6, offsetBeats: 0.2, velocityScale: 0.8 },
    { sixteenth: 7, offsetBeats: 0.02, velocityScale: 0.45 },
    { sixteenth: 8, offsetBeats: 0.01, velocityScale: 0.95 },
    { sixteenth: 9, offsetBeats: 0.03, velocityScale: 0.45 },
    { sixteenth: 10, offsetBeats: 0.19, velocityScale: 0.8 },
    { sixteenth: 11, offsetBeats: 0.01, velocityScale: 0.4 },
    { sixteenth: 12, offsetBeats: 0, velocityScale: 1.0 },
    { sixteenth: 13, offsetBeats: 0.02, velocityScale: 0.45 },
    { sixteenth: 14, offsetBeats: 0.21, velocityScale: 0.75 },
    { sixteenth: 15, offsetBeats: 0.02, velocityScale: 0.4 },
  ],
};

// ---------------------------------------------------------------------------
// Velocity profiles — per-role, per-genre
// ---------------------------------------------------------------------------

const VELOCITY_PROFILES: Record<string, VelocityProfile> = {
  'kick-standard': {
    name: 'kick-standard',
    accents: [1.0, 0.75, 0.9, 0.7, 0.95, 0.7, 0.85, 0.65, 1.0, 0.75, 0.9, 0.7, 0.95, 0.7, 0.85, 0.65],
    ghostProbability: 0.1,
    ghostVelocity: 0.35,
  },
  'kick-heavy': {
    name: 'kick-heavy',
    accents: [1.0, 0.8, 0.95, 0.75, 1.0, 0.8, 0.9, 0.7, 1.0, 0.8, 0.95, 0.75, 1.0, 0.8, 0.9, 0.7],
    ghostProbability: 0.05,
    ghostVelocity: 0.3,
  },
  'snare-standard': {
    name: 'snare-standard',
    accents: [0.6, 0.5, 0.55, 0.45, 1.0, 0.55, 0.6, 0.45, 0.6, 0.5, 0.55, 0.45, 0.9, 0.5, 0.55, 0.4],
    ghostProbability: 0.25,
    ghostVelocity: 0.3,
  },
  'snare-rock': {
    name: 'snare-rock',
    accents: [0.5, 0.4, 0.5, 0.4, 1.0, 0.5, 0.55, 0.4, 0.55, 0.45, 0.5, 0.4, 1.0, 0.5, 0.55, 0.45],
    ghostProbability: 0.15,
    ghostVelocity: 0.25,
  },
  'hat-standard': {
    name: 'hat-standard',
    accents: [0.6, 0.35, 0.5, 0.3, 0.7, 0.35, 0.5, 0.3, 0.65, 0.35, 0.5, 0.3, 0.7, 0.35, 0.5, 0.3],
    ghostProbability: 0,
    ghostVelocity: 0,
  },
  'hat-open': {
    name: 'hat-open',
    accents: [0.6, 0.35, 0.5, 0.3, 0.8, 0.35, 0.55, 0.3, 0.65, 0.35, 0.5, 0.3, 0.9, 0.35, 0.55, 0.3],
    ghostProbability: 0,
    ghostVelocity: 0,
  },
  'bass-standard': {
    name: 'bass-standard',
    accents: [0.9, 0.6, 0.75, 0.55, 0.85, 0.6, 0.7, 0.5, 0.9, 0.6, 0.75, 0.55, 0.8, 0.55, 0.7, 0.5],
    ghostProbability: 0.2,
    ghostVelocity: 0.35,
  },
  'chord-standard': {
    name: 'chord-standard',
    accents: [0.8, 0.5, 0.65, 0.45, 0.85, 0.5, 0.7, 0.45, 0.8, 0.5, 0.65, 0.45, 0.9, 0.5, 0.7, 0.45],
    ghostProbability: 0,
    ghostVelocity: 0,
  },
};

// ---------------------------------------------------------------------------
// Drum fill patterns
// ---------------------------------------------------------------------------

const FILL_PATTERNS: Record<string, DrumFillPattern[]> = {
  'roll': [
    { type: 'roll', sixteenths: [12, 12.5, 13, 13.5, 14, 14.5, 15, 15.5], velocity: 0.8, timing: 0 },
    { type: 'roll', sixteenths: [13, 13.25, 13.5, 13.75, 14, 14.25, 14.5, 14.75, 15, 15.25, 15.5, 15.75], velocity: 0.7, timing: 0 },
    { type: 'roll', sixteenths: [14, 14.25, 14.5, 14.75, 15, 15.25, 15.5, 15.75, 16], velocity: 0.6, timing: 0 },
  ],
  'crash': [
    { type: 'crash', sixteenths: [0], velocity: 1.0, timing: 0 },
    { type: 'crash', sixteenths: [12, 15], velocity: 0.9, timing: 0 },
    { type: 'crash', sixteenths: [0, 8], velocity: 1.0, timing: 0 },
  ],
  'syncopated': [
    { type: 'syncopated', sixteenths: [10, 12, 14.5], velocity: 0.85, timing: 0.03 },
    { type: 'syncopated', sixteenths: [11, 13, 15], velocity: 0.8, timing: 0.02 },
    { type: 'syncopated', sixteenths: [10.5, 12.5, 14, 15.5], velocity: 0.75, timing: 0.04 },
    { type: 'syncopated', sixteenths: [9, 11, 13.5, 15], velocity: 0.85, timing: 0.02 },
  ],
  'build-up': [
    { type: 'build-up', sixteenths: [8, 9, 10, 11], velocity: 0.5, timing: 0 },
    { type: 'build-up', sixteenths: [10, 10.5, 11, 11.5], velocity: 0.65, timing: 0 },
    { type: 'build-up', sixteenths: [12, 12.25, 12.5, 12.75, 13, 13.25, 13.5, 13.75], velocity: 0.75, timing: 0 },
    { type: 'build-up', sixteenths: [14, 14.125, 14.25, 14.375, 14.5, 14.625, 14.75, 14.875, 15], velocity: 0.85, timing: 0 },
    { type: 'build-up', sixteenths: [15, 15.125, 15.25, 15.375, 15.5, 15.625, 15.75, 15.875], velocity: 0.9, timing: 0 },
  ],
  'tom-run': [
    { type: 'tom-run', sixteenths: [12, 13, 14, 15], velocity: 0.7, timing: 0 },
    { type: 'tom-run', sixteenths: [12, 12.5, 13.5, 14.5], velocity: 0.75, timing: 0.02 },
    { type: 'tom-run', sixteenths: [11, 12.5, 14, 15.5], velocity: 0.8, timing: 0.01 },
  ],
};

// ---------------------------------------------------------------------------
// Template selection
// ---------------------------------------------------------------------------

function getGrooveTemplate(genreDNA: GenreDNA): GrooveTemplate {
  const feel = genreDNA.drum.feel;
  const swing = genreDNA.drum.swingRange[0];
  const templateName = feel === 'swung' ? (swing > 0.12 ? 'swung-hard' : 'swung')
    : feel === 'half-time' ? 'boom-bap-pocket'
    : feel === 'double-time' ? 'house-drive'
    : feel === 'shuffle' ? 'shuffle'
    : 'straight';

  // For lofi, use lofi-lazy
  const actualName = genreDNA.id === 'lofi' ? 'lofi-lazy'
    : genreDNA.id === 'hiphop' ? 'boom-bap-pocket'
    : genreDNA.id === 'edm' ? 'house-drive'
    : genreDNA.id === 'jazz' ? 'swung-hard'
    : templateName;

  const offsets = GROOVE_TEMPLATES[actualName] ?? GROOVE_TEMPLATES.straight!;

  return {
    name: actualName,
    offsets: offsets.map((o) => ({
      ...o,
      offsetBeats: o.offsetBeats * (genreDNA.drum.swingRange[1] / 0.18),
    })),
    feel,
  };
}

function getVelocityProfile(role: string, genreDNA: GenreDNA): VelocityProfile {
  const profileName = role === 'kick'
    ? (genreDNA.id === 'rock' || genreDNA.id === 'edm' ? 'kick-heavy' : 'kick-standard')
    : role === 'snare'
      ? (genreDNA.id === 'rock' ? 'snare-rock' : 'snare-standard')
      : role === 'hihat' || role === 'hat'
        ? 'hat-standard'
        : role === 'bass'
          ? 'bass-standard'
          : 'chord-standard';

  return VELOCITY_PROFILES[profileName] ?? VELOCITY_PROFILES['kick-standard']!;
}

function getFillStyle(genreDNA: GenreDNA): DrumFillPattern[] {
  const style = genreDNA.drum.fillStyle;
  return FILL_PATTERNS[style] ?? FILL_PATTERNS.roll!;
}

// ---------------------------------------------------------------------------
// Main factory
// ---------------------------------------------------------------------------

export function buildGroovePlan(
  genreDNA: GenreDNA,
  section: ExtendedSection,
  density: number,
  energy: number,
  barLength: number,
  seed: string
): GroovePlan {
  const template = getGrooveTemplate(genreDNA);
  const velocityProfile = getVelocityProfile('kick-standard', genreDNA);

  // Generate fill patterns if conditions met
  const fillPatterns: DrumFillPattern[] = [];
  const fillProb = genreDNA.drum.fillProbability * energy * density;
  if (deterministicUnit(`${seed}:fill`) < fillProb) {
    const fillStyle = getFillStyle(genreDNA);
    const selected = fillStyle[Math.floor(deterministicUnit(`${seed}:fillType`) * fillStyle.length)];
    if (selected) fillPatterns.push(selected);
  }

  const swing = genreDNA.drum.swingRange[0] +
    deterministicUnit(`${seed}:swing`) * (genreDNA.drum.swingRange[1] - genreDNA.drum.swingRange[0]);

  const humanizeAmount = genreDNA.drum.swingRange[1] * 0.3;

  return {
    section,
    template,
    velocityProfile,
    fillPatterns,
    swing,
    humanizeAmount,
  };
}

// ---------------------------------------------------------------------------
// Groove application
// ---------------------------------------------------------------------------

export function applyGrooveToNote(
  startBeat: number,
  duration: number,
  velocity: number,
  role: string,
  plan: GroovePlan,
  seed: string
): { startBeat: number; velocity: number } {
  const sixteenth = Math.round(startBeat * 4) % 16;
  const template = plan.template;

  // Apply microtiming offset
  const offsetEntry = template.offsets[sixteenth];
  const offset = offsetEntry?.offsetBeats ?? 0;
  const humanize = (deterministicUnit(`${seed}:human:${startBeat}`) - 0.5) * plan.humanizeAmount;
  const newStart = startBeat + offset + humanize;

  // Apply velocity
  const velProfile = plan.velocityProfile;
  const accentScale = velProfile.accents[sixteenth] ?? 0.7;

  // Ghost note probability
  let newVelocity = velocity * accentScale;
  if (velocity < 0.4 && deterministicUnit(`${seed}:ghost:${startBeat}`) < velProfile.ghostProbability) {
    newVelocity = velocity * velProfile.ghostVelocity;
  }

  return {
    startBeat: Math.max(0, newStart),
    velocity: Math.round(Math.min(127, Math.max(20, newVelocity))),
  };
}

export function generateDrumFill(
  plan: GroovePlan,
  startBar: number,
  beatsPerBar: number,
  seed: string
): Array<{ beat: number; velocity: number }> {
  const hits: Array<{ beat: number; velocity: number }> = [];

  for (const pattern of plan.fillPatterns) {
    const rollSeed = deterministicUnit(`${seed}:fillSel`);
    const rollPattern = FILL_PATTERNS[pattern.type] ?? FILL_PATTERNS.roll!;
    const selectedPattern = rollPattern[Math.floor(rollSeed * rollPattern.length)];
    if (!selectedPattern) continue;

    for (const sixteenth of selectedPattern.sixteenths) {
      const beat = startBar * beatsPerBar + sixteenth / 4;
      const velocity = Math.round(
        (pattern.velocity + deterministicUnit(`${seed}:fill:vel:${sixteenth}`) * 0.15) * 127
      );
      hits.push({ beat, velocity: Math.min(127, Math.max(30, velocity)) });
    }
  }

  return hits;
}

// ---------------------------------------------------------------------------
// Per-role groove profile
// ---------------------------------------------------------------------------

export function getRoleVelocityProfile(role: string): VelocityProfile {
  const map: Record<string, string> = {
    kick: 'kick-standard',
    snare: 'snare-standard',
    hihat: 'hat-standard',
    clap: 'hat-open',
    percussion: 'hat-standard',
    bass: 'bass-standard',
    piano: 'chord-standard',
    guitar: 'chord-standard',
    pads: 'chord-standard',
    strings: 'chord-standard',
    lead: 'snare-standard',
    pluck: 'snare-standard',
  };

  const profileName = map[role] ?? 'chord-standard';
  return VELOCITY_PROFILES[profileName] ?? VELOCITY_PROFILES['chord-standard']!;
}
