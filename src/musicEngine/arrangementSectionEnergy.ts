import type { ArrangementSection } from '../common/types';

export function getSectionEnergy(type: string): number {
  switch (type) {
    case 'intro':
      return 0.3;
    case 'verse':
      return 0.6;
    case 'chorus':
      return 1.0;
    case 'bridge':
      return 0.7;
    case 'outro':
      return 0.4;
    case 'build':
      return 0.85;
    case 'break':
      return 0.35;
    default:
      return 0.5;
  }
}

export function getEnergyJump(from: ArrangementSection | string, to: ArrangementSection | string): number {
  return getSectionEnergy(String(to)) - getSectionEnergy(String(from));
}

export type TransitionStrength = 'strong' | 'light' | 'minimal';

export function transitionStrengthFromJump(jump: number): TransitionStrength {
  if (jump > 0.25) {
    return 'strong';
  }
  if (jump > 0.1) {
    return 'light';
  }
  return 'minimal';
}
