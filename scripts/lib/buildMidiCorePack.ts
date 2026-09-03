import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import JSZip from 'jszip';

import {
  MIDI_CORE_PACK_ID,
  parseMidiContentManifest,
  type MidiContentClipMeta,
  type MidiContentManifest
} from '../../src/common/midiContentPack';
import { noteEventsToMidiBytes } from '../../src/common/midiFileToNoteEvents';
import type { MidiNoteEvent } from '../../src/common/types';
import { generateMidiCoreV2Catalog } from './midiCoreV2/generate';
import { printBuildSummary, writeBuildReport } from './midiCoreV2/report';
import type { CatalogBuildStats } from './midiCoreV2/types';

type Draft = {
  meta: MidiContentClipMeta;
  notes: MidiNoteEvent[];
};

export interface WriteMidiCorePackOptions {
  limit?: number;
  fixture?: boolean;
}

export function generateMidiCoreDrafts(limit = 500, fixture = false): Draft[] {
  const { drafts } = generateMidiCoreV2Catalog({
    requestedCount: limit,
    fixture
  });
  return drafts;
}

export async function writeMidiCorePack(
  outDir: string,
  options?: WriteMidiCorePackOptions
): Promise<MidiContentManifest> {
  const fixture = options?.fixture ?? false;
  const requestedCount = options?.limit ?? (fixture ? 12 : 520);
  const { drafts, stats } = generateMidiCoreV2Catalog({ requestedCount, fixture });

  await mkdir(join(outDir, 'clips'), { recursive: true });
  for (const draft of drafts) {
    const abs = join(outDir, draft.meta.path);
    await mkdir(dirname(abs), { recursive: true });
    await writeFile(abs, noteEventsToMidiBytes(draft.notes, draft.meta.bpm, draft.meta.name));
  }

  const pending: MidiContentManifest = {
    schemaVersion: 1,
    packId: MIDI_CORE_PACK_ID,
    packVersion: 2,
    clipCount: drafts.length,
    sha256: 'pending',
    byteSize: 0,
    createdAt: new Date().toISOString(),
    changelog: 'MIDI core v2 catalog with source/transform pipeline and normalized dedupe',
    clips: drafts.map((draft) => draft.meta)
  };

  const zip = new JSZip();
  zip.file('manifest.json', JSON.stringify(pending, null, 2));
  for (const draft of drafts) {
    zip.file(draft.meta.path, noteEventsToMidiBytes(draft.notes, draft.meta.bpm, draft.meta.name));
  }
  const zipBytes = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  const sha256 = createHash('sha256').update(zipBytes).digest('hex');
  const manifest: MidiContentManifest = {
    ...pending,
    sha256,
    byteSize: zipBytes.byteLength
  };
  parseMidiContentManifest(manifest);
  await writeFile(join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  await writeFile(join(outDir, 'pack.zip'), zipBytes);
  await writeFile(join(outDir, 'pack.sha256'), `${sha256}\n`);
  await writeBuildReport(outDir, stats as CatalogBuildStats);
  printBuildSummary(stats);
  return manifest;
}
