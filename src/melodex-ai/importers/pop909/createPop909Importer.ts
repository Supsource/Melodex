import { existsSync, readFileSync } from 'node:fs';

import { Midi } from '@tonejs/midi';

import type {
  DatasetImporter,
  DatasetImportOptions,
  DatasetImportProgress,
  DatasetImportReport,
  DatasetImportSkip,
} from '../../datasets';
import {
  asGenreId,
  createKnowledgeRuntime,
  type KnowledgeRegistry,
} from '../../knowledge';
import { NormalizationProfileId } from '../../normalization';
import {
  KNOWN_PIANO_GRAND_ID,
  midiToCorpusDocument,
  runImportPipeline,
  type ParsedImportCandidate,
} from '../shared';
import {
  assignPop909Split,
  discoverPop909Dataset,
  filterPop909Songs,
} from './discovery';
import { enrichPop909Document } from './enrichDocument';
import {
  createPop909Manifest,
  POP909_DATASET_ID,
  POP909_MANIFEST_VERSION,
} from './manifest';
import type { Pop909IndexRow } from './types';

export interface CreatePop909ImporterOptions {
  /**
   * Local POP909 dataset root (directory with index.xlsx and ### song folders,
   * or a parent containing `POP909/`).
   */
  rootDir?: string;
  knowledge?: KnowledgeRegistry;
  indexFileName?: string;
  /** Prefer chord_midi/beat_midi over audio-aligned files (default true). */
  preferMidiAnnotations?: boolean;
  onProgress?: (progress: DatasetImportProgress) => void;
}

function documentIdFor(songId: string): string {
  return `doc.pop909.${songId}`;
}

/**
 * POP909 importer: discover → MIDI + annotations → validate → normalize → analyze.
 */
export function createPop909Importer(
  bind: CreatePop909ImporterOptions = {}
): DatasetImporter {
  const knowledge = bind.knowledge ?? createKnowledgeRuntime();
  const pop = knowledge.getGenre(asGenreId('genre.pop'));

  return {
    datasetId: POP909_DATASET_ID,
    supportedManifestVersions: [POP909_MANIFEST_VERSION],

    getManifest() {
      return createPop909Manifest(POP909_MANIFEST_VERSION);
    },

    async probe(options: DatasetImportOptions = {}): Promise<DatasetImportProgress> {
      const rootDir = options.workdirUri ?? bind.rootDir;
      if (!rootDir) {
        return {
          datasetId: POP909_DATASET_ID,
          phase: 'error',
          message: 'POP909 rootDir / workdirUri is required',
        };
      }
      const discovery = await discoverPop909Dataset({
        rootDir,
        ...(bind.indexFileName ? { indexFileName: bind.indexFileName } : {}),
      });
      bind.onProgress?.({
        datasetId: POP909_DATASET_ID,
        phase: 'discover',
        message: `Found ${discovery.songs.length} songs`,
      });
      return {
        datasetId: POP909_DATASET_ID,
        phase: 'done',
        fraction: 1,
        message: `probe ok: version=${discovery.datasetVersion}, songs=${discovery.songs.length}`,
      };
    },

    async import(options: DatasetImportOptions = {}): Promise<DatasetImportReport> {
      const startedAtMs = Date.now();
      const rootDir = options.workdirUri ?? bind.rootDir;
      if (!rootDir) {
        throw new Error(
          'POP909 import requires rootDir (createPop909Importer({ rootDir }) or import({ workdirUri }))'
        );
      }

      bind.onProgress?.({
        datasetId: POP909_DATASET_ID,
        phase: 'discover',
        message: `Discovering POP909 at ${rootDir}`,
      });

      const discovery = await discoverPop909Dataset({
        rootDir,
        ...(bind.indexFileName ? { indexFileName: bind.indexFileName } : {}),
      });

      const rowsById = new Map<string, Pop909IndexRow>(
        discovery.rows.map((r) => [r.songId, r])
      );

      const songs = filterPop909Songs(discovery.songs, rowsById, {
        ...(options.splits ? { splits: options.splits } : {}),
        ...(options.limit !== undefined ? { limit: options.limit } : {}),
      });

      const skipped: DatasetImportSkip[] = [];
      const candidates: ParsedImportCandidate[] = [];
      const warnings: string[] = [];

      for (let i = 0; i < songs.length; i++) {
        const song = songs[i]!;
        const row = rowsById.get(song.songId) ?? {
          songId: song.songId,
          name: song.songId,
          artist: '',
          modifyTimes: 0,
          numBeatsPerMeasure: 4,
          numQuaversPerBeat: 2,
        };
        const fraction = songs.length === 0 ? 1 : (i + 1) / songs.length;
        const split = assignPop909Split(song.songId);

        bind.onProgress?.({
          datasetId: POP909_DATASET_ID,
          phase: 'parse',
          fraction,
          message: `Parsing ${song.songId}`,
        });

        if (!existsSync(song.midiPath)) {
          skipped.push({
            sourceItemId: song.songId,
            reason: 'midi_file_missing',
            path: song.midiPath,
          });
          continue;
        }

        try {
          const bytes = readFileSync(song.midiPath);
          const midi = new Midi(bytes);
          let document = midiToCorpusDocument(midi, {
            knowledge,
            documentId: documentIdFor(song.songId),
            fallbackInstrumentId: KNOWN_PIANO_GRAND_ID,
            metadata: {
              title: row.name || song.songId,
              description: row.artist
                ? `${row.artist} — POP909 ${song.songId}`
                : `POP909 ${song.songId}`,
              ...(pop ? { genreIds: [pop.id] } : {}),
              tags: ['pop909', split, song.songId],
            },
            provenance: {
              source: 'dataset.pop909',
              sourceItemId: song.songId,
              license: {
                spdxOrLabel: 'Research / see POP909 authors',
                uri: 'https://github.com/music-x-lab/POP909-Dataset',
              },
              attribution: {
                name: row.artist || 'POP909',
                notice: row.name,
              },
              transformHistory: [
                {
                  step: 'import.pop909.midi',
                  params: {
                    songId: song.songId,
                    split,
                    midiFile: song.midiPath.split(/[/\\]/).pop(),
                  },
                },
                {
                  step: 'import.pop909.annotations',
                  params: {
                    preferMidiAnnotations: bind.preferMidiAnnotations !== false,
                  },
                },
              ],
            },
          });

          document = enrichPop909Document(document, {
            knowledge,
            midi,
            paths: song,
            indexRow: row,
            preferMidiAnnotations: bind.preferMidiAnnotations !== false,
          });

          candidates.push({
            sourceItemId: song.songId,
            path: song.midiPath,
            document,
          });
        } catch (err) {
          skipped.push({
            sourceItemId: song.songId,
            reason: `parse_error: ${err instanceof Error ? err.message : String(err)}`,
            path: song.midiPath,
          });
        }
      }

      bind.onProgress?.({
        datasetId: POP909_DATASET_ID,
        phase: 'validate',
        message: `Validating ${candidates.length} documents`,
      });

      const report = runImportPipeline({
        datasetId: POP909_DATASET_ID,
        datasetVersion: discovery.datasetVersion || POP909_MANIFEST_VERSION,
        knowledge,
        candidates,
        skipped,
        normalizationProfile: NormalizationProfileId.Training,
        runNormalization: options.runNormalization !== false,
        runAnalytics: options.runAnalytics !== false,
        warnings,
        startedAtMs,
      });

      bind.onProgress?.({
        datasetId: POP909_DATASET_ID,
        phase: 'done',
        fraction: 1,
        message: `Imported ${report.imported.length}, skipped ${report.skipped.length}, failures ${report.validationFailures.length}`,
      });

      return report;
    },
  };
}
