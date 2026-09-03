import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { CatalogBuildStats } from './types';

export function formatBuildReport(stats: CatalogBuildStats): string {
  return JSON.stringify(stats, null, 2);
}

export async function writeBuildReport(outDir: string, stats: CatalogBuildStats): Promise<void> {
  await writeFile(join(outDir, 'build-report.json'), `${formatBuildReport(stats)}\n`, 'utf8');
}

export function printBuildSummary(stats: CatalogBuildStats): void {
  console.log(`MIDI core v2 build summary`);
  console.log(`  finalCount: ${stats.finalCount}`);
  console.log(`  uniqueNormalizedSignatures: ${stats.uniqueNormalizedSignatures}`);
  console.log(`  uniqueRatio: ${stats.quality.uniqueRatio.toFixed(4)}`);
  console.log(`  fillCount: ${stats.quality.fillCount}`);
  console.log(`  duplicateClusters: ${stats.quality.duplicateClusters.length}`);
  console.log(`  metadataOnlyDuplicateCount: ${stats.quality.metadataOnlyDuplicateCount}`);
  console.log(`  rejectedDuplicates: ${stats.rejectedDuplicates}`);
  console.log(`  rejectedLowQuality: ${stats.rejectedLowQuality}`);
  console.log(`  byCategory:`, stats.byCategory);
  console.log(`  byCategoryUnique:`, stats.byCategoryUnique);
  console.log(`  bySourceFamily:`, stats.bySourceFamily);
  console.log(`  byBarLength:`, stats.byBarLength);
  console.log(`  quality gate: ${stats.quality.gatePassed ? 'PASSED' : 'FAILED'}`);
  if (stats.failures.length > 0) {
    console.log(`  failures:`);
    for (const failure of stats.failures) {
      console.log(`    - ${failure}`);
    }
  }
}
