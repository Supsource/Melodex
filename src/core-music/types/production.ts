import type { PhraseNote } from './motif';

export type ProductionElementType =
  | 'riser'
  | 'reverse_crash'
  | 'fill'
  | 'automation'
  | 'impact'
  | 'filter_sweep'
  | 'silence_before_drop'
  | 'cymbal_swell';

export interface ProductionAutomationCurve {
  targetParam: string; // e.g. 'filterCutoff', 'reverbWet', 'volume'
  startVal: number; // 0 to 1
  endVal: number;   // 0 to 1
  curve: 'exponential' | 'linear' | 'logarithmic';
}

export interface ProductionElement {
  id: string;
  type: ProductionElementType;
  startBar: number;
  durationBars: number;
  notes?: PhraseNote[] | undefined;
  automation?: ProductionAutomationCurve | undefined;
  silenceBeats?: number | undefined; // e.g. 1 or 2 beats of silence before drop
}

export interface ProductionTransition {
  id: string;
  fromSectionId: string;
  toSectionId: string;
  boundaryBar: number;
  transitionType: string;
  elements: ProductionElement[];
}

export interface ProductionPlan {
  songId: string;
  transitions: ProductionTransition[];
  totalElementsCount: number;
  hasSilenceBeforeDrop: boolean;
}
