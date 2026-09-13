import { afterEach, describe, expect, it, vi } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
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
    process.env.MELODEX_TANSEN_API_URL = 'https://tansen.melodexstudio.com';
    process.env.MELODEX_TANSEN_API_KEY = 'test-not-a-real-key';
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
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('http://127.0.0.1:8000/v1/generate');
    expect((init as RequestInit).headers).toMatchObject({ 'x-api-key': 'dev-key' });
    const sent = JSON.parse(String((init as RequestInit).body));
    expect(sent).not.toHaveProperty('maxNewTokens');
    expect(sent).not.toHaveProperty('max_new_tokens');
    expect(sent.productionPlan).toEqual(PLAN);
    expect(sent.modelVersion).toBe('1.1.0-local-pitch');
    expect(sent.tesVersion).toBe('1.0.0');
  });

  it('posts to the configured API URL with x-api-key and no maxNewTokens', async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(
        JSON.stringify({
          ok: true,
          generationStatus: 'success',
          modelVersion: '1.1.0-local-pitch',
          tesVersion: '1.0.0',
          document: { id: 'd1', tracks: [], clips: [], timeline: {} },
          metrics: { inferenceMs: 12, trackCount: 1, noteCount: 1, clipCount: 1, usedCheckpoint: true },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    ) as unknown as typeof fetch;
    const apiKey = 'test-not-a-real-key';
    const p = new RemoteTansenProvider('https://tansen.melodexstudio.com', apiKey, fetchImpl);
    await p.generate({ productionPlan: PLAN as unknown as Record<string, never> });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://tansen.melodexstudio.com/v1/generate');
    expect((init as RequestInit).headers).toMatchObject({ 'x-api-key': apiKey });
    const sent = JSON.parse(String((init as RequestInit).body));
    expect(sent.maxNewTokens).toBeUndefined();
    expect(sent.max_new_tokens).toBeUndefined();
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

  it('maps HTTP 503 overloaded and not_ready', async () => {
    for (const code of ['overloaded', 'not_ready'] as const) {
      const fetchImpl = vi.fn(
        async () =>
          new Response(JSON.stringify({ ok: false, error: code, document: null }), { status: 503 }),
      ) as unknown as typeof fetch;
      const p = new RemoteTansenProvider('https://tansen.melodexstudio.com', 'secret-key-value', fetchImpl);
      const result = await p.generate({ productionPlan: PLAN as unknown as Record<string, never> });
      expect(result.ok).toBe(false);
      expect(result.error).toBe(code);
      expect(result.document).toBeUndefined();
    }
  });

  it('maps HTTP 504 to timeout', async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(JSON.stringify({ ok: false, error: 'timeout', document: null }), { status: 504 }),
    ) as unknown as typeof fetch;
    const p = new RemoteTansenProvider('https://tansen.melodexstudio.com', 'secret-key-value', fetchImpl);
    const result = await p.generate({ productionPlan: PLAN as unknown as Record<string, never> });
    expect(result.ok).toBe(false);
    expect(result.error).toBe('timeout');
    expect(result.document).toBeUndefined();
  });

  it('maps DNS/TLS/network failures to remote_unreachable', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('fetch failed');
    }) as unknown as typeof fetch;
    const p = new RemoteTansenProvider('https://tansen.melodexstudio.com', 'secret-key-value', fetchImpl);
    const result = await p.generate({ productionPlan: PLAN as unknown as Record<string, never> });
    expect(result.ok).toBe(false);
    expect(result.error).toBe('remote_unreachable');
    expect(result.document).toBeUndefined();
  });

  it('handles malformed JSON without throwing', async () => {
    const fetchImpl = vi.fn(
      async () => new Response('not-json', { status: 200, headers: { 'content-type': 'application/json' } }),
    ) as unknown as typeof fetch;
    const p = new RemoteTansenProvider('https://tansen.melodexstudio.com', 'secret-key-value', fetchImpl);
    const result = await p.generate({ productionPlan: PLAN as unknown as Record<string, never> });
    expect(result.ok).toBe(false);
    expect(result.document).toBeUndefined();
    expect(result.error).toBe('http_200');
  });

  it('never returns the API key in error strings', async () => {
    const apiKey = 'super-secret-api-key-do-not-leak';
    const fetchImpl = vi.fn(async () => {
      throw new Error(`upstream failed for ${apiKey}`);
    }) as unknown as typeof fetch;
    const p = new RemoteTansenProvider('https://tansen.melodexstudio.com', apiKey, fetchImpl);
    const result = await p.generate({ productionPlan: PLAN as unknown as Record<string, never> });
    expect(result.ok).toBe(false);
    expect(result.error).toBeDefined();
    expect(result.error).not.toContain(apiKey);
  });
});

describe('dotenv vs Tansen provider init', () => {
  it('does not instantiate the provider at ipcHandlers import time', () => {
    const src = readFileSync(join(process.cwd(), 'src/main/ipcHandlers.ts'), 'utf8');
    expect(src).toMatch(/let tansenProvider: TansenProvider \| null = null/);
    expect(src).toMatch(/function getTansenProvider\(\)/);
    expect(src).not.toMatch(/^const tansenProvider = createTansenProvider\(\);$/m);
    const factoryCalls = [...src.matchAll(/createTansenProvider\(\)/g)];
    expect(factoryCalls.length).toBe(1);
    expect(src).toMatch(/tansenProvider = createTansenProvider\(\)/);
  });

  it('loads dotenv from cwd in development and resources/.env when packaged', () => {
    const src = readFileSync(join(process.cwd(), 'electron/main.ts'), 'utf8');
    expect(src).toMatch(/app\.isPackaged/);
    expect(src).toMatch(/process\.resourcesPath,\s*'\.env'/);
    expect(src).toMatch(/process\.cwd\(\),\s*'\.env'/);
    expect(src).toMatch(/dotenv\.config\(\{\s*path:\s*envPath\s*\}\)/);
    const dotenvAt = src.indexOf('dotenv.config');
    const registerAt = src.indexOf('registerIpcHandlers(mainWindow)');
    expect(dotenvAt).toBeGreaterThan(-1);
    expect(registerAt).toBeGreaterThan(dotenvAt);
  });

  it('does not bake a Tansen API key into electron-builder extraResources config', () => {
    const pkg = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as {
      build?: { extraResources?: unknown };
    };
    const extra = JSON.stringify(pkg.build?.extraResources ?? []);
    expect(extra).toContain('".env"');
    expect(extra).not.toMatch(/MELODEX_TANSEN_API_KEY/);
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
      allowTansen: true,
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
