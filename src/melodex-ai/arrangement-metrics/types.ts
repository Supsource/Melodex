/**
 * Arrangement / production-quality metrics for Producer Brain evaluation.
 * Observational scores derived from CorpusDocument / Studio projects — not rules.
 */

export interface TrackActivityBars {
  readonly trackId: string;
  readonly trackName: string;
  readonly role: string;
  /** Bars where the track has at least one sounding note. */
  readonly activeBars: readonly number[];
  readonly activeBarCount: number;
  readonly silenceGapCount: number;
  readonly clipCount: number;
}

export interface ArrangementMetrics {
  readonly trackCount: number;
  readonly clipCount: number;
  readonly noteCount: number;
  readonly barCount: number;
  readonly activeBarsPerTrack: readonly TrackActivityBars[];
  /** 0–100: staggered entrances, silence gaps, multi-clip tracks, section coverage. */
  readonly arrangementScore: number;
  /** 0–100: lower when every bar is identical pitch material. */
  readonly repetitionScore: number;
  /** Count of recurring pitch n-grams (≥2 occurrences). */
  readonly motifReuse: number;
  /** Motif instance count (unique motifs with reuse). */
  readonly motifCount: number;
  /** 0–100: clip/section boundary alignment and region coverage. */
  readonly transitionScore: number;
  /** 0–100: harmony spans cover timeline and root consistency. */
  readonly harmonyConsistency: number;
  readonly noteDensity: number;
  readonly velocityVariance: number;
  readonly harmonySummary: string;
  readonly warnings: readonly string[];
}
