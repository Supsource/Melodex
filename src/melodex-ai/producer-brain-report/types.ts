import type { ArrangementMetrics } from '../arrangement-metrics';

/**
 * Internal debugging report for Producer Brain generations.
 * Stored on MusicProject.metadata.producerBrainReport — not an end-user surface.
 */
export interface ProducerBrainReport {
  readonly version: 1;
  readonly generatedAt: string;
  readonly checkpoint?: string;
  readonly checkpointType?: string;
  readonly device?: string;
  readonly inferenceMs?: number;
  readonly validationScore?: number;
  readonly source: 'pfm' | 'tansen' | 'hybrid' | 'fallback' | 'unknown';
  readonly trackCount: number;
  readonly clipCount: number;
  readonly noteCount: number;
  readonly bars: number;
  readonly arrangementScore: number;
  readonly motifCount: number;
  readonly motifReuse: number;
  readonly transitionScore: number;
  readonly repetitionScore: number;
  readonly harmonyConsistency: number;
  readonly harmonySummary: string;
  readonly noteDensity: number;
  readonly velocityVariance: number;
  readonly activeSectionsPerTrack: readonly {
    readonly trackName: string;
    readonly role: string;
    readonly activeBarCount: number;
    readonly activeBars: readonly number[];
  }[];
  readonly generationWarnings: readonly string[];
  /**
   * Milestone 17 Phase 1 — where melody notes came from.
   * `model_generated` | `fallback_template` | `absent`
   */
  readonly melodySource?: 'model_generated' | 'fallback_template' | 'absent' | string;
  readonly melodyFallbackReason?: string;
  /** Milestone 18 phrase intelligence metrics for the lead melody. */
  readonly phraseMetrics?: {
    readonly motifCount: number;
    readonly repeatedMotifs: number;
    readonly phraseCount: number;
    readonly phraseLengthsBeats: readonly number[];
    readonly meanPhraseLengthBeats: number;
    readonly phraseSimilarity: number;
    readonly phraseDiversity: number;
    readonly cadenceLocations: readonly number[];
  };
  readonly phraseForm?: readonly string[];
  /** Model vs template ownership (0–100). */
  readonly ownershipPct?: number;
  readonly leadOwnershipPct?: number;
  readonly bassFromModel?: boolean;
  readonly chordsFromModel?: boolean;
  readonly drumsSource?: string;
  readonly generationSource?: string;
  readonly tansenVersion?: string;
  /** Per-track role / instrument / note authorship (instrumentSelector names, not Tansen picks). */
  readonly tracks?: readonly {
    readonly name: string;
    readonly role: string;
    readonly instrumentId?: string;
    readonly source?: string;
  }[];
  readonly arrangement?: ArrangementMetrics;
}
