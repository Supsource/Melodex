import type { ArrangementSection } from '../common/types';

export function getSectionEnergy(type: string): number {
  switch (type) {
    case 'intro':
      return 0.18;
    case 'verse':
      return 0.52;
    case 'chorus':
      return 1.0;
    case 'bridge':
      return 0.62;
    case 'outro':
      return 0.36;
    case 'build':
      return 0.78;
    case 'break':
      return 0.28;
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
