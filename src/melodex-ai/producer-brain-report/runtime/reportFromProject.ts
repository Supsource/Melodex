import type { JsonValue, MusicProject } from '../../../common/types';
import type { ProducerBrainReport } from '../types';
import { buildProducerBrainReport } from './buildProducerBrainReport';
import { resolveProducerBrainSource } from './resolveProducerBrainSource';

function asReport(raw: unknown): ProducerBrainReport | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (o.version !== 1) return null;
  return raw as ProducerBrainReport;
}

function metaString(meta: Record<string, JsonValue>, key: string): string | undefined {
  const v = meta[key];
  return typeof v === 'string' ? v : undefined;
}

function metaBool(meta: Record<string, JsonValue>, key: string): boolean | undefined {
  const v = meta[key];
  return typeof v === 'boolean' ? v : undefined;
}

function tracksFromProject(project: MusicProject): NonNullable<ProducerBrainReport['tracks']> {
  return project.tracks.map((t) => ({
    name: t.name,
    role: t.role ?? t.type,
    ...(t.instrumentId ? { instrumentId: String(t.instrumentId) } : {}),
    ...(t.source ? { source: t.source } : {}),
  }));
}

/**
 * Prefer the stored Producer Brain report; otherwise reconstruct from project metadata
 * and track.source stamps. Does not emit `unknown` when generationSource is present.
 */
export function reportFromProject(project: MusicProject): ProducerBrainReport {
  const meta = project.metadata ?? {};
  const stored = asReport(meta.producerBrainReport);
  const fromMeta = resolveProducerBrainSource(meta.generationSource);
  const source =
    fromMeta !== 'unknown' ? fromMeta : stored ? stored.source : 'unknown';

  if (stored) {
    const melodySource = stored.melodySource ?? metaString(meta, 'melodySource');
    const bassFromModel = stored.bassFromModel ?? metaBool(meta, 'bassFromModel');
    const chordsFromModel = stored.chordsFromModel ?? metaBool(meta, 'chordsFromModel');
    const drumsSource = stored.drumsSource ?? metaString(meta, 'drumsSource');
    const tansenVersion = stored.tansenVersion ?? metaString(meta, 'tansenVersion');
    return {
      ...stored,
      source,
      ...(melodySource !== undefined ? { melodySource } : {}),
      ...(bassFromModel !== undefined ? { bassFromModel } : {}),
      ...(chordsFromModel !== undefined ? { chordsFromModel } : {}),
      ...(drumsSource !== undefined ? { drumsSource } : {}),
      ...(tansenVersion !== undefined ? { tansenVersion } : {}),
      ...(fromMeta !== 'unknown' ? { generationSource: fromMeta } : {}),
      tracks: stored.tracks ?? tracksFromProject(project),
    };
  }

  const melodySource = metaString(meta, 'melodySource');
  const bassFromModel = metaBool(meta, 'bassFromModel');
  const chordsFromModel = metaBool(meta, 'chordsFromModel');
  const drumsSource = metaString(meta, 'drumsSource');
  const tansenVersion = metaString(meta, 'tansenVersion');

  return buildProducerBrainReport({
    source,
    project,
    extraWarnings:
      source === 'unknown'
        ? ['Report synthesized from project (no live PFM metadata)']
        : ['Report reconstructed from project metadata'],
    ...(melodySource !== undefined ? { melodySource } : {}),
    ...(bassFromModel !== undefined ? { bassFromModel } : {}),
    ...(chordsFromModel !== undefined ? { chordsFromModel } : {}),
    ...(drumsSource !== undefined ? { drumsSource } : {}),
    ...(fromMeta !== 'unknown' ? { generationSource: fromMeta } : {}),
    ...(tansenVersion !== undefined ? { tansenVersion } : {}),
  });
}
