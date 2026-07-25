import { ANALYTICS_SCHEMA_VERSION } from '../schema/version';
import type {
  AnalyticsOptions,
  DatasetAnalyticsContext,
} from '../context/types';
import type { DatasetAnalyzer } from '../analyzers/types';
import type {
  AnalyticsPresentation,
  CorpusAnalyticsReport,
  DatasetAnalyticsReport,
  DatasetMetrics,
} from '../reports/types';
import type {
  CustomAnalyticsRegistry,
  CustomMetricContribution,
} from '../registry/types';
import { formatDatasetReport } from '../summary/format';
import {
  buildCountDistribution,
  emptyDistribution,
  incrementCount,
  safeMean,
} from './helpers';
import { createCorpusAnalyzer } from './createCorpusAnalyzer';
import { aggregateQualityReports } from './quality';

export interface CreateDatasetAnalyzerOptions {
  custom?: CustomAnalyticsRegistry;
  defaultOptions?: AnalyticsOptions;
}

function computeDatasetMetrics(
  corpusReports: readonly CorpusAnalyticsReport[],
  documents: DatasetAnalyticsContext['documents']
): DatasetMetrics {
  let tracks = 0;
  let notes = 0;
  let clips = 0;
  let durationTicks = 0;

  const genreMap = new Map<string, number>();
  const moodMap = new Map<string, number>();
  const instrumentCoverage = new Map<string, number>();
  const chordCoverage = new Map<string, number>();
  const sectionCoverage = new Map<string, number>();

  documents.forEach((doc, i) => {
    const report = corpusReports[i]!;
    tracks += report.metrics.trackCount;
    notes += report.metrics.noteCount;
    clips += report.metrics.clipCount;
    durationTicks += report.metrics.durationTicks;

    for (const g of doc.metadata.genreIds ?? []) {
      incrementCount(genreMap, String(g));
    }
    for (const m of doc.metadata.moodIds ?? []) {
      incrementCount(moodMap, String(m));
    }

    const instruments = new Set<string>();
    for (const track of doc.tracks) {
      instruments.add(
        track.instrumentId === null ? 'null' : String(track.instrumentId)
      );
    }
    for (const id of instruments) {
      incrementCount(instrumentCoverage, id);
    }

    const chords = new Set<string>();
    for (const span of doc.harmony.spans) {
      if (span.chordId !== undefined) {
        chords.add(String(span.chordId));
      }
    }
    for (const id of chords) {
      incrementCount(chordCoverage, id);
    }

    const sections = new Set<string>();
    for (const region of doc.timeline.regions) {
      sections.add(region.kind);
    }
    for (const kind of sections) {
      incrementCount(sectionCoverage, kind);
    }
  });

  const n = documents.length;
  return {
    documentCount: n,
    averages: {
      tracks: safeMean(tracks, n),
      notes: safeMean(notes, n),
      clips: safeMean(clips, n),
      durationTicks: safeMean(durationTicks, n),
    },
    totals: { tracks, notes, clips, durationTicks },
    genreDistribution:
      genreMap.size === 0 ? emptyDistribution() : buildCountDistribution(genreMap),
    moodDistribution:
      moodMap.size === 0 ? emptyDistribution() : buildCountDistribution(moodMap),
    instrumentCoverage:
      instrumentCoverage.size === 0
        ? emptyDistribution()
        : buildCountDistribution(instrumentCoverage),
    chordCoverage:
      chordCoverage.size === 0
        ? emptyDistribution()
        : buildCountDistribution(chordCoverage),
    sectionCoverage:
      sectionCoverage.size === 0
        ? emptyDistribution()
        : buildCountDistribution(sectionCoverage),
  };
}

function aggregateCustom(
  corpusReports: readonly CorpusAnalyticsReport[],
  context: DatasetAnalyticsContext,
  registry: CustomAnalyticsRegistry | undefined
): CustomMetricContribution[] {
  if (!registry) return [];
  const out: CustomMetricContribution[] = [];
  for (const mod of registry.list()) {
    const perDoc = corpusReports.flatMap((r) =>
      r.custom.filter((c) => c.moduleId === mod.id)
    );
    if (mod.aggregate) {
      out.push(mod.aggregate(perDoc, context));
    } else {
      out.push({
        moduleId: mod.id,
        values: {
          documentContributions: perDoc.length,
        },
      });
    }
  }
  return out;
}

export function createDatasetAnalyzer(
  options: CreateDatasetAnalyzerOptions = {}
): DatasetAnalyzer {
  const corpusAnalyzer = createCorpusAnalyzer(options);
  const { custom, defaultOptions } = options;

  const analyze = (context: DatasetAnalyticsContext): DatasetAnalyticsReport => {
    const mergedOptions: AnalyticsOptions = {
      ...defaultOptions,
      ...context.options,
    };
    const includeDocs = mergedOptions.includeDocumentReports === true;

    const corpusReports = context.documents.map((document) =>
      corpusAnalyzer.analyze({
        document,
        ...(context.knowledge ? { knowledge: context.knowledge } : {}),
        options: mergedOptions,
      })
    );

    const metrics = computeDatasetMetrics(corpusReports, context.documents);
    const quality = aggregateQualityReports(corpusReports.map((r) => r.quality));
    const customContributions = aggregateCustom(corpusReports, context, custom);

    const report: DatasetAnalyticsReport = {
      schemaVersion: ANALYTICS_SCHEMA_VERSION,
      kind: 'dataset',
      metrics,
      quality,
      custom: customContributions,
      ...(includeDocs ? { documents: corpusReports } : {}),
    };
    return report;
  };

  return {
    analyze,
    present(context): AnalyticsPresentation<DatasetAnalyticsReport> {
      const report = analyze(context);
      return { report, summary: formatDatasetReport(report) };
    },
  };
}
