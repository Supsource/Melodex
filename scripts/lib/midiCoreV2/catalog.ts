import type { MidiLibraryCategory } from '../../../src/common/midiContentPack';
import { findDuplicateSignatureClusters, normalizedMidiSignature } from '../../../src/common/midiSignatures';
import { CATEGORY_ALLOCATION, type CatalogBuildStats, type MidiCoreCandidate, type MidiCoreDraft } from './types';

export interface CatalogSelectionResult {
  drafts: MidiCoreDraft[];
  stats: CatalogBuildStats;
}

function makeMeta(candidate: MidiCoreCandidate): MidiCoreDraft['meta'] {
  return {
    id: candidate.id,
    name: candidate.name,
    category: candidate.category,
    tags: candidate.tags,
    bpm: candidate.bpm,
    timeSignature: '4/4',
    bars: candidate.bars,
    path: `clips/${candidate.category.toLowerCase()}/${candidate.id}.mid`,
    provenance: candidate.provenance,
    instrumentId: candidate.instrumentId,
    key: candidate.key ?? undefined,
    subCategory: candidate.subCategory ?? candidate.musicalRole,
    genre: candidate.genre,
    mood: candidate.mood,
    sourceFamily: candidate.sourceFamily,
    musicalRole: candidate.musicalRole
  };
}

function initStats(requestedCount: number): CatalogBuildStats {
  return {
    requestedCount,
    candidatesGenerated: 0,
    rejectedDuplicates: 0,
    rejectedLowQuality: 0,
    rejectedCategoryCap: 0,
    finalCount: 0,
    uniqueNormalizedSignatures: 0,
    byCategory: {},
    byCategoryUnique: {},
    bySourceFamily: {},
    byBarLength: {},
    quality: {
      uniqueRatio: 0,
      duplicateClusters: [],
      fillCount: 0,
      metadataOnlyDuplicateCount: 0,
      gatePassed: false,
      failures: []
    },
    failures: []
  };
}

function canAccept(
  candidate: MidiCoreCandidate,
  categoryCounts: Record<string, number>,
  signatures: Set<string>,
  sourceKeys: Set<string>
): 'accept' | 'duplicate' | 'source-dup' | 'category-cap' {
  const signature = normalizedMidiSignature(candidate.notes);
  if (signatures.has(signature)) {
    return 'duplicate';
  }
  const sourceKey = `${candidate.sourceId}|${candidate.transformId}|${candidate.bars}`;
  if (sourceKeys.has(sourceKey)) {
    return 'source-dup';
  }
  const allocation = CATEGORY_ALLOCATION[candidate.category];
  if ((categoryCounts[candidate.category] ?? 0) >= allocation.max) {
    return 'category-cap';
  }
  return 'accept';
}

function acceptCandidate(
  candidate: MidiCoreCandidate,
  drafts: MidiCoreDraft[],
  signatures: Set<string>,
  sourceKeys: Set<string>,
  categoryCounts: Record<string, number>
): void {
  const signature = normalizedMidiSignature(candidate.notes);
  signatures.add(signature);
  sourceKeys.add(`${candidate.sourceId}|${candidate.transformId}|${candidate.bars}`);
  categoryCounts[candidate.category] = (categoryCounts[candidate.category] ?? 0) + 1;
  drafts.push({ meta: makeMeta(candidate), notes: candidate.notes });
}

function categoryNeed(category: MidiLibraryCategory, categoryCounts: Record<string, number>): number {
  const allocation = CATEGORY_ALLOCATION[category];
  const current = categoryCounts[category] ?? 0;
  if (current < allocation.min) {
    return allocation.min - current;
  }
  if (current < allocation.target) {
    return allocation.target - current;
  }
  return 0;
}

export function selectCatalog(
  candidates: MidiCoreCandidate[],
  requestedCount: number,
  fixture = false
): CatalogSelectionResult {
  const stats = initStats(requestedCount);
  stats.candidatesGenerated = candidates.length;

  const sorted = [...candidates].sort((left, right) => right.priority - left.priority || left.id.localeCompare(right.id));
  const signatures = new Set<string>();
  const sourceKeys = new Set<string>();
  const categoryCounts: Record<string, number> = {};
  const drafts: MidiCoreDraft[] = [];

  const tryAccept = (candidate: MidiCoreCandidate): boolean => {
    const verdict = canAccept(candidate, categoryCounts, signatures, sourceKeys);
    if (verdict === 'duplicate' || verdict === 'source-dup') {
      stats.rejectedDuplicates += 1;
      return false;
    }
    if (verdict === 'category-cap') {
      stats.rejectedCategoryCap += 1;
      return false;
    }
    acceptCandidate(candidate, drafts, signatures, sourceKeys, categoryCounts);
    return true;
  };

  for (const candidate of sorted.filter((entry) => entry.priority >= 1000)) {
    tryAccept(candidate);
  }

  const categories = Object.keys(CATEGORY_ALLOCATION) as MidiLibraryCategory[];
  for (const category of categories) {
    while (categoryNeed(category, categoryCounts) > 0 && drafts.length < requestedCount) {
      const next = sorted.find(
        (candidate) =>
          candidate.category === category &&
          canAccept(candidate, categoryCounts, signatures, sourceKeys) === 'accept'
      );
      if (!next) {
        break;
      }
      tryAccept(next);
    }
  }

  if (!fixture) {
    for (const candidate of sorted) {
      if (drafts.length >= requestedCount) {
        break;
      }
      tryAccept(candidate);
    }

    for (const category of categories) {
      while (categoryNeed(category, categoryCounts) > 0) {
        const next = sorted.find(
          (candidate) =>
            candidate.category === category &&
            canAccept(candidate, categoryCounts, signatures, sourceKeys) === 'accept'
        );
        if (!next) {
          break;
        }
        tryAccept(next);
      }
    }
  }

  stats.finalCount = drafts.length;
  stats.uniqueNormalizedSignatures = signatures.size;
  stats.quality.uniqueRatio = stats.finalCount > 0 ? stats.uniqueNormalizedSignatures / stats.finalCount : 0;
  stats.quality.fillCount = drafts.filter((draft) => draft.meta.id.startsWith('fill-')).length;
  stats.quality.duplicateClusters = findDuplicateSignatureClusters(
    drafts.map((draft) => ({ id: draft.meta.id, signature: normalizedMidiSignature(draft.notes) }))
  );
  stats.quality.metadataOnlyDuplicateCount = stats.quality.duplicateClusters.reduce(
    (sum, cluster) => sum + cluster.ids.length - 1,
    0
  );

  for (const draft of drafts) {
    stats.byCategory[draft.meta.category] = (stats.byCategory[draft.meta.category] ?? 0) + 1;
    stats.bySourceFamily[draft.meta.sourceFamily ?? 'unknown'] =
      (stats.bySourceFamily[draft.meta.sourceFamily ?? 'unknown'] ?? 0) + 1;
    const barKey = String(draft.meta.bars);
    stats.byBarLength[barKey] = (stats.byBarLength[barKey] ?? 0) + 1;
  }

  const uniqueByCategory = new Map<string, Set<string>>();
  for (const draft of drafts) {
    const signature = normalizedMidiSignature(draft.notes);
    const bucket = uniqueByCategory.get(draft.meta.category) ?? new Set<string>();
    bucket.add(signature);
    uniqueByCategory.set(draft.meta.category, bucket);
  }
  for (const [category, bucket] of uniqueByCategory) {
    stats.byCategoryUnique[category] = bucket.size;
  }

  return { drafts, stats };
}
