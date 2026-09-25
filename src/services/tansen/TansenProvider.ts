import type {
  ProjectFoundationGenerateRequest,
  ProjectFoundationGenerateResult,
} from '../../common/types';

export const TANSEN_RESEARCH_MODEL_VERSION = '1.1.0-local-pitch';
export const TANSEN_TES_VERSION = '1.0.0';

export interface TansenProvider {
  readonly kind: 'local' | 'remote';
  generate(request: ProjectFoundationGenerateRequest, signal?: AbortSignal): Promise<ProjectFoundationGenerateResult>;
}

export function emptyTansenMetrics(
  extra: Partial<ProjectFoundationGenerateResult['metrics']> = {},
): ProjectFoundationGenerateResult['metrics'] {
  return {
    inferenceMs: 0,
    trackCount: 0,
    noteCount: 0,
    clipCount: 0,
    usedCheckpoint: false,
    ...extra,
  };
}
