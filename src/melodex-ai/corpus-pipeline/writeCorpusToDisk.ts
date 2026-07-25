import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { CorpusDocument } from '../corpus/document/types';
import { canonicalStringify } from '../corpus-builder/runtime/serialize';
import type { UnifiedCorpusBuild } from '../corpus-builder';
import type { WriteCorpusResult } from './types';

function safeFileStem(documentId: string): string {
  return documentId.replace(/[^a-zA-Z0-9._-]+/g, '_');
}

/**
 * Write one JSON file per CorpusDocument plus a deterministic manifest.
 * Document filenames are derived from documentId (stable, one song = one file).
 */
export function writeCorpusToDisk(options: {
  readonly outDir: string;
  readonly build: UnifiedCorpusBuild;
}): WriteCorpusResult {
  const documentsDir = join(options.outDir, 'documents');
  mkdirSync(documentsDir, { recursive: true });

  const documentPaths: string[] = [];
  const manifestDocs: Array<{
    documentId: string;
    path: string;
    source: string;
    sourceItemId: string;
    sha256: string;
  }> = [];

  for (const doc of options.build.documents) {
    const stem = safeFileStem(String(doc.id));
    const rel = `documents/${stem}.json`;
    const abs = join(options.outDir, rel);
    const body = canonicalStringify(doc) + '\n';
    writeFileSync(abs, body, 'utf8');
    documentPaths.push(abs);
    manifestDocs.push({
      documentId: String(doc.id),
      path: rel,
      source: String(doc.provenance.source),
      sourceItemId: String(doc.provenance.sourceItemId ?? ''),
      sha256: createHash('sha256').update(body).digest('hex'),
    });
  }

  const manifest = {
    schemaVersion: 1,
    corpusId: options.build.corpusId,
    createdAt: options.build.createdAt,
    unifiedSchemaVersion: options.build.schemaVersion,
    documentCount: manifestDocs.length,
    documents: manifestDocs.sort((a, b) =>
      a.documentId.localeCompare(b.documentId)
    ),
    sourceSummaries: options.build.sourceSummaries,
  };

  const manifestPath = join(options.outDir, 'manifest.json');
  writeFileSync(manifestPath, canonicalStringify(manifest) + '\n', 'utf8');

  const reportPath = join(options.outDir, 'unified-report.json');
  writeFileSync(reportPath, options.build.serializeReport(), 'utf8');

  return {
    outDir: options.outDir,
    documentsDir,
    documentPaths,
    manifestPath,
  };
}

export function loadCorpusDocumentsFromDir(
  documentsDir: string,
  documentPaths?: readonly string[]
): CorpusDocument[] {
  const paths =
    documentPaths ??
    readdirSync(documentsDir)
      .filter((f) => f.endsWith('.json'))
      .map((f) => join(documentsDir, f))
      .sort();

  return paths.map((p) => JSON.parse(readFileSync(p, 'utf8')) as CorpusDocument);
}
