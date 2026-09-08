import type { InstrumentRole, SectionIntent, SectionType, SongIntent } from '../types/song';
import { deterministicRange, deterministicUnit } from '../prng';

export interface SectionPerformanceProfile {
  sectionId: string;
  sectionType: SectionType;
  role: InstrumentRole['role'];
  identityPreserving: boolean;
  performanceSeed: string;
  dynamicsCurve: (t: number) => number;
  timingBias: (t: number) => number;
  articulation: (t: number) => number;
  densityMask: (t: number) => number;
}

function normalizeEnergy(energy: number): number {
  return energy > 1 ? energy / 100 : energy;
}

function sectionShape(type: SectionType): {
  dynamics: [number, number];
  timing: number;
  articulation: number;
  density: number;
} {
  switch (type) {
    case 'intro':
      return { dynamics: [0.62, 0.78], timing: 0.004, articulation: 0.35, density: 0.55 };
    case 'verse':
      return { dynamics: [0.7, 0.82], timing: 0.002, articulation: 0.42, density: 0.62 };
    case 'pre_chorus':
      return { dynamics: [0.78, 0.94], timing: -0.003, articulation: 0.55, density: 0.78 };
    case 'build':
      return { dynamics: [0.8, 1.0], timing: -0.004, articulation: 0.6, density: 0.85 };
    case 'chorus':
    case 'drop':
      return { dynamics: [0.92, 1.05], timing: -0.001, articulation: 0.72, density: 0.9 };
    case 'bridge':
      return { dynamics: [0.68, 0.88], timing: 0.001, articulation: 0.5, density: 0.7 };
    case 'break':
    case 'interlude':
      return { dynamics: [0.55, 0.7], timing: 0.006, articulation: 0.3, density: 0.4 };
    case 'outro':
      return { dynamics: [0.78, 0.52], timing: 0.005, articulation: 0.28, density: 0.45 };
    default:
      return { dynamics: [0.75, 0.88], timing: 0, articulation: 0.5, density: 0.7 };
  }
}

function roleScale(role: InstrumentRole['role']): { dynamics: number; timing: number; density: number } {
  switch (role) {
    case 'rhythm':
      return { dynamics: 1.05, timing: 0.45, density: 1.1 };
    case 'bass':
      return { dynamics: 0.95, timing: 0.55, density: 0.85 };
    case 'harmony':
      return { dynamics: 0.9, timing: 0.85, density: 0.8 };
    case 'melody':
      return { dynamics: 1.12, timing: 1.15, density: 1.0 };
    case 'texture':
      return { dynamics: 0.75, timing: 1.2, density: 0.55 };
    case 'fx':
      return { dynamics: 0.8, timing: 0.6, density: 0.5 };
    default:
      return { dynamics: 1, timing: 1, density: 1 };
  }
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * Math.max(0, Math.min(1, t));
}

export function phraseDynamicsMultiplier(type: SectionType, t: number, energy = 0.7): number {
  const shape = sectionShape(type);
  const start = shape.dynamics[0] * (0.85 + energy * 0.25);
  const end = shape.dynamics[1] * (0.85 + energy * 0.3);
  const phrase = 0.92 + 0.08 * Math.sin(t * Math.PI * 2);
  return lerp(start, end, t) * phrase;
}

export function buildSectionPerformanceProfile(
  section: SectionIntent,
  role: Pick<InstrumentRole, 'role'>,
  intent: Pick<SongIntent, 'seed' | 'genre' | 'sections'>,
  options?: { identityPreserving?: boolean; occurrence?: number }
): SectionPerformanceProfile {
  const shape = sectionShape(section.type);
  const scales = roleScale(role.role);
  const energy = normalizeEnergy(section.energy);
  const occurrence = options?.occurrence ?? 0;
  const identityPreserving = options?.identityPreserving ?? occurrence > 0;
  const performanceSeed = `${intent.seed}:${section.type}:${role.role}:occ-${occurrence}:perf`;

  const start = shape.dynamics[0] * (0.85 + energy * 0.25) * scales.dynamics;
  const end = shape.dynamics[1] * (0.85 + energy * 0.3) * scales.dynamics;

  return {
    sectionId: section.id,
    sectionType: section.type,
    role: role.role,
    identityPreserving,
    performanceSeed,
    dynamicsCurve: (t) => {
      const phrase = 0.92 + 0.08 * Math.sin(t * Math.PI * 2);
      return lerp(start, end, t) * phrase;
    },
    timingBias: (t) => {
      const push = section.type === 'pre_chorus' || section.type === 'build' ? -0.004 : shape.timing;
      return (push + (t - 0.5) * 0.002) * scales.timing;
    },
    articulation: (t) => lerp(shape.articulation * 0.85, shape.articulation, t),
    densityMask: (t) => {
      const base = shape.density * scales.density * (0.7 + energy * 0.35);
      return Math.max(0.15, Math.min(1, lerp(base * 0.9, base, t)));
    }
  };
}

export function countSectionOccurrences(sections: SectionIntent[], currentIndex: number): number {
  const current = sections[currentIndex];
  if (!current) {
    return 0;
  }
  return sections.slice(0, currentIndex).filter((section) => section.type === current.type).length;
}

export function sampleProfileNoise(seed: string, label: string, min: number, max: number): number {
  return deterministicRange(`${seed}:${label}`, min, max);
}

export function sampleProfileUnit(seed: string, label: string): number {
  return deterministicUnit(`${seed}:${label}`);
}
