import type { CorpusDocument } from '../../corpus/document/types';
import type { MusicProject } from '../../../common/types';
import {
  computeArrangementMetricsFromCorpus,
  computeArrangementMetricsFromMusicProject,
} from '../../arrangement-metrics';
import type { ProducerBrainReport } from '../types';
import { resolveProducerBrainSource, type ProducerBrainSource } from './resolveProducerBrainSource';

export interface BuildProducerBrainReportInput {
  readonly source: ProducerBrainSource;
  readonly corpusDocument?: CorpusDocument;
  readonly project?: MusicProject;
  readonly checkpoint?: string;
  readonly checkpointType?: string;
  readonly device?: string;
  readonly inferenceMs?: number;
  readonly validationScore?: number;
  readonly extraWarnings?: readonly string[];
  readonly melodySource?: 'model_generated' | 'fallback_template' | 'absent' | string;
  readonly melodyFallbackReason?: string;
  readonly phraseMetrics?: ProducerBrainReport['phraseMetrics'];
  readonly phraseForm?: readonly string[];
  readonly bassFromModel?: boolean;
  readonly drumsSource?: string;
  readonly chordsFromModel?: boolean;
  readonly generationSource?: string;
  readonly tansenVersion?: string;
}

function melodySourceFromCorpus(
  document: CorpusDocument | undefined,
): {
  source?: string;
  reason?: string;
  phraseMetrics?: ProducerBrainReport['phraseMetrics'];
  phraseForm?: string[];
  ownershipPct?: number;
  leadOwnershipPct?: number;
  bassFromModel?: boolean;
  chordsFromModel?: boolean;
  drumsSource?: string;
  generationSource?: string;
  tansenVersion?: string;
} {
  if (!document?.extensions) return {};
  const pf = document.extensions.projectFoundation;
  if (!pf || typeof pf !== 'object') return {};
  const o = pf as Record<string, unknown>;
  const pi = o.phraseIntelligence;
  let phraseMetrics: ProducerBrainReport['phraseMetrics'];
  let phraseForm: string[] | undefined;
  if (pi && typeof pi === 'object') {
    const p = pi as Record<string, unknown>;
    const m = p.metrics;
    if (m && typeof m === 'object') {
      const mm = m as Record<string, unknown>;
      phraseMetrics = {
        motifCount: Number(mm.motif_count ?? mm.motifCount ?? 0),
        repeatedMotifs: Number(mm.repeated_motifs ?? mm.repeatedMotifs ?? 0),
        phraseCount: Number(mm.phrase_count ?? mm.phraseCount ?? 0),
        phraseLengthsBeats: Array.isArray(mm.phrase_lengths_beats)
          ? (mm.phrase_lengths_beats as number[])
          : Array.isArray(mm.phraseLengthsBeats)
            ? (mm.phraseLengthsBeats as number[])
            : [],
        meanPhraseLengthBeats: Number(
          mm.mean_phrase_length_beats ?? mm.meanPhraseLengthBeats ?? 0,
        ),
        phraseSimilarity: Number(mm.phrase_similarity ?? mm.phraseSimilarity ?? 0),
        phraseDiversity: Number(mm.phrase_diversity ?? mm.phraseDiversity ?? 0),
        cadenceLocations: Array.isArray(mm.cadence_locations)
          ? (mm.cadence_locations as number[])
          : Array.isArray(mm.cadenceLocations)
            ? (mm.cadenceLocations as number[])
            : [],
      };
    }
    const form = p.form;
    if (form && typeof form === 'object' && Array.isArray((form as { form?: unknown }).form)) {
      phraseForm = ((form as { form: string[] }).form).map(String);
    } else if (Array.isArray(form)) {
      phraseForm = form.map(String);
    }
  }
  const ownership = o.ownership;
  let ownershipPct: number | undefined;
  let leadOwnershipPct: number | undefined;
  if (ownership && typeof ownership === 'object') {
    const ow = ownership as Record<string, unknown>;
    if (typeof ow.overallPct === 'number') ownershipPct = ow.overallPct;
    if (typeof ow.leadPct === 'number') leadOwnershipPct = ow.leadPct;
  }
  return {
    ...(typeof o.melodySource === 'string' ? { source: o.melodySource } : {}),
    ...(typeof o.melodyFallbackReason === 'string'
      ? { reason: o.melodyFallbackReason }
      : {}),
    ...(phraseMetrics ? { phraseMetrics } : {}),
    ...(phraseForm ? { phraseForm } : {}),
    ...(ownershipPct !== undefined ? { ownershipPct } : {}),
    ...(leadOwnershipPct !== undefined ? { leadOwnershipPct } : {}),
    ...(typeof o.bassFromModel === 'boolean' ? { bassFromModel: o.bassFromModel } : {}),
    ...(typeof o.chordsFromModel === 'boolean' ? { chordsFromModel: o.chordsFromModel } : {}),
    ...(typeof o.drumsSource === 'string' ? { drumsSource: o.drumsSource } : {}),
    ...(typeof o.generationSource === 'string' ? { generationSource: o.generationSource } : {}),
    ...(typeof o.tansenVersion === 'string' ? { tansenVersion: o.tansenVersion } : {}),
  };
}

export function buildProducerBrainReport(
  input: BuildProducerBrainReportInput,
): ProducerBrainReport {
  const metrics = input.corpusDocument
    ? computeArrangementMetricsFromCorpus(input.corpusDocument)
    : input.project
      ? computeArrangementMetricsFromMusicProject(input.project)
      : null;

  const fromCorpus = melodySourceFromCorpus(input.corpusDocument);
  const melodySource = input.melodySource ?? fromCorpus.source;
  const melodyFallbackReason =
    input.melodyFallbackReason ?? fromCorpus.reason;
  const phraseMetrics = input.phraseMetrics ?? fromCorpus.phraseMetrics;
  const phraseForm = input.phraseForm ?? fromCorpus.phraseForm;
  const ownershipPct = fromCorpus.ownershipPct;
  const leadOwnershipPct = fromCorpus.leadOwnershipPct;
  const bassFromModel = input.bassFromModel ?? fromCorpus.bassFromModel;
  const chordsFromModel = input.chordsFromModel ?? fromCorpus.chordsFromModel;
  const drumsSource = input.drumsSource ?? fromCorpus.drumsSource;
  const generationSource =
    input.generationSource ??
    fromCorpus.generationSource ??
    (input.source !== 'unknown' ? input.source : undefined);
  const tansenVersion = input.tansenVersion ?? fromCorpus.tansenVersion;
  const resolvedFromGeneration = resolveProducerBrainSource(generationSource);
  const source = resolvedFromGeneration !== 'unknown' ? resolvedFromGeneration : input.source;

  const trackRows: ProducerBrainReport['tracks'] | undefined = input.project
    ? input.project.tracks.map((t) => ({
        name: t.name,
        role: t.role ?? t.type,
        ...(t.instrumentId ? { instrumentId: String(t.instrumentId) } : {}),
        ...(t.source ? { source: t.source } : {}),
      }))
    : undefined;

  const warnings = [
    ...(metrics?.warnings ?? []),
    ...(input.extraWarnings ?? []),
    ...(melodySource === 'fallback_template'
      ? [
          `DEGRADED: Melody used fallback template${
            melodyFallbackReason ? ` (${melodyFallbackReason})` : ''
          } — not model-authored`,
        ]
      : []),
    ...(leadOwnershipPct !== undefined && leadOwnershipPct < 50
      ? [`Lead ownership ${leadOwnershipPct}% — treat as non-model melody`]
      : []),
    ...(input.source === 'fallback'
      ? ['Generation source is rule-composer fallback — not Producer Brain PFM']
      : []),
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
    source,
    trackCount: metrics?.trackCount ?? input.project?.tracks.length ?? 0,
    clipCount: metrics?.clipCount ?? 0,
    noteCount: metrics?.noteCount ?? 0,
    bars: metrics?.barCount ?? input.project?.durationBars ?? 0,
    arrangementScore: metrics?.arrangementScore ?? 0,
    motifCount: phraseMetrics?.motifCount ?? metrics?.motifCount ?? 0,
    motifReuse: phraseMetrics?.repeatedMotifs ?? metrics?.motifReuse ?? 0,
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
    ...(melodySource !== undefined ? { melodySource } : {}),
    ...(melodyFallbackReason !== undefined
      ? { melodyFallbackReason }
      : {}),
    ...(phraseMetrics !== undefined ? { phraseMetrics } : {}),
    ...(phraseForm !== undefined ? { phraseForm } : {}),
    ...(ownershipPct !== undefined ? { ownershipPct } : {}),
    ...(leadOwnershipPct !== undefined ? { leadOwnershipPct } : {}),
    ...(bassFromModel !== undefined ? { bassFromModel } : {}),
    ...(chordsFromModel !== undefined ? { chordsFromModel } : {}),
    ...(drumsSource !== undefined ? { drumsSource } : {}),
    ...(generationSource !== undefined ? { generationSource } : {}),
    ...(tansenVersion !== undefined ? { tansenVersion } : {}),
    ...(trackRows !== undefined ? { tracks: trackRows } : {}),
    ...(metrics ? { arrangement: metrics } : {}),
  };
}
