import { MIDI_LIBRARY_CATEGORIES } from '../../../src/common/midiContentPack';
import { midiPatterns } from '../../../src/music/midiPatterns';
import { CATEGORY_ALLOCATION, type CatalogBuildStats } from './types';

const MIN_UNIQUE_RATIO = 0.95;
const MIN_CATALOG_SIZE = 1520;

export class MidiCoreQualityGateError extends Error {
  readonly stats: CatalogBuildStats;

  constructor(message: string, stats: CatalogBuildStats) {
    super(message);
    this.name = 'MidiCoreQualityGateError';
    this.stats = stats;
  }
}

export function runQualityGate(stats: CatalogBuildStats, fixture = false, clipIds: string[] = []): CatalogBuildStats {
  const failures: string[] = [];

  if (!fixture) {
    if (stats.finalCount < MIN_CATALOG_SIZE) {
      failures.push(`finalCount ${stats.finalCount} is below minimum ${MIN_CATALOG_SIZE}`);
    }
    if (stats.quality.uniqueRatio < MIN_UNIQUE_RATIO) {
      failures.push(
        `uniqueRatio ${stats.quality.uniqueRatio.toFixed(4)} is below defensive gate ${MIN_UNIQUE_RATIO}`
      );
    }
    if (stats.uniqueNormalizedSignatures !== stats.finalCount) {
      failures.push(
        `BUG: expected 100% normalized uniqueness but got ${stats.uniqueNormalizedSignatures}/${stats.finalCount}`
      );
    }
  }

  if (stats.quality.fillCount > 0) {
    failures.push(`fillCount must be zero, found ${stats.quality.fillCount}`);
  }

  const invalidBars = Object.entries(stats.byBarLength).filter(([bars]) => !['2', '4', '8'].includes(bars));
  if (invalidBars.length > 0) {
    failures.push(`invalid bar lengths present: ${invalidBars.map(([bars, count]) => `${bars}:${count}`).join(', ')}`);
  }

  if (!fixture) {
    for (const category of MIDI_LIBRARY_CATEGORIES) {
      const count = stats.byCategory[category] ?? 0;
      const min = CATEGORY_ALLOCATION[category].min;
      if (count < min) {
        failures.push(`category ${category} count ${count} is below minimum ${min}`);
      }
    }

    const authoredIds = midiPatterns.map((pattern) => pattern.id);
    const missing = authoredIds.filter((id) => !clipIds.includes(id));
    if (missing.length > 0) {
      failures.push(`missing authored patterns: ${missing.join(', ')}`);
    }
  }

  stats.quality.failures = failures;
  stats.failures = failures;
  stats.quality.gatePassed = failures.length === 0;
  return stats;
}

export function assertQualityGate(stats: CatalogBuildStats, fixture = false, clipIds: string[] = []): void {
  const gated = runQualityGate(stats, fixture, clipIds);
  if (!gated.quality.gatePassed) {
    throw new MidiCoreQualityGateError(`MIDI core v2 quality gate failed:\n- ${gated.failures.join('\n- ')}`, gated);
  }
}
