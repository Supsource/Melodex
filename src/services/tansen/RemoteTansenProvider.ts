import type {
  JsonValue,
  ProjectFoundationGenerateRequest,
  ProjectFoundationGenerateResult,
} from '../../common/types';
import {
  TANSEN_RESEARCH_MODEL_VERSION,
  TANSEN_TES_VERSION,
  emptyTansenMetrics,
  type TansenProvider,
} from './TansenProvider';

const REMOTE_TIMEOUT_MS = 45_000;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export class RemoteTansenProvider implements TansenProvider {
  readonly kind = 'remote' as const;

  constructor(
    private readonly apiUrl = (process.env.MELODEX_TANSEN_API_URL || '').trim().replace(/\/$/, ''),
    private readonly apiKey = (process.env.MELODEX_TANSEN_API_KEY || '').trim(),
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async generate(request: ProjectFoundationGenerateRequest): Promise<ProjectFoundationGenerateResult> {
    console.log('[ProducerBrain] Tansen provider: remote');
    if (!this.apiUrl) {
      return {
        ok: false,
        error: 'remote_misconfigured: set MELODEX_TANSEN_API_URL',
        metrics: emptyTansenMetrics(),
      };
    }
    if (!this.apiKey) {
      return {
        ok: false,
        error: 'remote_misconfigured: set MELODEX_TANSEN_API_KEY',
        metrics: emptyTansenMetrics(),
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REMOTE_TIMEOUT_MS);
    try {
      const res = await this.fetchImpl(`${this.apiUrl}/v1/generate`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': this.apiKey,
        },
        body: JSON.stringify({
          productionPlan: request.productionPlan,
          modelVersion: request.tansenVersion ?? TANSEN_RESEARCH_MODEL_VERSION,
          tesVersion: TANSEN_TES_VERSION,
          ...(request.seed !== undefined ? { seed: request.seed } : {}),
          ...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
        }),
        signal: controller.signal,
      });

      let parsed: unknown = null;
      try {
        parsed = await res.json();
      } catch {
        parsed = null;
      }
      const body = asRecord(parsed);

      if (res.status === 401) {
        return {
          ok: false,
          error: 'auth_failed',
          metrics: emptyTansenMetrics(),
        };
      }
      if (res.status === 504 || (typeof body?.error === 'string' && body.error === 'timeout')) {
        return {
          ok: false,
          error: 'timeout',
          metrics: emptyTansenMetrics({ inferenceMs: REMOTE_TIMEOUT_MS }),
        };
      }
      if (!res.ok || !body) {
        const err =
          (typeof body?.error === 'string' && body.error) ||
          (typeof body?.message === 'string' && body.message) ||
          `http_${res.status}`;
        return {
          ok: false,
          error: String(err),
          metrics: emptyTansenMetrics(),
        };
      }

      const metricsIn = asRecord(body.metrics) ?? {};
      const document = body.document;
      const tansenVersion =
        typeof body.modelVersion === 'string'
          ? body.modelVersion
          : typeof metricsIn.tansenVersion === 'string'
            ? metricsIn.tansenVersion
            : undefined;
      const result: ProjectFoundationGenerateResult = {
        ok: body.ok === true && document != null,
        metrics: emptyTansenMetrics({
          inferenceMs: Number(metricsIn.inferenceMs ?? 0),
          trackCount: Number(metricsIn.trackCount ?? 0),
          noteCount: Number(metricsIn.noteCount ?? 0),
          clipCount: Number(metricsIn.clipCount ?? 0),
          usedCheckpoint: Boolean(metricsIn.usedCheckpoint ?? true),
          ...(typeof metricsIn.device === 'string' ? { device: metricsIn.device } : {}),
          ...(tansenVersion ? { tansenVersion } : {}),
          ...(typeof body.tesVersion === 'string' ? { representationVersion: body.tesVersion } : {}),
          ...(typeof body.generationId === 'string' ? { generationId: body.generationId } : {}),
          ...(typeof body.requestId === 'string' ? { requestId: body.requestId } : {}),
          ...(typeof body.generationStatus === 'string'
            ? { generationStatus: body.generationStatus }
            : {})
        })
      };
      if (document != null) {
        result.document = document as Record<string, JsonValue>;
      }
      if (typeof body.error === 'string') {
        result.error = body.error;
      }
      return result;
    } catch (error) {
      const aborted = error instanceof Error && error.name === 'AbortError';
      return {
        ok: false,
        error: aborted ? 'timeout' : error instanceof Error ? error.message : 'remote_error',
        metrics: emptyTansenMetrics({ inferenceMs: aborted ? REMOTE_TIMEOUT_MS : 0 }),
      };
    } finally {
      clearTimeout(timer);
    }
  }
}
