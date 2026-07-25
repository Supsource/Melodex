#!/usr/bin/env node
/**
 * CLI: build real (or smoke) music corpus → CorpusDocument disk tree.
 *
 * Usage:
 *   npx vite-node scripts/build-real-corpus.ts --smoke --out training/outputs/corpus/smoke
 *   npx vite-node scripts/build-real-corpus.ts --pop909 /data/POP909 --out training/outputs/corpus/real
 */
import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import {
  DEFAULT_PRODUCTION_THRESHOLDS,
  SMOKE_THRESHOLDS,
  runRealCorpusPipeline,
} from '../src/melodex-ai/corpus-pipeline';
import { writeSyntheticMaestroFixture } from '../src/melodex-ai/importers/maestro';
import { writeSyntheticPop909Fixture } from '../src/melodex-ai/importers/pop909';
import { writeSyntheticSlakh2100Fixture } from '../src/melodex-ai/importers/slakh2100';

function argValue(args: string[], name: string): string | undefined {
  const i = args.indexOf(name);
  if (i < 0 || i + 1 >= args.length) return undefined;
  return args[i + 1];
}

function hasFlag(args: string[], name: string): boolean {
  return args.includes(name);
}

function printHelp(): void {
  console.log(`Real Music Corpus Pipeline (no training)

Options:
  --pop909 <dir>       POP909 dataset root
  --maestro <dir>      MAESTRO dataset root
  --slakh <dir>        Slakh2100 dataset root
  --out <dir>          Output directory (required)
  --corpus-id <id>     Default: corpus.unified.v1
  --created-at <iso>   Fixed timestamp for reproducibility
  --limit <n>          Per-source import limit
  --preview-count <n>  MIDI listening previews (default 20)
  --min-songs <n>      Validation threshold (default 50; smoke uses 1)
  --smoke              Build from synthetic fixtures (CI / wiring check)
  --help               Show this help

Exit 0 only when validation.passed is true.
`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (hasFlag(args, '--help') || hasFlag(args, '-h')) {
    printHelp();
    process.exit(0);
  }

  const outDirRaw = argValue(args, '--out');
  if (!outDirRaw) {
    console.error('Error: --out <dir> is required');
    printHelp();
    process.exit(2);
  }
  const outDir = resolve(outDirRaw);
  const smoke = hasFlag(args, '--smoke');
  const limitRaw = argValue(args, '--limit');
  const limit = limitRaw ? Number(limitRaw) : undefined;
  const previewCount = Number(argValue(args, '--preview-count') ?? '20');
  const minSongsRaw = argValue(args, '--min-songs');
  const corpusId = argValue(args, '--corpus-id') ?? 'corpus.unified.v1';
  const createdAt =
    argValue(args, '--created-at') ?? '2026-07-25T00:00:00.000Z';

  const tempDirs: string[] = [];
  const cleanup = (): void => {
    for (const d of tempDirs) {
      rmSync(d, { recursive: true, force: true });
    }
  };

  try {
    let sources: {
      maestro?: { rootDir: string; limit?: number };
      pop909?: { rootDir: string; limit?: number };
      slakh2100?: { rootDir: string; limit?: number };
    } = {};

    if (smoke) {
      const maestro = mkdtempSync(join(tmpdir(), 'corpus-maestro-'));
      const pop909 = mkdtempSync(join(tmpdir(), 'corpus-pop909-'));
      const slakh = mkdtempSync(join(tmpdir(), 'corpus-slakh-'));
      tempDirs.push(maestro, pop909, slakh);
      writeSyntheticMaestroFixture({ rootDir: maestro });
      writeSyntheticPop909Fixture({ rootDir: pop909 });
      writeSyntheticSlakh2100Fixture({ rootDir: slakh });
      sources = {
        maestro: { rootDir: maestro, limit: limit ?? 2 },
        pop909: { rootDir: pop909, limit: limit ?? 2 },
        slakh2100: { rootDir: slakh, limit: limit ?? 2 },
      };
    } else {
      const pop909 = argValue(args, '--pop909');
      const maestro = argValue(args, '--maestro');
      const slakh = argValue(args, '--slakh');
      if (!pop909 && !maestro && !slakh) {
        console.error(
          'Error: provide --smoke or at least one of --pop909 / --maestro / --slakh'
        );
        process.exit(2);
      }
      const resolveExistingRoot = (label: string, raw: string): string => {
        const root = resolve(raw);
        if (raw.includes('/path/to/')) {
          console.error(
            `Error: ${label} path looks like a placeholder (${raw}).\n` +
              `Replace it with the real directory where you downloaded the dataset.`
          );
          process.exit(2);
        }
        if (!existsSync(root) || !statSync(root).isDirectory()) {
          console.error(
            `Error: ${label} root not found or not a directory:\n  ${root}\n` +
              `Download the dataset first, then pass that folder path.`
          );
          process.exit(2);
        }
        return root;
      };

      if (pop909) {
        sources.pop909 = {
          rootDir: resolveExistingRoot('POP909', pop909),
          ...(typeof limit === 'number' ? { limit } : {}),
        };
      }
      if (maestro) {
        sources.maestro = {
          rootDir: resolveExistingRoot('MAESTRO', maestro),
          ...(typeof limit === 'number' ? { limit } : {}),
        };
      }
      if (slakh) {
        sources.slakh2100 = {
          rootDir: resolveExistingRoot('Slakh2100', slakh),
          ...(typeof limit === 'number' ? { limit } : {}),
        };
      }
    }

    const thresholds = {
      ...(smoke ? SMOKE_THRESHOLDS : DEFAULT_PRODUCTION_THRESHOLDS),
      ...(minSongsRaw
        ? { minSongs: Number(minSongsRaw) }
        : {}),
    };

    console.log(`Building corpus → ${outDir}`);
    console.log(`sources: ${Object.keys(sources).join(', ')}`);
    console.log(`smoke=${smoke} corpusId=${corpusId}`);

    const result = await runRealCorpusPipeline({
      corpusId,
      createdAt,
      outDir,
      sources,
      thresholds,
      previewCount,
    });

    console.log(
      `documents=${result.documents.length} unique=${result.validation.uniqueSongs}`
    );
    console.log(`report: ${result.reportPath}`);
    console.log(`validation: ${result.validationPath}`);
    console.log(`previews: ${result.previews.midiPaths.length} MIDI files`);
    console.log(`passed=${result.validation.passed}`);
    if (!result.validation.passed) {
      console.error('Failures:');
      for (const f of result.validation.failures) {
        console.error(`  - ${f}`);
      }
      process.exit(1);
    }
  } finally {
    cleanup();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
