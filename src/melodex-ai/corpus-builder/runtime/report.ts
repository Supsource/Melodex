import type { CorpusDocument } from '../../corpus/document/types';
import { createAnalyticsRuntime } from '../../analytics';
import type { KnowledgeRegistry } from '../../knowledge';
import {
  buildCountDistribution,
  summarizeNumbers,
} from '../../analytics/runtime/helpers';
import { UNIFIED_CORPUS_SCHEMA_VERSION } from '../schema/version';
import type {
  UnifiedCorpusReport,
  UnifiedDocumentProvenance,
} from '../types/report';
import { extractComposer } from './provenance';

function incrementCount(map: Map<string, number>, key: string, by = 1): void {
  map.set(key, (map.get(key) ?? 0) + by);
}

/**
 * Build the unified corpus analytics report (instruments, tempos, keys, …).
 */
export function buildUnifiedCorpusReport(options: {
  corpusId: string;
  createdAt: string;
  documents: readonly CorpusDocument[];
  knowledge: KnowledgeRegistry;
}): UnifiedCorpusReport {
  const { documents, knowledge, corpusId, createdAt } = options;
  const analytics = createAnalyticsRuntime();
  const datasetAnalytics = analytics.dataset.analyze({
    documents,
    knowledge,
  });

  const sourceMap = new Map<string, number>();
  const instrumentMap = new Map<string, number>();
  const keyMap = new Map<string, number>();
  const meterMap = new Map<string, number>();
  const bpmValues: number[] = [];
  const noteCounts: number[] = [];
  const provenanceIndex: UnifiedDocumentProvenance[] = [];

  for (const doc of documents) {
    const source = doc.provenance.source;
    incrementCount(sourceMap, source);
    noteCounts.push(
      doc.clips.reduce((n, c) => {
        if (c.content.kind === 'midi' || c.content.kind === 'hybrid') {
          return n + c.content.notes.length;
        }
        return n;
      }, 0)
    );

    const instruments = new Set<string>();
    for (const track of doc.tracks) {
      instruments.add(
        track.instrumentId === null ? 'null' : String(track.instrumentId)
      );
    }
    for (const id of instruments) {
      incrementCount(instrumentMap, id);
    }

    const keys = new Set<string>();
    for (const span of doc.harmony.spans) {
      if (span.keyId) keys.add(String(span.keyId));
      else if (span.romanOrFunction && /:maj|:min|:major|:minor/i.test(span.romanOrFunction)) {
        // Key-like annotations without catalog id (e.g. POP909 Gb:maj)
        if (span.chordId === undefined) {
          keys.add(span.romanOrFunction);
        }
      }
    }
    // Also surface MIDI key signatures stored in extensions (Slakh)
    const extKeys = (
      doc.extensions as
        | { slakh2100?: { keySignatures?: Array<{ key: string; scale: string }> } }
        | undefined
    )?.slakh2100?.keySignatures;
    for (const k of extKeys ?? []) {
      keys.add(`${k.key}:${k.scale}`);
    }
    for (const id of keys) {
      incrementCount(keyMap, id);
    }

    const meters = new Set<string>();
    for (const m of doc.timeline.meterSpans) {
      meters.add(String(m.timeSignatureId));
    }
    for (const id of meters) {
      incrementCount(meterMap, id);
    }

    for (const span of doc.timeline.tempoSpans) {
      if (Number.isFinite(span.bpm)) bpmValues.push(span.bpm);
    }
    if (
      doc.timeline.defaultBpm !== undefined &&
      Number.isFinite(doc.timeline.defaultBpm)
    ) {
      bpmValues.push(doc.timeline.defaultBpm);
    }

    let split: string | undefined;
    for (const tag of doc.metadata.tags ?? []) {
      if (tag === 'train' || tag === 'validation' || tag === 'test') {
        split = tag;
        break;
      }
    }

    const composer = extractComposer(doc);
    provenanceIndex.push({
      documentId: String(doc.id),
      dataset: source,
      source,
      ...(doc.provenance.sourceItemId
        ? { sourceItemId: doc.provenance.sourceItemId }
        : {}),
      ...(doc.provenance.license
        ? { license: doc.provenance.license.spdxOrLabel }
        : {}),
      ...(composer ? { composer } : {}),
      ...(split ? { split } : {}),
    });
  }

  provenanceIndex.sort((a, b) => a.documentId.localeCompare(b.documentId));

  const n = documents.length;
  const totals = datasetAnalytics.metrics.totals;

  return {
    schemaVersion: UNIFIED_CORPUS_SCHEMA_VERSION,
    kind: 'unified_corpus',
    corpusId,
    createdAt,
    documentCount: n,
    datasetDistribution: buildCountDistribution(sourceMap),
    instruments: buildCountDistribution(instrumentMap),
    tempos: summarizeNumbers(bpmValues),
    keys: buildCountDistribution(keyMap),
    timeSignatures: buildCountDistribution(meterMap),
    noteCounts: summarizeNumbers(noteCounts),
    averageProjectLengthTicks: datasetAnalytics.metrics.averages.durationTicks,
    averageTracks: datasetAnalytics.metrics.averages.tracks,
    totals: {
      notes: totals.notes,
      tracks: totals.tracks,
      clips: totals.clips,
      durationTicks: totals.durationTicks,
    },
    datasetAnalytics,
    provenanceIndex,
  };
}
