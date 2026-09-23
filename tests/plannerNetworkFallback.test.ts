import { afterEach, describe, expect, it, vi } from 'vitest';

import { createAirouterClient } from '../src/ai/airouter/client';
import { AIROUTER_DEFAULT_BASE_URL, configureAirouterRuntime } from '../src/ai/airouter/config';
import { createAirouterPlanner } from '../src/ai/planner/providers/airouterPlanner';
import type { EditContext } from '../src/music-ops/types';

const PROPOSAL = JSON.stringify({
  explanation: 'Raised the drum velocity.',
  intent: 'harder groove',
  scope: {},
  constraints: [],
  changes: [{ kind: 'changeVelocity', velocityDelta: 20, trackId: 'track-drums' }]
});

const context = {
  name: 'Test',
  bpm: 85,
  key: 'A Minor',
  timeSignature: '4/4',
  durationBars: 16,
  arrangement: [],
  tracks: [],
  selectedTrackIds: [],
  selectedClipIds: [],
  constraints: []
} as EditContext;

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

afterEach(() => {
  configureAirouterRuntime(null);
  vi.unstubAllGlobals();
  delete process.env.AIROUTER_API_KEY;
});

describe('planner fallback around the AIRouter fetch', () => {
  it('issues a separate chat completion for each model and logs every attempt', async () => {
    process.env.AIROUTER_API_KEY = 'test-key';
    const bodies: Array<{ model?: string; messages?: unknown }> = [];
    const logs: string[] = [];
    const logSpy = vi.spyOn(console, 'log').mockImplementation((line?: unknown) => {
      if (typeof line === 'string' && line.startsWith('[AI PLAN]')) {
        logs.push(line);
      }
    });
    const fetchImpl = vi.fn(async (_input: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body ?? '{}')) as { model?: string; messages?: unknown });
      const model = bodies.at(-1)?.model;
      if (model === 'anthropic/claude-haiku-4.5') {
        return jsonResponse(200, {
          model,
          choices: [{ finish_reason: 'stop', message: { content: PROPOSAL } }]
        });
      }
      return jsonResponse(524, { error: { message: 'A timeout occurred' } });
    });

    vi.stubGlobal('fetch', fetchImpl);
    configureAirouterRuntime(null);

    const result = await createAirouterPlanner('anthropic', 'Claude').plan({
      prompt: 'make this groove harder',
      context
    });

    expect(result.proposal.intent).toBe('harder groove');
    expect(bodies.map((body) => body.model)).toEqual([
      'anthropic/claude-sonnet-4.5',
      'google/gemini-3.6-flash',
      'anthropic/claude-haiku-4.5'
    ]);
    expect(bodies[1]?.messages).toEqual(bodies[0]?.messages);
    expect(bodies[2]?.messages).toEqual(bodies[0]?.messages);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(logs).toEqual([
      '[AI PLAN] attempt=1 model=anthropic/claude-sonnet-4.5',
      '[AI PLAN] request started',
      '[AI PLAN] response status=524',
      '[AI PLAN] request failed status=524 error=AIRouter request failed with 524. — A timeout occurred',
      '[AI PLAN] attempt=2 model=google/gemini-3.6-flash',
      '[AI PLAN] request started',
      '[AI PLAN] response status=524',
      '[AI PLAN] request failed status=524 error=AIRouter request failed with 524. — A timeout occurred',
      '[AI PLAN] attempt=3 model=anthropic/claude-haiku-4.5',
      '[AI PLAN] request started',
      '[AI PLAN] response status=200'
    ]);
    logSpy.mockRestore();
  });

  it('preserves HTTP 524 on the client error object', async () => {
    const client = createAirouterClient({
      fetchImpl: vi.fn(async () => jsonResponse(524, { error: { message: 'timeout' } })),
      getKey: () => 'test-key',
      getBaseUrl: () => AIROUTER_DEFAULT_BASE_URL,
      log: () => undefined
    });
    await expect(
      client.complete({
        provider: 'anthropic',
        model: 'anthropic/claude-sonnet-4.5',
        messages: [{ role: 'user', content: 'ok' }],
        maxTokens: 16,
        maxAttempts: 1
      })
    ).rejects.toMatchObject({ status: 524 });
  });
});
