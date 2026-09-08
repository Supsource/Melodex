import type { MidiContentClipMeta, MidiLibraryCategory } from '../../../src/common/midiContentPack';
import type { MidiNoteEvent } from '../../../src/common/types';

export const CANONICAL_KEY = 'A minor';

export type SourceFamily =
  | 'authored-pattern'
  | 'drum-combo'
  | 'bass-groove'
  | 'chord-progression'
  | 'melody-motif'
  | 'role-renderer'
  | 'guitar-figure'
  | 'brass-phrase'
  | 'woodwind-phrase'
  | 'world-perc'
  | 'fx';

export interface CategoryAllocation {
  target: number;
  min: number;
  max: number;
}

export const CATEGORY_ALLOCATION: Record<MidiLibraryCategory, CategoryAllocation> = {
  Drums: { target: 200, min: 150, max: 235 },
  Bass: { target: 145, min: 110, max: 165 },
  Chords: { target: 170, min: 140, max: 185 },
  Melodies: { target: 170, min: 140, max: 185 },
  Piano: { target: 115, min: 90, max: 130 },
  Guitar: { target: 115, min: 90, max: 125 },
  Synth: { target: 115, min: 90, max: 125 },
  Arpeggios: { target: 115, min: 90, max: 125 },
  Strings: { target: 100, min: 75, max: 115 },
  Brass: { target: 60, min: 45, max: 75 },
  Woodwinds: { target: 60, min: 45, max: 70 },
  World: { target: 75, min: 55, max: 85 },
  Other: { target: 20, min: 10, max: 30 }
};

export interface MidiCoreCandidate {
  id: string;
  name: string;
  category: MidiLibraryCategory;
  sourceId: string;
  transformId: string;
  sourceFamily: SourceFamily;
  musicalRole: string;
  bars: number;
  bpm: number;
  notes: MidiNoteEvent[];
  tags: string[];
  instrumentId: string;
  provenance: MidiContentClipMeta['provenance'];
  genre?: string;
  mood?: string;
  subCategory?: string;
  priority: number;
}

export interface MidiCoreDraft {
  meta: MidiContentClipMeta;
  notes: MidiNoteEvent[];
}

export interface CatalogBuildStats {
  requestedCount: number;
  candidatesGenerated: number;
  rejectedDuplicates: number;
  rejectedLowQuality: number;
  rejectedCategoryCap: number;
  finalCount: number;
  uniqueNormalizedSignatures: number;
  byCategory: Record<string, number>;
  byCategoryUnique: Record<string, number>;
  bySourceFamily: Record<string, number>;
  byBarLength: Record<string, number>;
  quality: {
    uniqueRatio: number;
    duplicateClusters: Array<{ signature: string; ids: string[] }>;
    fillCount: number;
    metadataOnlyDuplicateCount: number;
    gatePassed: boolean;
    failures: string[];
  };
  failures: string[];
}

export interface GenerateMidiCoreV2Options {
  requestedCount?: number;
  fixture?: boolean;
}
