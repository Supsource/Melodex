import type { SectionType, DominantRole } from './song';
import type { DynamicLevel } from './songDNA';

export interface PlannedSection {
  id: string;
  name: string;
  type: SectionType;
  startBar: number;
  lengthBars: number;
  repetitionCount: number;
  isClimax: boolean;
  energyTarget: number; // 0-100
  densityTarget: DynamicLevel;
  role: DominantRole;
}

export interface PlannedTransition {
  id: string;
  fromSectionId: string;
  toSectionId: string;
  type: 'buildup' | 'breakdown' | 'fill' | 'cut' | 'crossfade' | 'drop' | 'lift';
  lengthBars: number;
  intensity: number; // 0-1
}

export interface EmotionalPacingPoint {
  bar: number;
  energy: number;
  tension: number;
  density: number;
}

export interface SongStructurePlan {
  songId: string;
  totalBars: number;
  sections: PlannedSection[];
  transitions: PlannedTransition[];
  climaxSectionId: string;
  emotionalPacing: EmotionalPacingPoint[];
  immutable: true;
}
