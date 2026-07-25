import type { CorpusDocument } from '../../corpus/document/types';
import type { DatasetSplitName } from '../../dataset-builder';

const SPLITS = new Set(['train', 'validation', 'test']);

/**
 * Infer split label from importer tags / provenance params (deterministic).
 */
export function inferDocumentSplit(
  document: CorpusDocument
): DatasetSplitName | undefined {
  for (const tag of document.metadata.tags ?? []) {
    const t = tag.toLowerCase();
    if (SPLITS.has(t)) {
      return t as DatasetSplitName;
    }
  }
  for (const step of document.provenance.transformHistory ?? []) {
    const split = step.params?.split;
    if (typeof split === 'string' && SPLITS.has(split.toLowerCase())) {
      return split.toLowerCase() as DatasetSplitName;
    }
  }
  return undefined;
}

/**
 * Ensure provenance carries unified corpus lineage without dropping source fields.
 */
export function stampUnifiedProvenance(
  document: CorpusDocument,
  options: { corpusId: string; createdAt: string }
): CorpusDocument {
  const history = [...(document.provenance.transformHistory ?? [])];
  history.push({
    step: 'unified.corpus.merge',
    params: {
      corpusId: options.corpusId,
      createdAt: options.createdAt,
      source: document.provenance.source,
      sourceItemId: document.provenance.sourceItemId,
    },
  });

  const tags = new Set(document.metadata.tags ?? []);
  tags.add('unified_corpus');
  tags.add(document.provenance.source);

  return {
    ...document,
    metadata: {
      ...document.metadata,
      tags: [...tags].sort((a, b) => a.localeCompare(b)),
    },
    provenance: {
      ...document.provenance,
      transformHistory: history,
    },
  };
}

export function extractComposer(document: CorpusDocument): string | undefined {
  const name = document.provenance.attribution?.name?.trim();
  if (!name) return undefined;
  // Slakh uses dataset name as attribution — not a composer
  if (name === 'Slakh2100' || name === 'POP909') return undefined;
  return name;
}
