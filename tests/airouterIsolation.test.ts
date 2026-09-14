import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { airouterProviderStatus, AIROUTER_MAX_ATTEMPTS, configureAirouterRuntime, modelForProvider } from '../src/ai/airouter/config';
import { DEFAULT_USER_PREFERENCES } from '../src/common/userPreferences';
import { PROJECT_VERSION, type MusicProject } from '../src/common/types';
import { interpretPrompt, isDeterministicFallbackResponse } from '../src/services/aiInterpreter';
import { assistantMessageFromRound } from '../src/services/aiCopilotAirouter';

const ENV_KEYS = ['AIROUTER_API_KEY', 'OPENAI_API_KEY', 'AIROUTER_BASE_URL', 'OPENAI_BASE_URL'] as const;
const originalEnv: Record<string, string | undefined> = {};

function emptyProject(): MusicProject {
  return {
    version: PROJECT_VERSION,
    id: 'proj-airouter-iso',
    name: 'Isolation',
    createdAt: '2020-01-01T00:00:00.000Z',
    updatedAt: '2020-01-01T00:00:00.000Z',
    bpm: 96,
    key: 'A Minor',
    timeSignature: '4/4',
    durationBars: 16,
    arrangement: [],
    tracks: [],
    metadata: {}
  };
}

beforeEach(() => {
  for (const key of ENV_KEYS) {
    originalEnv[key] = process.env[key];
    delete process.env[key];
  }
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  configureAirouterRuntime(null);
  for (const key of ENV_KEYS) {
    const value = originalEnv[key];
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
});

describe('AIRouter isolation', () => {
  it('defaults planner provider to Claude Sonnet 4', () => {
    expect(DEFAULT_USER_PREFERENCES.plannerProvider).toBe('anthropic');
    expect(modelForProvider(DEFAULT_USER_PREFERENCES.plannerProvider)).toBe('anthropic/claude-sonnet-4');
  });

  it('exposes only booleans from provider status, never a key', () => {
    process.env.AIROUTER_API_KEY = 'sk-air-v1-secret-should-not-leak';
    const status = airouterProviderStatus();
    expect(status).toEqual({ gemini: true, openai: true, anthropic: true });
    expect(JSON.stringify(status)).not.toContain('sk-air');
    expect(JSON.stringify(status)).not.toContain('secret');
  });

  it('does not mention AIROUTER_API_KEY in renderer-facing code', () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), '../src/renderer');
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const next = join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(next);
        } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
          files.push(next);
        }
      }
    };
    walk(root);
    files.push(join(dirname(fileURLToPath(import.meta.url)), '../electron/preload.ts'));
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      expect(text, file).not.toMatch(/AIROUTER_API_KEY/);
      expect(text, file).not.toMatch(/sk-air-v1/);
    }
    const executor = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '../src/renderer/services/dawToolExecutor.ts'),
      'utf8'
    );
    expect(executor).toMatch(/role: 'tool'/);
    expect(executor).toMatch(/tool_call_id/);
    expect(executor).not.toMatch(/@anthropic-ai\/sdk/);
  });

  it('does not fan out to other paid providers when the selected one fails', async () => {
    process.env.AIROUTER_API_KEY = 'sk-air-v1-test';
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: { message: 'unavailable' } }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' }
      })
    );
    vi.stubGlobal('fetch', fetchImpl);

    const response = await interpretPrompt('make a lo-fi beat', emptyProject(), undefined, 'anthropic');
    expect(isDeterministicFallbackResponse(response)).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(AIROUTER_MAX_ATTEMPTS);

    const models = fetchImpl.mock.calls.map((call) => {
      const body = JSON.parse(String(call[1]?.body)) as { model?: string };
      return body.model;
    });
    expect(new Set(models)).toEqual(new Set(['anthropic/claude-sonnet-4']));
    expect(models.some((model) => model?.startsWith('google/') || model?.startsWith('openai/'))).toBe(false);
  });

  it('keeps OpenAI-shaped copilot tool messages', () => {
    const assistant = assistantMessageFromRound('Working', [
      { id: 'call_1', name: 'createTrack', input: { name: 'Bass', type: 'midi' } }
    ]);
    expect(assistant).toEqual({
      role: 'assistant',
      content: 'Working',
      tool_calls: [
        {
          id: 'call_1',
          type: 'function',
          function: { name: 'createTrack', arguments: '{"name":"Bass","type":"midi"}' }
        }
      ]
    });
    expect(assistant.tool_calls?.[0]?.type).toBe('function');
  });

  it('uses deterministic fallback when no API key is configured', async () => {
    const fetchImpl = vi.fn();
    vi.stubGlobal('fetch', fetchImpl);
    const response = await interpretPrompt('make a lo-fi beat', emptyProject());
    expect(isDeterministicFallbackResponse(response)).toBe(true);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
