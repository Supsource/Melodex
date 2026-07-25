import type { CorpusDocument } from '../../corpus/document/types';

/** Deep-clone a CorpusDocument for immutable edits / history snapshots. */
export function cloneCorpusDocument(document: CorpusDocument): CorpusDocument {
  return JSON.parse(JSON.stringify(document)) as CorpusDocument;
}

export function documentsEqual(a: CorpusDocument, b: CorpusDocument): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function appendTransformStep(
  document: CorpusDocument,
  step: string,
  params?: Record<string, unknown>,
  at?: string,
): CorpusDocument {
  const history = [...(document.provenance.transformHistory ?? [])];
  history.push({
    step,
    ...(at ? { at } : {}),
    ...(params ? { params } : {}),
  });
  return {
    ...document,
    provenance: {
      ...document.provenance,
      transformHistory: history,
    },
  };
}
