import { afterEach, describe, expect, it, vi } from 'vitest';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { createTansenProvider, tansenProviderMode } from '../../src/services/tansen/createTansenProvider';
import { LocalTansenProvider, resolveProjectFoundationScript } from '../../src/services/tansen/LocalTansenProvider';
import { RemoteTansenProvider } from '../../src/services/tansen/RemoteTansenProvider';
import { generateFromProductionPlan } from '../../src/services/projectFoundationGeneration';
import { buildProductionPlanFromCreateSong } from '../../src/melodex-ai/production-plan';
import type { MusicAction } from '../../src/common/types';

const PLAN = {
  schemaVersion: '1.0.0',
  genre: 'lofi',
  mood: 'chill',
  tempoBpm: 85,
  key: 'A minor',
  bars: 8,
} as const;

afterEach(() => {
  delete process.env.MELODEX_TANSEN_PROVIDER;
  delete process.env.MELODEX_TANSEN_API_URL;
  delete process.env.MELODEX_TANSEN_API_KEY;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Tansen provider selection', () => {
  it('defaults to local', () => {
    delete process.env.MELODEX_TANSEN_PROVIDER;
    expect(tansenProviderMode()).toBe('local');
    expect(createTansenProvider().kind).toBe('local');
  });

  it('activates remote only via MELODEX_TANSEN_PROVIDER=remote', () => {
    process.env.MELODEX_TANSEN_PROVIDER = 'remote';
    expect(tansenProviderMode()).toBe('remote');
    expect(createTansenProvider().kind).toBe('remote');
  });

  it('treats unknown values as local', () => {
    process.env.MELODEX_TANSEN_PROVIDER = 'cloud';
    expect(tansenProviderMode()).toBe('local');
  });
});

describe('LocalTansenProvider', () => {
  it('resolves the existing sidecar script', () => {
    const script = resolveProjectFoundationScript();
    expect(existsSync(script) || existsSync(join(process.cwd(), 'src/sidecars/projectFoundation/generate.py'))).toBe(
      true,
    );
  });

  it('is the default provider class', () => {
    expect(new LocalTansenProvider().kind).toBe('local');
  });
});

describe('RemoteTansenProvider', () => {
  it('fails closed when URL/key missing (no fake document)', async () => {
    const p = new RemoteTansenProvider('', '');
    const result = await p.generate({ productionPlan: PLAN as unknown as Record<string, never> });
    expect(result.ok).toBe(false);
    expect(result.document).toBeUndefined();
    expect(result.error).toMatch(/remote_misconfigured/);
  });

  it('maps successful HTTP generation', async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(
        JSON.stringify({
          ok: true,
          generationStatus: 'success',
          generationId: 'g1',
          requestId: 'r1',
          modelVersion: '1.1.0-local-pitch',
          tesVersion: '1.0.0',
          document: { id: 'd1', tracks: [], clips: [], timeline: {} },
          metrics: { inferenceMs: 12, trackCount: 4, noteCount: 10, clipCount: 4, usedCheckpoint: true },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    ) as unknown as typeof fetch;
    const p = new RemoteTansenProvider('http://127.0.0.1:8000', 'dev-key', fetchImpl);
    const result = await p.generate({
      productionPlan: PLAN as unknown as Record<string, never>,
      tansenVersion: '1.1.0-local-pitch',
      seed: 1,
    });
    expect(result.ok).toBe(true);
    expect(result.document?.id).toBe('d1');
    expect(result.metrics.tansenVersion).toBe('1.1.0-local-pitch');
    expect(result.metrics.generationId).toBe('g1');
    expect(fetchImpl).toHaveBeenCalled();
    const [, init] = fetchImpl.mock.calls[0];
    expect((init as RequestInit).headers).toMatchObject({ 'x-api-key': 'dev-key' });
  });

  it('maps authentication failure', async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(JSON.stringify({ ok: false, error: 'auth_failed', document: null }), { status: 401 }),
    ) as unknown as typeof fetch;
    const p = new RemoteTansenProvider('http://127.0.0.1:8000', 'bad', fetchImpl);
    const result = await p.generate({ productionPlan: PLAN as unknown as Record<string, never> });
    expect(result.ok).toBe(false);
    expect(result.error).toBe('auth_failed');
    expect(result.document).toBeUndefined();
  });

  it('maps timeout', async () => {
    const fetchImpl = vi.fn(async () => {
      const err = new Error('aborted');
      err.name = 'AbortError';
      throw err;
    }) as unknown as typeof fetch;
    const p = new RemoteTansenProvider('http://127.0.0.1:8000', 'k', fetchImpl);
    const result = await p.generate({ productionPlan: PLAN as unknown as Record<string, never> });
    expect(result.ok).toBe(false);
    expect(result.error).toBe('timeout');
    expect(result.document).toBeUndefined();
  });

  it('maps unsupported model without a document', async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(JSON.stringify({ ok: false, error: 'unsupported_model', document: null }), {
          status: 400,
        }),
    ) as unknown as typeof fetch;
    const p = new RemoteTansenProvider('http://127.0.0.1:8000', 'k', fetchImpl);
    const result = await p.generate({
      productionPlan: PLAN as unknown as Record<string, never>,
      tansenVersion: '9.9.9',
    });
    expect(result.ok).toBe(false);
    expect(result.error).toBe('unsupported_model');
    expect(result.document).toBeUndefined();
  });
});

describe('recipe fallback via provider errors', () => {
  it('falls back when remote generation fails', async () => {
    const action: MusicAction = {
      type: 'create_song',
      parameters: { genre: 'lofi', mood: 'chill', bpm: 85, key: 'A minor' },
    };
    const plan = buildProductionPlanFromCreateSong(action, 'lofi');
    const orch = await generateFromProductionPlan(plan, {
      generate: async () => ({
        success: true,
        data: {
          ok: false,
          error: 'timeout',
          metrics: { inferenceMs: 45_000, trackCount: 0, noteCount: 0, clipCount: 0, usedCheckpoint: true },
        },
        message: 'failed',
      }),
    });
    expect(orch.source).toBe('fallback');
    expect(orch.project).toBeNull();
    expect(orch.fallbackReason).toBe('timeout');
  });
});
