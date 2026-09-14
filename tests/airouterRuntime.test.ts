import { afterEach, describe, expect, it } from 'vitest';

import { createAirouterClient } from '../src/ai/airouter/client';
import {
  AIROUTER_DEFAULT_BASE_URL,
  airouterNotConfiguredMessage,
  configureAirouterRuntime,
  getAirouterApiKey,
  getAirouterBaseUrl,
  isAirouterConfigured,
  isAirouterRuntimeActive
} from '../src/ai/airouter/config';
import { AirouterRequestError } from '../src/ai/airouter/types';
import { interpretPrompt, isDeterministicFallbackResponse } from '../src/services/aiInterpreter';
import { PROJECT_VERSION, type MusicProject } from '../src/common/types';

function emptyProject(): MusicProject {
  return {
    version: PROJECT_VERSION,
    id: 'proj-cloud-runtime',
    name: 'Cloud',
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

afterEach(() => {
  configureAirouterRuntime(null);
  delete process.env.AIROUTER_API_KEY;
});

describe('packaged AIRouter runtime transport', () => {
  it('uses the control-plane proxy URL and session token instead of env keys', () => {
    process.env.AIROUTER_API_KEY = 'sk-air-v1-must-not-be-used';
    configureAirouterRuntime({
      getBaseUrl: () => 'https://api.melodexstudio.com/v1/ai',
      getKey: () => 'melodex-session-jwt',
      isConfigured: () => true
    });
    expect(isAirouterRuntimeActive()).toBe(true);
    expect(getAirouterBaseUrl()).toBe('https://api.melodexstudio.com/v1/ai');
    expect(getAirouterApiKey()).toBe('melodex-session-jwt');
    expect(getAirouterApiKey()).not.toBe('sk-air-v1-must-not-be-used');
    expect(isAirouterConfigured()).toBe(true);
  });

  it('reports sign-in when the packaged session is missing', () => {
    configureAirouterRuntime({
      getBaseUrl: () => 'https://api.melodexstudio.com/v1/ai',
      getKey: () => undefined,
      isConfigured: () => false
    });
    expect(isAirouterConfigured()).toBe(false);
    expect(airouterNotConfiguredMessage()).toBe('Sign in to use Cloud AI.');
  });

  it('keeps unpackaged env defaults when no runtime override is set', () => {
    process.env.AIROUTER_API_KEY = 'sk-air-v1-dev';
    expect(isAirouterRuntimeActive()).toBe(false);
    expect(getAirouterBaseUrl()).toBe(AIROUTER_DEFAULT_BASE_URL);
    expect(getAirouterApiKey()).toBe('sk-air-v1-dev');
    expect(airouterNotConfiguredMessage()).toContain('AIROUTER_API_KEY');
  });

  it('does not substitute deterministic generation when Cloud AI is required and the user is signed out', async () => {
    configureAirouterRuntime({
      getBaseUrl: () => 'https://api.melodexstudio.com/v1/ai',
      getKey: () => undefined,
      isConfigured: () => false
    });
    await expect(
      interpretPrompt('generate a song', emptyProject(), undefined, 'anthropic', null, { requireCloud: true })
    ).rejects.toThrow('Sign in to use Cloud AI.');
  });

  it('surfaces Cloud AI upstream failures instead of deterministic fallback', async () => {
    configureAirouterRuntime({
      getBaseUrl: () => 'https://api.melodexstudio.com/v1/ai',
      getKey: () => 'session',
      isConfigured: () => true,
      fetchImpl: async () =>
        new Response(JSON.stringify({ error: { message: 'insufficient credits' } }), {
          status: 402,
          headers: { 'Content-Type': 'application/json' }
        })
    });
    await expect(
      interpretPrompt('generate a song', emptyProject(), undefined, 'anthropic', null, { requireCloud: true })
    ).rejects.toThrow(/You do not have enough credits for this Cloud AI request/);
  });

  it('sends the Melodex session to the control-plane proxy, not an env AIRouter key', async () => {
    process.env.AIROUTER_API_KEY = 'sk-air-v1-must-not-be-used';
    configureAirouterRuntime({
      getBaseUrl: () => 'https://api.melodexstudio.com/v1/ai',
      getKey: () => 'melodex-session-jwt',
      isConfigured: () => true
    });
    const calls: Array<{ url: string; authorization: string | null }> = [];
    const client = createAirouterClient({
      sleep: async () => undefined,
      log: () => undefined,
      fetchImpl: async (input, init) => {
        const headers = new Headers(init?.headers);
        calls.push({ url: input, authorization: headers.get('Authorization') });
        return new Response(JSON.stringify({
          model: 'anthropic/claude-sonnet-4',
          choices: [{ finish_reason: 'stop', message: { content: 'ok' } }]
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
    });
    await client.complete({
      provider: 'anthropic',
      model: 'anthropic/claude-sonnet-4',
      maxTokens: 32,
      messages: [{ role: 'user', content: 'hi' }]
    });
    expect(calls).toEqual([
      {
        url: 'https://api.melodexstudio.com/v1/ai/chat/completions',
        authorization: 'Bearer melodex-session-jwt'
      }
    ]);
  });

  it.each([
    [401, /Sign in to use Cloud AI/],
    [402, /You do not have enough credits for this Cloud AI request/],
    [429, /Cloud AI is rate-limited/],
    [503, /Cloud AI is unavailable/],
    [504, /Cloud AI timed out/]
  ] as const)('surfaces Cloud AI HTTP %s to the user', async (status, message) => {
    configureAirouterRuntime({
      getBaseUrl: () => 'https://api.melodexstudio.com/v1/ai',
      getKey: () => 'session',
      isConfigured: () => true
    });
    const client = createAirouterClient({
      sleep: async () => undefined,
      log: () => undefined,
      fetchImpl: async () =>
        new Response(JSON.stringify({ error: { message: 'detail' } }), {
          status,
          headers: { 'Content-Type': 'application/json' }
        })
    });
    await expect(
      client.complete({
        provider: 'anthropic',
        model: 'anthropic/claude-sonnet-4',
        maxTokens: 32,
        messages: [{ role: 'user', content: 'hi' }]
      })
    ).rejects.toSatisfy((error: unknown) => {
      expect(error).toBeInstanceOf(AirouterRequestError);
      expect((error as AirouterRequestError).status).toBe(status);
      expect((error as AirouterRequestError).message).toMatch(message);
      return true;
    });
  });

  it('surfaces a Cloud AI timeout when the proxy cannot be reached', async () => {
    configureAirouterRuntime({
      getBaseUrl: () => 'https://api.melodexstudio.com/v1/ai',
      getKey: () => 'session',
      isConfigured: () => true
    });
    const client = createAirouterClient({
      sleep: async () => undefined,
      log: () => undefined,
      fetchImpl: async () => {
        throw new Error('network down');
      }
    });
    await expect(
      client.complete({
        provider: 'anthropic',
        model: 'anthropic/claude-sonnet-4',
        maxTokens: 32,
        messages: [{ role: 'user', content: 'hi' }]
      })
    ).rejects.toMatchObject({ status: 504, message: expect.stringMatching(/Cloud AI timed out/) });
  });

  it('still uses deterministic fallback in development when Cloud AI is optional', async () => {
    const response = await interpretPrompt('make a lo-fi beat', emptyProject());
    expect(isDeterministicFallbackResponse(response)).toBe(true);
  });
});
