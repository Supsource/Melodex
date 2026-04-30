import type { ArrangementSection } from '../common/types';

export type DrumVariationType = 'A' | 'B' | 'fill';

export function getDrumVariationTypeForBar(bar: number): DrumVariationType {
  const cycle = ((bar % 16) + 16) % 16;
  if (cycle === 7 || cycle === 15) {
    return 'fill';
  }
  if (cycle <= 3 || (cycle >= 8 && cycle <= 11)) {
    return 'A';
  }
  return 'B';
}

export function shouldUseDenseHats(section: ArrangementSection, localBar: number): boolean {
  if (section === 'chorus') {
    return true;
  }
  if (section === 'bridge') {
    return false;
  }
  return localBar % 8 >= 4;
}
