import { parse } from 'node:path';

import type { ProjectSummary } from '../common/types';

interface EmptyProjectOptions {
  id: string;
  name: string;
  filePath?: string;
}

// This service stays intentionally small for the scaffold. It is the seam
// where .musicproj serialization, audio renders, and export orchestration will grow.
export function createEmptyProjectSummary(options: EmptyProjectOptions): ProjectSummary {
  return {
    id: options.id,
    name: options.name,
    tempo: 120,
    key: 'A Minor',
    timeSignature: '4/4',
    trackCount: 0,
    durationBars: 16,
    updatedAt: new Date().toISOString(),
    ...(options.filePath ? { filePath: options.filePath } : {})
  };
}

export function createProjectSummaryFromPath(filePath: string): ProjectSummary {
  return createEmptyProjectSummary({
    id: crypto.randomUUID(),
    name: parse(filePath).name,
    filePath
  });
}
