export interface GenerationValidationMetrics {
  readonly trackCount: number;
  readonly clipCount: number;
  readonly noteCount: number;
  readonly emptyTrackCount: number;
  readonly emptyClipCount: number;
  readonly hasBass: boolean;
  readonly hasHarmony: boolean;
  readonly hasDrums: boolean;
  readonly hasLead: boolean;
  readonly meanVelocity?: number;
  readonly densityPerBar?: number;
  readonly invalidNoteCount: number;
  readonly heavyOverlapCount: number;
  readonly arrangementBars: number;
  readonly coveredBars: number;
}

export interface GenerationValidationReport {
  readonly healthy: boolean;
  /** 0–100 musical quality score. */
  readonly score: number;
  readonly warnings: readonly string[];
  readonly metrics: GenerationValidationMetrics;
  /** Machine ids e.g. `zero_notes`, `missing_bass`. */
  readonly failedChecks: readonly string[];
}

export interface ValidateGenerationOptions {
  /** Score threshold for healthy (default 70). */
  readonly healthyThreshold?: number;
  /** Expected minimum tracks (default 3). */
  readonly minTracks?: number;
  /** Expected idea bars for density checks. */
  readonly expectedBars?: number;
}
