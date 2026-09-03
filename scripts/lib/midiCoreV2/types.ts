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
  Drums: { target: 70, min: 60, max: 80 },
  Bass: { target: 45, min: 40, max: 55 },
  Chords: { target: 55, min: 45, max: 65 },
  Melodies: { target: 55, min: 45, max: 65 },
  Piano: { target: 35, min: 25, max: 45 },
  Guitar: { target: 35, min: 25, max: 45 },
  Synth: { target: 35, min: 25, max: 45 },
  Arpeggios: { target: 35, min: 25, max: 45 },
  Strings: { target: 30, min: 20, max: 40 },
  Brass: { target: 20, min: 15, max: 25 },
  Woodwinds: { target: 20, min: 15, max: 25 },
  World: { target: 25, min: 20, max: 30 },
  Other: { target: 8, min: 5, max: 10 }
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
