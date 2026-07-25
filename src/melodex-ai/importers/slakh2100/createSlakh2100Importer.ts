import { existsSync, readFileSync } from 'node:fs';

import type {
  DatasetImporter,
  DatasetImportOptions,
  DatasetImportProgress,
  DatasetImportReport,
  DatasetImportSkip,
} from '../../datasets';
import {
  createKnowledgeRuntime,
  type KnowledgeRegistry,
} from '../../knowledge';
import { NormalizationProfileId } from '../../normalization';
import { runImportPipeline, type ParsedImportCandidate } from '../shared';
import { buildSlakhCorpusDocument } from './buildCorpus';
import {
  discoverSlakh2100Dataset,
  filterSlakhProjects,
} from './discovery';
import {
  createSlakh2100Manifest,
  SLAKH2100_DATASET_ID,
  SLAKH2100_MANIFEST_VERSION,
} from './manifest';
import { parseSlakhMetadataYaml } from './parseMetadata';

export interface CreateSlakh2100ImporterOptions {
  /**
   * Local Slakh2100 root (`train/`/`validation/`/`test/` or flat `TrackXXXXX/`).
   */
  rootDir?: string;
  knowledge?: KnowledgeRegistry;
  onProgress?: (progress: DatasetImportProgress) => void;
}

function documentIdFor(trackId: string): string {
  return `doc.slakh2100.${trackId.toLowerCase()}`;
}

/**
 * Slakh2100 multi-track importer: discover → per-stem MIDI → validate → normalize → analyze.
 */
export function createSlakh2100Importer(
  bind: CreateSlakh2100ImporterOptions = {}
): DatasetImporter {
  const knowledge = bind.knowledge ?? createKnowledgeRuntime();

  return {
    datasetId: SLAKH2100_DATASET_ID,
    supportedManifestVersions: [SLAKH2100_MANIFEST_VERSION, '1.0.0'],

    getManifest() {
      return createSlakh2100Manifest(SLAKH2100_MANIFEST_VERSION);
    },

    async probe(options: DatasetImportOptions = {}): Promise<DatasetImportProgress> {
      const rootDir = options.workdirUri ?? bind.rootDir;
      if (!rootDir) {
        return {
          datasetId: SLAKH2100_DATASET_ID,
          phase: 'error',
          message: 'Slakh2100 rootDir / workdirUri is required',
        };
      }
      const discovery = discoverSlakh2100Dataset({ rootDir });
      bind.onProgress?.({
        datasetId: SLAKH2100_DATASET_ID,
        phase: 'discover',
        message: `Found ${discovery.projects.length} projects`,
      });
      return {
        datasetId: SLAKH2100_DATASET_ID,
        phase: 'done',
        fraction: 1,
        message: `probe ok: version=${discovery.datasetVersion}, projects=${discovery.projects.length}`,
      };
    },

    async import(options: DatasetImportOptions = {}): Promise<DatasetImportReport> {
      const startedAtMs = Date.now();
      const rootDir = options.workdirUri ?? bind.rootDir;
      if (!rootDir) {
        throw new Error(
          'Slakh2100 import requires rootDir (createSlakh2100Importer({ rootDir }) or import({ workdirUri }))'
        );
      }

      bind.onProgress?.({
        datasetId: SLAKH2100_DATASET_ID,
        phase: 'discover',
        message: `Discovering Slakh2100 at ${rootDir}`,
      });

      const discovery = discoverSlakh2100Dataset({ rootDir });
      const projects = filterSlakhProjects(discovery.projects, {
        ...(options.splits ? { splits: options.splits } : {}),
        ...(options.limit !== undefined ? { limit: options.limit } : {}),
      });

      const skipped: DatasetImportSkip[] = [];
      const candidates: ParsedImportCandidate[] = [];
      const warnings: string[] = [];

      for (let i = 0; i < projects.length; i++) {
        const project = projects[i]!;
        const fraction = projects.length === 0 ? 1 : (i + 1) / projects.length;

        bind.onProgress?.({
          datasetId: SLAKH2100_DATASET_ID,
          phase: 'parse',
          fraction,
          message: `Parsing ${project.trackId}`,
        });

        if (!existsSync(project.metadataPath)) {
          skipped.push({
            sourceItemId: project.trackId,
            reason: 'metadata_missing',
            path: project.metadataPath,
          });
          continue;
        }

        try {
          const metaText = readFileSync(project.metadataPath, 'utf8');
          const metadata = parseSlakhMetadataYaml(metaText);

          const document = buildSlakhCorpusDocument({
            knowledge,
            paths: project,
            metadata,
            documentId: documentIdFor(project.trackId),
            corpusMetadata: {
              title: project.trackId,
              description: `Slakh2100 ${project.trackId} (UUID ${metadata.uuid})`,
              tags: [
                'slakh2100',
                project.split,
                project.trackId,
                `stems:${metadata.stems.length}`,
              ],
            },
            provenance: {
              source: 'dataset.slakh2100',
              sourceItemId: project.trackId,
              license: {
                spdxOrLabel: 'Research / see Slakh authors',
                uri: 'http://www.slakh.com/',
              },
              attribution: {
                name: 'Slakh2100',
                notice: metadata.uuid,
              },
              transformHistory: [
                {
                  step: 'import.slakh2100.multi_track',
                  params: {
                    trackId: project.trackId,
                    split: project.split,
                    uuid: metadata.uuid,
                    stemCount: metadata.stems.length,
                  },
                },
              ],
            },
          });

          candidates.push({
            sourceItemId: project.trackId,
            path: project.projectDir,
            document,
          });
        } catch (err) {
          skipped.push({
            sourceItemId: project.trackId,
            reason: `parse_error: ${err instanceof Error ? err.message : String(err)}`,
            path: project.projectDir,
          });
        }
      }

      bind.onProgress?.({
        datasetId: SLAKH2100_DATASET_ID,
        phase: 'validate',
        message: `Validating ${candidates.length} documents`,
      });

      const report = runImportPipeline({
        datasetId: SLAKH2100_DATASET_ID,
        datasetVersion: discovery.datasetVersion || SLAKH2100_MANIFEST_VERSION,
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
        datasetId: SLAKH2100_DATASET_ID,
        phase: 'done',
        fraction: 1,
        message: `Imported ${report.imported.length}, skipped ${report.skipped.length}, failures ${report.validationFailures.length}`,
      });

      return report;
    },
  };
}
