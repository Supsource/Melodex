import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createAirouterClient,
  toAirouterMessages,
  toOpenAiTools
} from '../src/ai/airouter/client';
import {
  AIROUTER_DEFAULT_BASE_URL,
  AIROUTER_DEFAULT_MODELS,
  AIROUTER_MAX_ATTEMPTS,
  configureAirouterRuntime,
  getAirouterBaseUrl,
  modelForProvider
} from '../src/ai/airouter/config';
import { AirouterRequestError } from '../src/ai/airouter/types';

const ENV_KEYS = [
  'AIROUTER_API_KEY',
  'OPENAI_API_KEY',
  'AIROUTER_BASE_URL',
  'OPENAI_BASE_URL',
  'AIROUTER_GEMINI_MODEL',
  'AIROUTER_OPENAI_MODEL',
  'AIROUTER_ANTHROPIC_MODEL'
] as const;

const originalEnv: Record<string, string | undefined> = {};

function jsonResponse(status: number, body: unknown, headers?: HeadersInit): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...(headers ?? {}) }
  });
}

function chatOk(content: string, model = 'anthropic/claude-sonnet-4'): Response {
  return jsonResponse(200, {
    model,
    choices: [{ finish_reason: 'stop', message: { content } }]
  });
}

function errorResponse(status: number, message: string, headers?: HeadersInit): Response {
  return jsonResponse(status, { error: { message } }, headers);
}

function sseResponse(payloads: unknown[]): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      for (const payload of payloads) {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
      }
      controller.enqueue(encoder.encode('data: [DONE]\n\n'));
      controller.close();
    }
  });
  return new Response(stream, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' }
  });
}

beforeEach(() => {
  for (const key of ENV_KEYS) {
    originalEnv[key] = process.env[key];
    delete process.env[key];
  }
});

afterEach(() => {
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

describe('AIRouter model slugs', () => {
  it('maps each provider to the default AIRouter slug', () => {
    expect(modelForProvider('gemini')).toBe('google/gemini-2.5-flash');
    expect(modelForProvider('openai')).toBe('openai/gpt-5.2');
    expect(modelForProvider('anthropic')).toBe('anthropic/claude-sonnet-4');
    expect(AIROUTER_DEFAULT_MODELS.anthropic).toBe('anthropic/claude-sonnet-4');
    expect(getAirouterBaseUrl()).toBe(AIROUTER_DEFAULT_BASE_URL);
  });

  it('honors env overrides and explicit model argument', () => {
    process.env.AIROUTER_GEMINI_MODEL = 'google/gemini-2.5-pro';
    process.env.AIROUTER_OPENAI_MODEL = 'openai/gpt-4o-mini';
    process.env.AIROUTER_ANTHROPIC_MODEL = 'anthropic/claude-sonnet-4.5';
    expect(modelForProvider('gemini')).toBe('google/gemini-2.5-pro');
    expect(modelForProvider('openai')).toBe('openai/gpt-4o-mini');
    expect(modelForProvider('anthropic')).toBe('anthropic/claude-sonnet-4.5');
    expect(modelForProvider('anthropic', 'anthropic/claude-opus-4')).toBe('anthropic/claude-opus-4');
  });
});

describe('AIRouter client retries', () => {
  it('retries 429 and 5xx a bounded number of times then fails', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(errorResponse(429, 'rate limit'))
      .mockResolvedValueOnce(errorResponse(503, 'unavailable'))
      .mockResolvedValueOnce(errorResponse(500, 'boom'));
    const sleep = vi.fn(async () => undefined);
    const client = createAirouterClient({
      fetchImpl,
      sleep,
      getKey: () => 'sk-air-v1-test',
      getBaseUrl: () => AIROUTER_DEFAULT_BASE_URL,
      log: () => undefined
    });

    await expect(
      client.complete({
        provider: 'anthropic',
        model: 'anthropic/claude-sonnet-4',
        maxTokens: 128,
        messages: [{ role: 'user', content: 'hi' }]
      })
    ).rejects.toMatchObject({ status: 500, name: 'AirouterRequestError' });

    expect(fetchImpl).toHaveBeenCalledTimes(AIROUTER_MAX_ATTEMPTS);
    expect(sleep).toHaveBeenCalledTimes(2);
  });

  it('does not retry 401 or 403', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(errorResponse(401, 'invalid key'));
    const client = createAirouterClient({
      fetchImpl,
      sleep: async () => undefined,
      getKey: () => 'sk-air-v1-test',
      getBaseUrl: () => AIROUTER_DEFAULT_BASE_URL,
      log: () => undefined
    });

    await expect(
      client.complete({
        provider: 'openai',
        model: 'openai/gpt-5.2',
        maxTokens: 128,
        messages: [{ role: 'user', content: 'hi' }]
      })
    ).rejects.toBeInstanceOf(AirouterRequestError);

    expect(fetchImpl).toHaveBeenCalledTimes(1);

    fetchImpl.mockResolvedValueOnce(errorResponse(403, 'forbidden'));
    await expect(
      client.complete({
        provider: 'openai',
        model: 'openai/gpt-5.2',
        maxTokens: 128,
        messages: [{ role: 'user', content: 'hi' }]
      })
    ).rejects.toMatchObject({ status: 403 });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('aborts the provider request without retrying or wrapping it as a failure', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new DOMException('The operation was aborted.', 'AbortError');
    });
    const sleep = vi.fn(async () => undefined);
    const client = createAirouterClient({
      fetchImpl,
      sleep,
      getKey: () => 'sk-air-v1-test',
      getBaseUrl: () => AIROUTER_DEFAULT_BASE_URL,
      log: () => undefined
    });

    await expect(
      client.complete({
        provider: 'anthropic',
        model: 'anthropic/claude-sonnet-4',
        maxTokens: 128,
        messages: [{ role: 'user', content: 'hi' }],
        signal: AbortSignal.abort()
      })
    ).rejects.toMatchObject({ name: 'AbortError' });

    expect(fetchImpl).not.toHaveBeenCalled();
    expect(sleep).not.toHaveBeenCalled();
  });

  it('does not retry when the in-flight provider request is aborted', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new DOMException('The operation was aborted.', 'AbortError');
    });
    const sleep = vi.fn(async () => undefined);
    const client = createAirouterClient({
      fetchImpl,
      sleep,
      getKey: () => 'sk-air-v1-test',
      getBaseUrl: () => AIROUTER_DEFAULT_BASE_URL,
      log: () => undefined
    });
    const controller = new AbortController();
    await expect(
      client.complete({
        provider: 'anthropic',
        model: 'anthropic/claude-sonnet-4',
        maxTokens: 128,
        messages: [{ role: 'user', content: 'hi' }],
        signal: controller.signal
      })
    ).rejects.toMatchObject({ name: 'AbortError' });
    await expect(
      client.complete({
        provider: 'anthropic',
        model: 'anthropic/claude-sonnet-4',
        maxTokens: 128,
        messages: [{ role: 'user', content: 'hi' }],
        signal: controller.signal
      })
    ).rejects.not.toBeInstanceOf(AirouterRequestError);

    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(sleep).not.toHaveBeenCalled();
  });

  it('retries once without json_object after a response_format 400', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(errorResponse(400, 'response_format json_object is not supported'))
      .mockResolvedValueOnce(chatOk('{"ok":true}'));
    const client = createAirouterClient({
      fetchImpl,
      sleep: async () => undefined,
      getKey: () => 'sk-air-v1-test',
      getBaseUrl: () => AIROUTER_DEFAULT_BASE_URL,
      log: () => undefined
    });

    const result = await client.complete({
      provider: 'gemini',
      model: 'google/gemini-2.5-flash',
      maxTokens: 2048,
      jsonObject: true,
      messages: [{ role: 'user', content: 'plan' }]
    });

    expect(result.text).toBe('{"ok":true}');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    const firstBody = JSON.parse(String(fetchImpl.mock.calls[0]?.[1]?.body)) as { response_format?: unknown };
    const secondBody = JSON.parse(String(fetchImpl.mock.calls[1]?.[1]?.body)) as { response_format?: unknown };
    expect(firstBody.response_format).toEqual({ type: 'json_object' });
    expect(secondBody.response_format).toBeUndefined();
  });

  it('does not retry other 4xx such as 402', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(errorResponse(402, 'insufficient credits'));
    const client = createAirouterClient({
      fetchImpl,
      getKey: () => 'sk-air-v1-test',
      getBaseUrl: () => AIROUTER_DEFAULT_BASE_URL,
      log: () => undefined
    });
    await expect(
      client.complete({
        provider: 'anthropic',
        model: 'anthropic/claude-sonnet-4',
        maxTokens: 64,
        messages: [{ role: 'user', content: 'hi' }]
      })
    ).rejects.toMatchObject({ status: 402 });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('accumulates OpenAI-shaped streamed tool calls', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      sseResponse([
        { choices: [{ delta: { content: 'Working' } }] },
        {
          choices: [{
            delta: {
              tool_calls: [{ index: 0, id: 'call_1', function: { name: 'createTrack', arguments: '' } }]
            }
          }]
        },
        {
          choices: [{
            finish_reason: 'tool_calls',
            delta: {
              tool_calls: [{ index: 0, function: { arguments: '{"name":"Bass","type":"midi"}' } }]
            }
          }]
        }
      ])
    );
    const deltas: string[] = [];
    const client = createAirouterClient({
      fetchImpl,
      getKey: () => 'sk-air-v1-test',
      getBaseUrl: () => AIROUTER_DEFAULT_BASE_URL,
      log: () => undefined
    });
    const result = await client.completeStream({
      provider: 'anthropic',
      model: 'anthropic/claude-sonnet-4',
      maxTokens: 4096,
      messages: [{ role: 'user', content: 'add bass' }],
      onTextDelta: (text) => {
        deltas.push(text);
      }
    });
    expect(deltas.join('')).toBe('Working');
    expect(result.finishReason).toBe('tool_calls');
    expect(result.toolCalls).toEqual([
      { id: 'call_1', name: 'createTrack', input: { name: 'Bass', type: 'midi' } }
    ]);
    expect(toOpenAiTools([{ name: 'createTrack', description: 'Add a track', input_schema: { type: 'object' } }])).toEqual([
      {
        type: 'function',
        function: { name: 'createTrack', description: 'Add a track', parameters: { type: 'object' } }
      }
    ]);
    expect(
      toAirouterMessages([
        { role: 'assistant', content: null, tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'createTrack', arguments: '{}' } }] },
        { role: 'tool', tool_call_id: 'call_1', content: 'ok' }
      ])
    ).toEqual([
      {
        role: 'assistant',
        content: null,
        tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'createTrack', arguments: '{}' } }]
      },
      { role: 'tool', content: 'ok', tool_call_id: 'call_1' }
    ]);
  });
});
