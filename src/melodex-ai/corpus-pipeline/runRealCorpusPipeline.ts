import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { createUnifiedCorpusBuilder } from '../corpus-builder';
import { createKnowledgeRuntime } from '../knowledge';
import { canonicalStringify } from '../corpus-builder/runtime/serialize';
import { exportListeningPreviews } from './exportPreviews';
import {
  DEFAULT_PRODUCTION_THRESHOLDS,
  type RealCorpusPipelineOptions,
  type RealCorpusPipelineResult,
} from './types';
import {
  formatCorpusValidationMarkdown,
  validateCorpusDocuments,
} from './validateCorpus';
import { writeCorpusToDisk } from './writeCorpusToDisk';

/**
 * Production corpus pipeline:
 * import real MIDI → CorpusDocument → disk → validate → listening previews.
 *
 * Does not train. Densify / train only after validation.passed.
 */
export async function runRealCorpusPipeline(
  options: RealCorpusPipelineOptions
): Promise<RealCorpusPipelineResult> {
  const knowledge = createKnowledgeRuntime();
  const sources: {
    maestro?: { rootDir: string; importOptions?: { limit?: number } };
    pop909?: { rootDir: string; importOptions?: { limit?: number } };
    slakh2100?: { rootDir: string; importOptions?: { limit?: number } };
  } = {};

  if (options.sources.maestro) {
    sources.maestro = {
      rootDir: options.sources.maestro.rootDir,
      importOptions: {
        ...(typeof options.sources.maestro.limit === 'number'
          ? { limit: options.sources.maestro.limit }
          : {}),
      },
    };
  }
  if (options.sources.pop909) {
    sources.pop909 = {
      rootDir: options.sources.pop909.rootDir,
      importOptions: {
        ...(typeof options.sources.pop909.limit === 'number'
          ? { limit: options.sources.pop909.limit }
          : {}),
      },
    };
  }
  if (options.sources.slakh2100) {
    sources.slakh2100 = {
      rootDir: options.sources.slakh2100.rootDir,
      importOptions: {
        ...(typeof options.sources.slakh2100.limit === 'number'
          ? { limit: options.sources.slakh2100.limit }
          : {}),
      },
    };
  }

  if (Object.keys(sources).length === 0) {
    throw new Error(
      'At least one source is required (maestro / pop909 / slakh2100)'
    );
  }

  mkdirSync(options.outDir, { recursive: true });

  const builder = createUnifiedCorpusBuilder({
    corpusId: options.corpusId,
    createdAt: options.createdAt,
    knowledge,
    sources,
    runSourceAnalytics: options.runSourceAnalytics !== false,
  });

  const build = await builder.build();
  const write = writeCorpusToDisk({ outDir: options.outDir, build });

  const validation = validateCorpusDocuments({
    corpusId: options.corpusId,
    createdAt: options.createdAt,
    documents: build.documents,
    thresholds: options.thresholds ?? DEFAULT_PRODUCTION_THRESHOLDS,
  });

  const reportDir = join(options.outDir, 'report');
  mkdirSync(reportDir, { recursive: true });
  const validationPath = join(reportDir, 'validation.json');
  const reportPath = join(reportDir, 'REPORT.md');
  writeFileSync(validationPath, canonicalStringify(validation) + '\n', 'utf8');
  writeFileSync(reportPath, formatCorpusValidationMarkdown(validation), 'utf8');

  const previews = exportListeningPreviews({
    outDir: options.outDir,
    documents: build.documents,
    count: options.previewCount ?? 20,
  });

  return {
    build,
    write,
    validation,
    previews,
    reportPath,
    validationPath,
    documents: build.documents,
  };
}
