import { deterministicUnit, deterministicRange } from '../prng';

// ---------------------------------------------------------------------------
// Genre-specific humanization profiles
// ---------------------------------------------------------------------------

export interface HumanizationProfile {
  timingJitter: number;       // max timing offset in beats
  velocityJitter: number;     // max velocity variation ratio
  durationJitter: number;     // max duration variation in beats
  swingAmount: number;        // swing on off-beats
  grooveTemplate: 'straight' | 'swung' | 'shuffle' | 'lazy' | 'tight' | 'drunk';
  accentStrength: number;     // how much stronger downbeats are
  ghostNoteProb: number;      // probability of ghost notes (reduced velocity)
  breathingSpace: number;     // probability of slightly shortening notes for space
}

const GENRE_PROFILES: Record<string, HumanizationProfile> = {
  lofi: {
    timingJitter: 0.035,
    velocityJitter: 0.12,
    durationJitter: 0.02,
    swingAmount: 0.08,
    grooveTemplate: 'lazy',
    accentStrength: 0.15,
    ghostNoteProb: 0.1,
    breathingSpace: 0.2,
  },
  hiphop: {
    timingJitter: 0.025,
    velocityJitter: 0.1,
    durationJitter: 0.015,
    swingAmount: 0.06,
    grooveTemplate: 'swung',
    accentStrength: 0.2,
    ghostNoteProb: 0.12,
    breathingSpace: 0.15,
  },
  edm: {
    timingJitter: 0.008,
    velocityJitter: 0.06,
    durationJitter: 0.005,
    swingAmount: 0.0,
    grooveTemplate: 'tight',
    accentStrength: 0.25,
    ghostNoteProb: 0.03,
    breathingSpace: 0.05,
  },
  cinematic: {
    timingJitter: 0.02,
    velocityJitter: 0.15,
    durationJitter: 0.03,
    swingAmount: 0.0,
    grooveTemplate: 'straight',
    accentStrength: 0.3,
    ghostNoteProb: 0.05,
    breathingSpace: 0.25,
  },
  jazz: {
    timingJitter: 0.04,
    velocityJitter: 0.18,
    durationJitter: 0.025,
    swingAmount: 0.15,
    grooveTemplate: 'swung',
    accentStrength: 0.2,
    ghostNoteProb: 0.15,
    breathingSpace: 0.3,
  },
  ambient: {
    timingJitter: 0.045,
    velocityJitter: 0.1,
    durationJitter: 0.04,
    swingAmount: 0.0,
    grooveTemplate: 'drunk',
    accentStrength: 0.05,
    ghostNoteProb: 0.02,
    breathingSpace: 0.35,
  },
  rock: {
    timingJitter: 0.012,
    velocityJitter: 0.08,
    durationJitter: 0.01,
    swingAmount: 0.0,
    grooveTemplate: 'straight',
    accentStrength: 0.25,
    ghostNoteProb: 0.05,
    breathingSpace: 0.1,
  },
  bollywood: {
    timingJitter: 0.02,
    velocityJitter: 0.12,
    durationJitter: 0.015,
    swingAmount: 0.04,
    grooveTemplate: 'straight',
    accentStrength: 0.2,
    ghostNoteProb: 0.08,
    breathingSpace: 0.15,
  },
};

// ---------------------------------------------------------------------------
// Role-specific adjustments
// ---------------------------------------------------------------------------

interface RoleAdjustment {
  timingScale: number;
  velocityScale: number;
  swingScale: number;
}

const ROLE_ADJUSTMENTS: Record<string, RoleAdjustment> = {
  rhythm: { timingScale: 0.3, velocityScale: 0.8, swingScale: 1.5 },
  bass: { timingScale: 0.5, velocityScale: 0.7, swingScale: 1.2 },
  harmony: { timingScale: 0.8, velocityScale: 1.0, swingScale: 0.6 },
  melody: { timingScale: 1.2, velocityScale: 1.3, swingScale: 0.8 },
  texture: { timingScale: 1.5, velocityScale: 0.5, swingScale: 0.3 },
  fx: { timingScale: 0.5, velocityScale: 0.6, swingScale: 0.0 },
};

function getProfile(genre: string): HumanizationProfile {
  return GENRE_PROFILES[genre] ?? GENRE_PROFILES.lofi!;
}

// ---------------------------------------------------------------------------
// Core humanization logic
// ---------------------------------------------------------------------------

export function humanizeNote(
  startBeat: number,
  duration: number,
  velocity: number,
  barStart: number,
  profile: HumanizationProfile,
  seed: string,
): { startBeat: number; duration: number; velocity: number } {
  const beatInBar = ((startBeat - barStart) % 4 + 4) % 4;
  const isDownbeat = Math.abs(beatInBar) < 0.01 || Math.abs(beatInBar - 2) < 0.01;
  const isOffbeat = Math.abs(beatInBar - 1) < 0.15 || Math.abs(beatInBar - 3) < 0.15;

  // Timing humanization
  let timingOffset = 0;

  // Swing on off-beats
  if (isOffbeat && profile.swingAmount > 0) {
    timingOffset += profile.swingAmount * 0.15;
  }

  // Groove template modifiers
  switch (profile.grooveTemplate) {
    case 'lazy':
      timingOffset += profile.timingJitter * 0.5; // Consistently behind the beat
      break;
    case 'drunk':
      timingOffset += deterministicRange(`${seed}:drunk-${startBeat}`, -profile.timingJitter * 1.5, profile.timingJitter * 1.5);
      break;
    case 'tight':
      // Minimal variation
      break;
    default:
      break;
  }

  // General jitter
  if (profile.timingJitter > 0) {
    timingOffset += deterministicRange(`${seed}:time-${startBeat}`, -profile.timingJitter, profile.timingJitter);
  }

  // Velocity humanization
  let velOffset = 0;

  // Downbeat accents
  if (isDownbeat) {
    velOffset += profile.accentStrength;
  }

  // Ghost notes
  if (!isDownbeat && deterministicUnit(`${seed}:ghost-${startBeat}`) < profile.ghostNoteProb) {
    velOffset -= velocity * 0.4;
  }

  // General velocity jitter
  velOffset += deterministicRange(`${seed}:vel-${startBeat}`, -profile.velocityJitter, profile.velocityJitter) * velocity;

  // Duration humanization (breathing space)
  let durationOffset = 0;
  if (deterministicUnit(`${seed}:breath-${startBeat}`) < profile.breathingSpace) {
    durationOffset = -duration * 0.15; // Shorten slightly for breathing room
  }
  durationOffset += deterministicRange(`${seed}:dur-${startBeat}`, -profile.durationJitter, profile.durationJitter);

  return {
    startBeat: Math.max(0, startBeat + timingOffset),
    duration: Math.max(0.03, duration + durationOffset),
    velocity: Math.min(1, Math.max(0.03, velocity + velOffset)),
  };
}

// ---------------------------------------------------------------------------
// Section-level humanization with energy awareness
// ---------------------------------------------------------------------------

export function applySectionHumanization(
  notes: { startBeat: number; duration: number; velocity: number }[],
  energy: number,
  sectionStartBar: number,
  seed: string,
  genre?: string,
  role?: string,
): { startBeat: number; duration: number; velocity: number }[] {
  const profile = getProfile(genre ?? 'lofi');
  const roleAdj = ROLE_ADJUSTMENTS[role ?? 'melody'] ?? { timingScale: 1, velocityScale: 1, swingScale: 1 };

  // Scale humanization by energy: high-energy = tighter, low-energy = looser
  const energyScale = 0.6 + (1 - energy) * 0.8;

  const adjustedProfile: HumanizationProfile = {
    timingJitter: profile.timingJitter * energyScale * roleAdj.timingScale,
    velocityJitter: profile.velocityJitter * roleAdj.velocityScale,
    durationJitter: profile.durationJitter * energyScale,
    swingAmount: profile.swingAmount * roleAdj.swingScale,
    grooveTemplate: profile.grooveTemplate,
    accentStrength: profile.accentStrength,
    ghostNoteProb: profile.ghostNoteProb * (1 - energy * 0.5),
    breathingSpace: profile.breathingSpace * (1 - energy * 0.3),
  };

  return notes.map(n => {
    const barStart = Math.floor(n.startBeat / 4) * 4;
    return humanizeNote(
      n.startBeat, n.duration, n.velocity, barStart,
      adjustedProfile,
      `${seed}:hum-${n.startBeat.toFixed(3)}`
    );
  });
}
