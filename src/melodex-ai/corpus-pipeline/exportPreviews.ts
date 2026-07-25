import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { CorpusDocument } from '../corpus/document/types';
import { createKnowledgeRuntime } from '../knowledge';
import { canonicalStringify } from '../corpus-builder/runtime/serialize';
import { corpusDocumentToMidiBytes } from './corpusToMidi';
import type { PreviewExportResult } from './types';

function safeFileStem(documentId: string): string {
  return documentId.replace(/[^a-zA-Z0-9._-]+/g, '_');
}

/**
 * Write MIDI previews for manual listening (subset of corpus documents).
 */
export function exportListeningPreviews(options: {
  readonly outDir: string;
  readonly documents: readonly CorpusDocument[];
  /** How many documents to export (default 20). */
  readonly count?: number;
}): PreviewExportResult {
  const previewDir = join(options.outDir, 'previews');
  mkdirSync(previewDir, { recursive: true });
  const knowledge = createKnowledgeRuntime();
  const count = Math.max(0, options.count ?? 20);

  const selected = [...options.documents]
    .sort((a, b) => String(a.id).localeCompare(String(b.id)))
    .slice(0, count);

  const midiPaths: string[] = [];
  const index: Array<{
    documentId: string;
    title: string;
    source: string;
    midiPath: string;
    noteCount: number;
    trackCount: number;
  }> = [];

  for (const doc of selected) {
    const stem = safeFileStem(String(doc.id));
    const rel = `previews/${stem}.mid`;
    const abs = join(options.outDir, rel);
    const bytes = corpusDocumentToMidiBytes(doc, knowledge);
    writeFileSync(abs, Buffer.from(bytes));
    midiPaths.push(abs);

    let noteCount = 0;
    for (const clip of doc.clips) {
      if (clip.content.kind === 'midi' || clip.content.kind === 'hybrid') {
        noteCount += clip.content.notes.length;
      }
    }

    index.push({
      documentId: String(doc.id),
      title: String(doc.metadata.title ?? doc.id),
      source: String(doc.provenance.source),
      midiPath: rel,
      noteCount,
      trackCount: doc.tracks.length,
    });
  }

  const indexPath = join(previewDir, 'index.json');
  writeFileSync(
    indexPath,
    canonicalStringify({
      count: index.length,
      previews: index,
    }) + '\n',
    'utf8'
  );

  return { previewDir, midiPaths, indexPath };
}
