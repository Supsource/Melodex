import type { ProducerBrainReport } from '../types';

export type ProducerBrainSource = ProducerBrainReport['source'];

const SOURCES: ReadonlySet<string> = new Set([
  'pfm',
  'tansen',
  'hybrid',
  'fallback',
  'unknown',
]);

export function resolveProducerBrainSource(raw: unknown): ProducerBrainSource {
  if (typeof raw === 'string' && SOURCES.has(raw)) {
    return raw as ProducerBrainSource;
  }
  return 'unknown';
}
