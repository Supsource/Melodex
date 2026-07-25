import type { CorpusDocument } from '../corpus/document/types';
import { contentFingerprint, iterDocumentNotes } from './contentFingerprint';
import type {
  CorpusDocumentStats,
  CorpusValidationReport,
  CorpusValidationThresholds,
} from './types';
import { DEFAULT_PRODUCTION_THRESHOLDS } from './types';

function percentile(vals: number[], p: number): number {
  if (vals.length === 0) return 0;
  const s = [...vals].sort((a, b) => a - b);
  const k = ((s.length - 1) * p) / 100;
  const f = Math.floor(k);
  const c = Math.ceil(k);
  if (f === c) return s[f]!;
  return s[f]! * (c - k) + s[c]! * (k - f);
}

function mean(vals: number[]): number {
  if (vals.length === 0) return 0;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

function bump(map: Record<string, number>, key: string, n = 1): void {
  map[key] = (map[key] ?? 0) + n;
}

function entropyBits(counts: Record<string, number>): number {
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  if (total <= 0) return 0;
  let ent = 0;
  for (const c of Object.values(counts)) {
    if (c <= 0) continue;
    const p = c / total;
    ent -= p * Math.log2(p);
  }
  return Math.round(ent * 10000) / 10000;
}

function tempoBucket(bpm: number): string {
  return String(Math.round(bpm / 5) * 5);
}

function documentLengthTicks(doc: CorpusDocument): number {
  if (typeof doc.timeline.lengthTicks === 'number' && doc.timeline.lengthTicks > 0) {
    return doc.timeline.lengthTicks;
  }
  let max = 0;
  for (const clip of doc.clips) {
    max = Math.max(max, clip.startTick + clip.lengthTicks);
    if (clip.content.kind === 'midi' || clip.content.kind === 'hybrid') {
      for (const n of clip.content.notes) {
        max = Math.max(max, clip.startTick + n.startTick + n.durationTicks);
      }
    }
  }
  return Math.max(max, 1);
}

function barsApprox(doc: CorpusDocument, lengthTicks: number): number {
  const ppq = doc.timeline.ppq || 480;
  const meter = doc.timeline.meterSpans[0];
  const num = meter?.numerator ?? 4;
  const den = meter?.denominator ?? 4;
  const ticksPerBar = ppq * num * (4 / den);
  return lengthTicks / Math.max(ticksPerBar, 1);
}

function phraseLengthsFromDoc(doc: CorpusDocument): number[] {
  if (doc.timeline.regions.length > 0) {
    return doc.timeline.regions.map((r) => Math.max(0, r.span.lengthTicks));
  }
  // Fallback: gap-based phrases on lead-like tracks
  const leadRoles = new Set([
    'role.lead',
    'role.counter_melody',
    'role.harmony',
  ]);
  const leadTrackIds = new Set(
    doc.tracks
      .filter((t) => leadRoles.has(String(t.role)))
      .map((t) => String(t.id))
  );
  const notes = iterDocumentNotes(doc)
    .filter((n) => leadTrackIds.size === 0 || leadTrackIds.has(n.trackId))
    .sort((a, b) => a.absStart - b.absStart);
  if (notes.length === 0) return [];

  const ppq = doc.timeline.ppq || 480;
  const gap = ppq; // 1 quarter rest = phrase break
  const lengths: number[] = [];
  let phraseStart = notes[0]!.absStart;
  let phraseEnd = notes[0]!.absStart + notes[0]!.note.durationTicks;
  for (let i = 1; i < notes.length; i++) {
    const n = notes[i]!;
    if (n.absStart - phraseEnd > gap) {
      lengths.push(Math.max(1, phraseEnd - phraseStart));
      phraseStart = n.absStart;
    }
    phraseEnd = Math.max(phraseEnd, n.absStart + n.note.durationTicks);
  }
  lengths.push(Math.max(1, phraseEnd - phraseStart));
  return lengths;
}

function inspectDocument(doc: CorpusDocument): CorpusDocumentStats {
  const corruptReasons: string[] = [];
  const id = String(doc.id ?? '');
  if (!id) corruptReasons.push('missing_document_id');
  if (!doc.timeline?.ppq || doc.timeline.ppq <= 0) {
    corruptReasons.push('invalid_ppq');
  }
  if (!Array.isArray(doc.tracks) || doc.tracks.length === 0) {
    corruptReasons.push('no_tracks');
  }
  if (!Array.isArray(doc.clips)) {
    corruptReasons.push('missing_clips');
  }

  const notes = iterDocumentNotes(doc);
  if (notes.length === 0) corruptReasons.push('no_notes');

  for (const n of notes) {
    if (n.note.pitch < 0 || n.note.pitch > 127) {
      corruptReasons.push('pitch_out_of_range');
      break;
    }
    if (n.note.durationTicks <= 0) {
      corruptReasons.push('non_positive_duration');
      break;
    }
    if (n.note.velocity < 0 || n.note.velocity > 127) {
      corruptReasons.push('velocity_out_of_range');
      break;
    }
  }

  const lengthTicks = documentLengthTicks(doc);
  const bars = barsApprox(doc, lengthTicks);
  const pitches = notes.map((n) => n.note.pitch);
  const tempo =
    doc.timeline.tempoSpans.find((s) => s.startTick === 0)?.bpm ??
    doc.timeline.tempoSpans[0]?.bpm ??
    doc.timeline.defaultBpm ??
    120;

  const genres = (doc.metadata.genreIds ?? []).map(String);
  const roles = doc.tracks.map((t) => String(t.role));
  const sectionKinds = doc.timeline.regions.map((r) => r.kind);
  const phrases = phraseLengthsFromDoc(doc);

  return {
    documentId: id,
    source: String(doc.provenance?.source ?? ''),
    sourceItemId: String(doc.provenance?.sourceItemId ?? ''),
    title: String(doc.metadata?.title ?? id),
    genres,
    tempoBpm: tempo,
    trackCount: doc.tracks?.length ?? 0,
    noteCount: notes.length,
    lengthTicks,
    barsApprox: Math.round(bars * 100) / 100,
    pitchMin: pitches.length ? Math.min(...pitches) : null,
    pitchMax: pitches.length ? Math.max(...pitches) : null,
    noteDensityPerBar: bars > 0 ? notes.length / bars : notes.length,
    phraseLengthsTicks: phrases,
    roles,
    sectionKinds,
    contentFingerprint: contentFingerprint(doc),
    corruptReasons: [...new Set(corruptReasons)],
  };
}

/**
 * Validate a corpus of CorpusDocuments. Pass required before densify / train.
 */
export function validateCorpusDocuments(options: {
  readonly corpusId: string;
  readonly createdAt: string;
  readonly documents: readonly CorpusDocument[];
  readonly thresholds?: CorpusValidationThresholds;
}): CorpusValidationReport {
  const thresholds = options.thresholds ?? DEFAULT_PRODUCTION_THRESHOLDS;
  const perDocument = options.documents.map(inspectDocument);

  const genres: Record<string, number> = {};
  const tempoHist: Record<string, number> = {};
  const pitchDist: Record<string, number> = {};
  const trackHist: Record<string, number> = {};
  const roles: Record<string, number> = {};
  const sections: Record<string, number> = {};
  const sources: Record<string, number> = {};
  const corruptByReason: Record<string, number> = {};
  const corruptIds: string[] = [];
  const densities: number[] = [];
  const tempos: number[] = [];
  const trackCounts: number[] = [];
  const allPhraseLengths: number[] = [];

  const idToFingerprints = new Map<string, Set<string>>();
  const fingerprintToIds = new Map<string, Set<string>>();

  for (const s of perDocument) {
    bump(sources, s.source || 'unknown');
    bump(tempoHist, tempoBucket(s.tempoBpm));
    bump(trackHist, String(s.trackCount));
    tempos.push(s.tempoBpm);
    trackCounts.push(s.trackCount);
    densities.push(s.noteDensityPerBar);
    allPhraseLengths.push(...s.phraseLengthsTicks);

    for (const g of s.genres) bump(genres, g);
    for (const r of s.roles) bump(roles, r);
    for (const k of s.sectionKinds) bump(sections, k);

    if (s.corruptReasons.length > 0) {
      corruptIds.push(s.documentId);
      for (const reason of s.corruptReasons) bump(corruptByReason, reason);
    }

    if (!idToFingerprints.has(s.documentId)) {
      idToFingerprints.set(s.documentId, new Set());
    }
    idToFingerprints.get(s.documentId)!.add(s.contentFingerprint);

    if (!fingerprintToIds.has(s.contentFingerprint)) {
      fingerprintToIds.set(s.contentFingerprint, new Set());
    }
    fingerprintToIds.get(s.contentFingerprint)!.add(s.documentId);
  }

  // Pitch histogram from raw docs
  for (const doc of options.documents) {
    for (const n of iterDocumentNotes(doc)) {
      bump(pitchDist, String(n.note.pitch));
    }
  }

  const uniqueIds = [...new Set(perDocument.map((d) => d.documentId))];
  const idCollisionCount = perDocument.length - uniqueIds.length;

  const idContentConflicts = [...idToFingerprints.entries()]
    .filter(([, fps]) => fps.size > 1)
    .map(([documentId, fps]) => ({
      documentId,
      fingerprints: [...fps].sort(),
    }));

  const contentGroups = [...fingerprintToIds.entries()]
    .filter(([, ids]) => ids.size > 1)
    .map(([fingerprint, ids]) => ({
      fingerprint,
      documentIds: [...ids].sort(),
    }))
    .sort((a, b) => a.fingerprint.localeCompare(b.fingerprint));

  const contentDuplicateDocCount = contentGroups.reduce(
    (acc, g) => acc + g.documentIds.length,
    0
  );
  const contentDuplicateRate =
    uniqueIds.length > 0 ? contentDuplicateDocCount / uniqueIds.length : 0;

  const corruptionCount = corruptIds.length;
  const corruptionRate =
    perDocument.length > 0 ? corruptionCount / perDocument.length : 0;

  const pitchEntropyBits = entropyBits(pitchDist);
  const distinctPitches = Object.keys(pitchDist).length;

  const failures: string[] = [];
  if (uniqueIds.length < thresholds.minSongs) {
    failures.push(`too_few_songs:${uniqueIds.length}<${thresholds.minSongs}`);
  }
  if (corruptionRate > thresholds.maxCorruptionRate) {
    failures.push(
      `corruption_rate:${corruptionRate.toFixed(4)}>${thresholds.maxCorruptionRate}`
    );
  }
  if (contentDuplicateRate > thresholds.maxDuplicateContentRate) {
    failures.push(
      `duplicate_content_rate:${contentDuplicateRate.toFixed(4)}>${thresholds.maxDuplicateContentRate}`
    );
  }
  if (idCollisionCount > 0) {
    failures.push(`document_id_collisions:${idCollisionCount}`);
  }
  if (idContentConflicts.length > 0) {
    failures.push(
      `document_id_content_conflicts:${idContentConflicts.length}`
    );
  }
  if (distinctPitches > 0 && pitchEntropyBits < thresholds.minPitchEntropy) {
    failures.push(
      `pitch_entropy:${pitchEntropyBits}<${thresholds.minPitchEntropy}`
    );
  }
  if (distinctPitches > 0 && distinctPitches < thresholds.minDistinctPitches) {
    failures.push(
      `distinct_pitches:${distinctPitches}<${thresholds.minDistinctPitches}`
    );
  }

  return {
    corpusId: options.corpusId,
    createdAt: options.createdAt,
    generatedAt: new Date().toISOString(),
    uniqueSongs: uniqueIds.length,
    documentIds: uniqueIds.sort(),
    genres,
    tempos: {
      min: tempos.length ? Math.min(...tempos) : 0,
      max: tempos.length ? Math.max(...tempos) : 0,
      mean: Math.round(mean(tempos) * 100) / 100,
      histogram: tempoHist,
    },
    pitchDistribution: pitchDist,
    pitchEntropyBits,
    distinctPitches,
    noteDensity: {
      meanPerBar: Math.round(mean(densities) * 1000) / 1000,
      p50: Math.round(percentile(densities, 50) * 1000) / 1000,
      p90: Math.round(percentile(densities, 90) * 1000) / 1000,
    },
    phraseLengths: {
      count: allPhraseLengths.length,
      meanTicks: Math.round(mean(allPhraseLengths)),
      p50Ticks: Math.round(percentile(allPhraseLengths, 50)),
      p90Ticks: Math.round(percentile(allPhraseLengths, 90)),
    },
    trackCounts: {
      mean: Math.round(mean(trackCounts) * 100) / 100,
      histogram: trackHist,
    },
    roles,
    sections,
    corruption: {
      count: corruptionCount,
      rate: Math.round(corruptionRate * 10000) / 10000,
      byReason: corruptByReason,
      documentIds: corruptIds,
    },
    duplicates: {
      contentGroups,
      contentDuplicateDocCount,
      contentDuplicateRate:
        Math.round(contentDuplicateRate * 10000) / 10000,
      idCollisionCount,
      idContentConflicts,
    },
    sources,
    thresholds,
    failures,
    passed: failures.length === 0,
    perDocument,
  };
}

export function formatCorpusValidationMarkdown(
  report: CorpusValidationReport
): string {
  const lines: string[] = [
    `# Corpus Validation Report`,
    ``,
    `- corpusId: \`${report.corpusId}\``,
    `- createdAt: ${report.createdAt}`,
    `- generatedAt: ${report.generatedAt}`,
    `- **passed: ${report.passed ? 'YES' : 'NO'}**`,
    `- unique songs: ${report.uniqueSongs}`,
    ``,
    `## Failures`,
    report.failures.length === 0
      ? `- (none)`
      : report.failures.map((f) => `- \`${f}\``).join('\n'),
    ``,
    `## Sources`,
    ...Object.entries(report.sources)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([k, v]) => `- ${k}: ${v}`),
    ``,
    `## Genres`,
    ...(Object.keys(report.genres).length === 0
      ? [`- (none)`]
      : Object.entries(report.genres)
          .sort((a, b) => b[1] - a[1])
          .map(([k, v]) => `- ${k}: ${v}`)),
    ``,
    `## Tempos (BPM)`,
    `- min/mean/max: ${report.tempos.min} / ${report.tempos.mean} / ${report.tempos.max}`,
    `- histogram (5-BPM buckets): ${JSON.stringify(report.tempos.histogram)}`,
    ``,
    `## Pitch`,
    `- distinct pitches: ${report.distinctPitches}`,
    `- entropy (bits): ${report.pitchEntropyBits}`,
    ``,
    `## Note density (notes/bar)`,
    `- mean / p50 / p90: ${report.noteDensity.meanPerBar} / ${report.noteDensity.p50} / ${report.noteDensity.p90}`,
    ``,
    `## Phrase lengths (ticks)`,
    `- count: ${report.phraseLengths.count}`,
    `- mean / p50 / p90: ${report.phraseLengths.meanTicks} / ${report.phraseLengths.p50Ticks} / ${report.phraseLengths.p90Ticks}`,
    ``,
    `## Track counts`,
    `- mean: ${report.trackCounts.mean}`,
    `- histogram: ${JSON.stringify(report.trackCounts.histogram)}`,
    ``,
    `## Roles`,
    ...Object.entries(report.roles)
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `- ${k}: ${v}`),
    ``,
    `## Sections`,
    ...(Object.keys(report.sections).length === 0
      ? [`- (none annotated)`]
      : Object.entries(report.sections)
          .sort((a, b) => b[1] - a[1])
          .map(([k, v]) => `- ${k}: ${v}`)),
    ``,
    `## Corruption`,
    `- count/rate: ${report.corruption.count} / ${report.corruption.rate}`,
    `- by reason: ${JSON.stringify(report.corruption.byReason)}`,
    ``,
    `## Duplicates`,
    `- content duplicate docs: ${report.duplicates.contentDuplicateDocCount} (rate ${report.duplicates.contentDuplicateRate})`,
    `- id collisions: ${report.duplicates.idCollisionCount}`,
    `- id↔content conflicts: ${report.duplicates.idContentConflicts.length}`,
    ``,
    `## Thresholds`,
    '```json',
    JSON.stringify(report.thresholds, null, 2),
    '```',
    ``,
    `Do not densify or train until this report passes.`,
    ``,
  ];
  return lines.filter((l) => l !== undefined).join('\n');
}
