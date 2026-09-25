import { beforeEach, describe, expect, it, vi } from 'vitest';

import { plannerModelAttempts } from '../src/ai/airouter/config';
import { normalizePlannerFailure, isRetryablePlannerFailure, plannerFailureStatusLabel } from '../src/ai/airouter/plannerAttempt';
import { AirouterRequestError } from '../src/ai/airouter/types';
import type { EditContext } from '../src/music-ops/types';

const { completeChat } = vi.hoisted(() => ({
  completeChat: vi.fn()
}));

vi.mock('../src/ai/airouter/client', () => ({
  completeChat
}));

import { createAirouterPlanner } from '../src/ai/planner/providers/airouterPlanner';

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

describe('plannerModelAttempts', () => {
  it('uses the AIRouter catalog names in order', () => {
    expect(plannerModelAttempts()).toEqual([
      { provider: 'anthropic', model: 'anthropic/claude-sonnet-4.5', label: 'Sonnet' },
      { provider: 'gemini', model: 'google/gemini-3.6-flash', label: 'Gemini' },
      { provider: 'anthropic', model: 'anthropic/claude-haiku-4.5', label: 'Haiku' }
    ]);
  });
});

describe('planner failure normalization', () => {
  it('reads 524 from a wrapped status or message', () => {
    expect(normalizePlannerFailure(new AirouterRequestError('AIRouter request failed with 524.', 524))).toMatchObject({
      status: 524
    });
    expect(normalizePlannerFailure({ response: { status: 524 }, message: 'upstream' }).status).toBe(524);
    expect(normalizePlannerFailure(new Error('gateway timeout 524')).status).toBe(524);
    const cloudflare = normalizePlannerFailure(
      new AirouterRequestError('AIRouter request failed with 524. — A timeout occurred', 524)
    );
    expect(cloudflare.status).toBe(524);
    expect(plannerFailureStatusLabel(cloudflare)).toBe('524');
    expect(isRetryablePlannerFailure(normalizePlannerFailure(new AirouterRequestError('nope', 401)))).toBe(false);
    expect(isRetryablePlannerFailure({ message: 'schema exploded' })).toBe(false);
  });
});

describe('planner model fallback', () => {
  beforeEach(() => {
    completeChat.mockReset();
    process.env.AIROUTER_API_KEY = 'test-key';
  });

  it('falls through a 524 to the next model with the same messages', async () => {
    completeChat
      .mockRejectedValueOnce(new AirouterRequestError('AIRouter request failed with 524.', 524))
      .mockResolvedValueOnce({
        text: PROPOSAL,
        model: 'google/gemini-3.6-flash',
        finishReason: 'stop',
        toolCalls: []
      });

    const result = await createAirouterPlanner('anthropic', 'Anthropic').plan({
      prompt: 'make this groove harder',
      context
    });

    expect(result.proposal.intent).toBe('harder groove');
    expect(completeChat).toHaveBeenCalledTimes(2);
    const first = completeChat.mock.calls[0]?.[0];
    const second = completeChat.mock.calls[1]?.[0];
    expect(first).toMatchObject({ model: 'anthropic/claude-sonnet-4.5', maxAttempts: 1, planAttempt: 1 });
    expect(second).toMatchObject({
      provider: 'gemini',
      model: 'google/gemini-3.6-flash',
      maxAttempts: 1,
      planAttempt: 2
    });
    expect(second.messages).toBe(first.messages);
  });

  it('stops on auth and does not call the later models', async () => {
    completeChat.mockRejectedValueOnce(new AirouterRequestError('AIRouter API key is invalid or disabled.', 401));

    await expect(
      createAirouterPlanner('anthropic', 'Anthropic').plan({
        prompt: 'make this groove harder',
        context
      })
    ).rejects.toThrow(/Sonnet: 401/);

    expect(completeChat).toHaveBeenCalledTimes(1);
  });

  it('rethrows a summary after all three models fail', async () => {
    completeChat
      .mockRejectedValueOnce(new AirouterRequestError('AIRouter request failed with 524.', 524))
      .mockRejectedValueOnce(Object.assign(new Error('headers timed out'), { code: 'ETIMEDOUT' }))
      .mockRejectedValueOnce(new AirouterRequestError('AIRouter request failed with 524.', 524));

    await expect(
      createAirouterPlanner('anthropic', 'Anthropic').plan({
        prompt: 'make this groove harder',
        context
      })
    ).rejects.toThrow(
      'AI request failed after 3 attempts.\nSonnet: 524\nGemini: timeout\nHaiku: 524'
    );

    expect(completeChat.mock.calls.map((call) => call[0].model)).toEqual([
      'anthropic/claude-sonnet-4.5',
      'google/gemini-3.6-flash',
      'anthropic/claude-haiku-4.5'
    ]);
    expect(completeChat.mock.calls.map((call) => call[0].planAttempt)).toEqual([1, 2, 3]);
    expect(completeChat.mock.calls[1]?.[0].messages).toBe(completeChat.mock.calls[0]?.[0].messages);
    expect(completeChat.mock.calls[2]?.[0].messages).toBe(completeChat.mock.calls[0]?.[0].messages);
  });
});
