import { existsSync, readFileSync } from 'node:fs';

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
  parseMidiBytesToCorpus,
  runImportPipeline,
  type ParsedImportCandidate,
} from '../shared';
import {
  discoverMaestroDataset,
  filterMaestroRows,
  resolveMaestroMidiPath,
} from './discovery';
import {
  createMaestroManifest,
  MAESTRO_DATASET_ID,
  MAESTRO_MANIFEST_VERSION,
} from './manifest';
import type { MaestroMetadataRow } from './types';

export interface CreateMaestroImporterOptions {
  /**
   * Local MAESTRO dataset root (directory containing maestro-v*.csv and MIDI files).
   * Can be overridden per-import via `options.workdirUri`.
   */
  rootDir?: string;
  /** Knowledge registry (defaults to createKnowledgeRuntime()). */
  knowledge?: KnowledgeRegistry;
  /** Optional metadata CSV filename override. */
  metadataCsvName?: string;
  /** Progress callback. */
  onProgress?: (progress: DatasetImportProgress) => void;
}

function sourceItemId(row: MaestroMetadataRow): string {
  return row.midiFilename.replace(/\\/g, '/');
}

function documentIdFor(row: MaestroMetadataRow): string {
  const safe = sourceItemId(row)
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `doc.maestro.${safe}`;
}

/**
 * Reference MAESTRO importer: discover → parse MIDI → validate → normalize → analyze.
 */
export function createMaestroImporter(
  bind: CreateMaestroImporterOptions = {}
): DatasetImporter {
  const knowledge = bind.knowledge ?? createKnowledgeRuntime();
  const classical = knowledge.getGenre(asGenreId('genre.classical'));

  return {
    datasetId: MAESTRO_DATASET_ID,
    supportedManifestVersions: [MAESTRO_MANIFEST_VERSION, '2.0.0', '1.0.0'],

    getManifest() {
      return createMaestroManifest(MAESTRO_MANIFEST_VERSION);
    },

    async probe(options: DatasetImportOptions = {}): Promise<DatasetImportProgress> {
      const rootDir = options.workdirUri ?? bind.rootDir;
      if (!rootDir) {
        return {
          datasetId: MAESTRO_DATASET_ID,
          phase: 'error',
          message: 'MAESTRO rootDir / workdirUri is required',
        };
      }
      const discovery = discoverMaestroDataset({
        rootDir,
        ...(bind.metadataCsvName ? { metadataCsvName: bind.metadataCsvName } : {}),
      });
      bind.onProgress?.({
        datasetId: MAESTRO_DATASET_ID,
        phase: 'discover',
        message: `Found ${discovery.rows.length} metadata rows`,
      });
      return {
        datasetId: MAESTRO_DATASET_ID,
        phase: 'done',
        fraction: 1,
        message: `probe ok: version=${discovery.datasetVersion}, rows=${discovery.rows.length}`,
      };
    },

    async import(options: DatasetImportOptions = {}): Promise<DatasetImportReport> {
      const startedAtMs = Date.now();
      const rootDir = options.workdirUri ?? bind.rootDir;
      if (!rootDir) {
        throw new Error(
          'MAESTRO import requires rootDir (createMaestroImporter({ rootDir }) or import({ workdirUri }))'
        );
      }

      bind.onProgress?.({
        datasetId: MAESTRO_DATASET_ID,
        phase: 'discover',
        message: `Discovering MAESTRO at ${rootDir}`,
      });

      const discovery = discoverMaestroDataset({
        rootDir,
        ...(bind.metadataCsvName ? { metadataCsvName: bind.metadataCsvName } : {}),
      });

      const rows = filterMaestroRows(discovery.rows, {
        ...(options.splits ? { splits: options.splits } : {}),
        ...(options.limit !== undefined ? { limit: options.limit } : {}),
      });

      const skipped: DatasetImportSkip[] = [];
      const candidates: ParsedImportCandidate[] = [];
      const warnings: string[] = [];

      for (let i = 0; i < rows.length; i++) {
        const row = rows[i]!;
        const midiPath = resolveMaestroMidiPath(discovery.rootDir, row.midiFilename);
        const fraction = rows.length === 0 ? 1 : (i + 1) / rows.length;

        bind.onProgress?.({
          datasetId: MAESTRO_DATASET_ID,
          phase: 'parse',
          fraction,
          message: `Parsing ${row.midiFilename}`,
        });

        if (!existsSync(midiPath)) {
          skipped.push({
            sourceItemId: sourceItemId(row),
            reason: 'midi_file_missing',
            path: midiPath,
          });
          continue;
        }

        try {
          const bytes = readFileSync(midiPath);
          const document = parseMidiBytesToCorpus(bytes, {
            knowledge,
            documentId: documentIdFor(row),
            fallbackInstrumentId: KNOWN_PIANO_GRAND_ID,
            metadata: {
              title: row.canonicalTitle || row.midiFilename,
              description: `${row.canonicalComposer} (${row.year})`,
              ...(classical
                ? { genreIds: [classical.id] }
                : {}),
              tags: ['maestro', row.split, String(row.year)],
            },
            provenance: {
              source: 'dataset.maestro',
              sourceItemId: sourceItemId(row),
              license: {
                spdxOrLabel: 'CC-BY-NC-SA-4.0',
                uri: 'https://magenta.withgoogle.com/datasets/maestro',
              },
              attribution: {
                name: row.canonicalComposer,
                notice: row.canonicalTitle,
              },
              transformHistory: [
                {
                  step: 'import.maestro.midi',
                  params: {
                    midiFilename: row.midiFilename,
                    split: row.split,
                    year: row.year,
                  },
                },
              ],
            },
          });

          candidates.push({
            sourceItemId: sourceItemId(row),
            path: midiPath,
            document,
          });
        } catch (err) {
          skipped.push({
            sourceItemId: sourceItemId(row),
            reason: `parse_error: ${err instanceof Error ? err.message : String(err)}`,
            path: midiPath,
          });
        }
      }

      bind.onProgress?.({
        datasetId: MAESTRO_DATASET_ID,
        phase: 'validate',
        message: `Validating ${candidates.length} documents`,
      });

      const report = runImportPipeline({
        datasetId: MAESTRO_DATASET_ID,
        datasetVersion: discovery.datasetVersion || MAESTRO_MANIFEST_VERSION,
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
        datasetId: MAESTRO_DATASET_ID,
        phase: 'done',
        fraction: 1,
        message: `Imported ${report.imported.length}, skipped ${report.skipped.length}, failures ${report.validationFailures.length}`,
      });

      return report;
    },
  };
}
