#!/usr/bin/env node
/**
 * Re-validate an existing corpus directory (documents/*.json).
 *
 * Usage:
 *   npx vite-node scripts/validate-corpus.ts --corpus-dir training/outputs/corpus/real
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

import {
  DEFAULT_PRODUCTION_THRESHOLDS,
  SMOKE_THRESHOLDS,
  formatCorpusValidationMarkdown,
  loadCorpusDocumentsFromDir,
  validateCorpusDocuments,
} from '../src/melodex-ai/corpus-pipeline';
import { canonicalStringify } from '../src/melodex-ai/corpus-builder/runtime/serialize';

function argValue(args: string[], name: string): string | undefined {
  const i = args.indexOf(name);
  if (i < 0 || i + 1 >= args.length) return undefined;
  return args[i + 1];
}

function hasFlag(args: string[], name: string): boolean {
  return args.includes(name);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const corpusDirRaw = argValue(args, '--corpus-dir');
  if (!corpusDirRaw) {
    console.error('Usage: --corpus-dir <path> [--smoke] [--min-songs N]');
    process.exit(2);
  }
  const corpusDir = resolve(corpusDirRaw);
  const documentsDir = join(corpusDir, 'documents');
  if (!existsSync(documentsDir)) {
    console.error(`Missing documents/ under ${corpusDir}`);
    process.exit(2);
  }

  const manifestPath = join(corpusDir, 'manifest.json');
  let corpusId = 'corpus.unknown';
  let createdAt = '1970-01-01T00:00:00.000Z';
  if (existsSync(manifestPath)) {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
      corpusId?: string;
      createdAt?: string;
    };
    corpusId = manifest.corpusId ?? corpusId;
    createdAt = manifest.createdAt ?? createdAt;
  }

  const documents = loadCorpusDocumentsFromDir(documentsDir);
  const smoke = hasFlag(args, '--smoke');
  const minSongsRaw = argValue(args, '--min-songs');
  const thresholds = {
    ...(smoke ? SMOKE_THRESHOLDS : DEFAULT_PRODUCTION_THRESHOLDS),
    ...(minSongsRaw ? { minSongs: Number(minSongsRaw) } : {}),
  };

  const validation = validateCorpusDocuments({
    corpusId,
    createdAt,
    documents,
    thresholds,
  });

  const reportDir = join(corpusDir, 'report');
  mkdirSync(reportDir, { recursive: true });
  const validationPath = join(reportDir, 'validation.json');
  const reportPath = join(reportDir, 'REPORT.md');
  writeFileSync(validationPath, canonicalStringify(validation) + '\n', 'utf8');
  writeFileSync(reportPath, formatCorpusValidationMarkdown(validation), 'utf8');

  console.log(`unique=${validation.uniqueSongs} passed=${validation.passed}`);
  console.log(`report: ${reportPath}`);
  if (!validation.passed) {
    for (const f of validation.failures) console.error(`  - ${f}`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
