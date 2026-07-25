import type { CorpusDocument } from '../../corpus/document/types';
import type { MusicProject } from '../../../common/types';
import {
  computeArrangementMetricsFromCorpus,
  computeArrangementMetricsFromMusicProject,
} from '../../arrangement-metrics';
import type { ProducerBrainReport } from '../types';

export interface BuildProducerBrainReportInput {
  readonly source: 'pfm' | 'fallback' | 'unknown';
  readonly corpusDocument?: CorpusDocument;
  readonly project?: MusicProject;
  readonly checkpoint?: string;
  readonly checkpointType?: string;
  readonly device?: string;
  readonly inferenceMs?: number;
  readonly validationScore?: number;
  readonly extraWarnings?: readonly string[];
}

export function buildProducerBrainReport(
  input: BuildProducerBrainReportInput,
): ProducerBrainReport {
  const metrics = input.corpusDocument
    ? computeArrangementMetricsFromCorpus(input.corpusDocument)
    : input.project
      ? computeArrangementMetricsFromMusicProject(input.project)
      : null;

  const warnings = [
    ...(metrics?.warnings ?? []),
    ...(input.extraWarnings ?? []),
  ];

  return {
    version: 1,
    generatedAt: new Date().toISOString(),
    ...(input.checkpoint !== undefined ? { checkpoint: input.checkpoint } : {}),
    ...(input.checkpointType !== undefined
      ? { checkpointType: input.checkpointType }
      : {}),
    ...(input.device !== undefined ? { device: input.device } : {}),
    ...(input.inferenceMs !== undefined ? { inferenceMs: input.inferenceMs } : {}),
    ...(input.validationScore !== undefined
      ? { validationScore: input.validationScore }
      : {}),
    source: input.source,
    trackCount: metrics?.trackCount ?? input.project?.tracks.length ?? 0,
    clipCount: metrics?.clipCount ?? 0,
    noteCount: metrics?.noteCount ?? 0,
    bars: metrics?.barCount ?? input.project?.durationBars ?? 0,
    arrangementScore: metrics?.arrangementScore ?? 0,
    motifCount: metrics?.motifCount ?? 0,
    motifReuse: metrics?.motifReuse ?? 0,
    transitionScore: metrics?.transitionScore ?? 0,
    repetitionScore: metrics?.repetitionScore ?? 0,
    harmonyConsistency: metrics?.harmonyConsistency ?? 0,
    harmonySummary: metrics?.harmonySummary ?? 'none',
    noteDensity: metrics?.noteDensity ?? 0,
    velocityVariance: metrics?.velocityVariance ?? 0,
    activeSectionsPerTrack: (metrics?.activeBarsPerTrack ?? []).map((t) => ({
      trackName: t.trackName,
      role: t.role,
      activeBarCount: t.activeBarCount,
      activeBars: t.activeBars,
    })),
    generationWarnings: warnings,
    ...(metrics ? { arrangement: metrics } : {}),
  };
}
