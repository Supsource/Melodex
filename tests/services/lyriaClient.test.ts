import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  generateLyriaAudio,
  getLyriaModelId,
  LyriaError,
  parseLyriaInteractionResponse
} from '../../src/services/lyria/lyriaClient';

afterEach(() => {
  delete process.env.GEMINI_API_KEY;
  delete process.env.LYRIA_MODEL_ID;
  delete process.env.LYRIA_TIMEOUT_MS;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('lyriaClient config', () => {
  it('defaults model id to lyria-3.5', () => {
    delete process.env.LYRIA_MODEL_ID;
    expect(getLyriaModelId()).toBe('lyria-3.5');
  });

  it('uses LYRIA_MODEL_ID when set', () => {
    process.env.LYRIA_MODEL_ID = 'lyria-3.5-custom';
    expect(getLyriaModelId()).toBe('lyria-3.5-custom');
  });
});

describe('parseLyriaInteractionResponse', () => {
  it('reads output_audio convenience field', () => {
    const bytes = Buffer.from('fake-mp3');
    const parsed = parseLyriaInteractionResponse(
      {
        output_audio: { data: bytes.toString('base64'), mime_type: 'audio/mpeg' },
        output_text: 'verse one'
      },
      'lyria-3.5'
    );
    expect(parsed.bytes.equals(bytes)).toBe(true);
    expect(parsed.mimeType).toBe('audio/mpeg');
    expect(parsed.lyrics).toBe('verse one');
    expect(parsed.model).toBe('lyria-3.5');
  });

  it('walks steps model_output audio blocks', () => {
    const bytes = Buffer.from('from-steps');
    const parsed = parseLyriaInteractionResponse(
      {
        steps: [
          {
            type: 'model_output',
            content: [
              { type: 'text', text: 'intro lyrics' },
              { type: 'audio', mime_type: 'audio/wav', data: bytes.toString('base64') }
            ]
          }
        ]
      },
      'lyria-3.5'
    );
    expect(parsed.bytes.equals(bytes)).toBe(true);
    expect(parsed.mimeType).toBe('audio/wav');
    expect(parsed.lyrics).toContain('intro lyrics');
  });

  it('rejects missing audio', () => {
    expect(() => parseLyriaInteractionResponse({ steps: [] }, 'lyria-3.5')).toThrow(LyriaError);
    try {
      parseLyriaInteractionResponse({ steps: [] }, 'lyria-3.5');
    } catch (error) {
      expect(error).toBeInstanceOf(LyriaError);
      expect((error as LyriaError).code).toBe('malformed_response');
    }
  });

  it('treats text-only responses as generation failure', () => {
    try {
      parseLyriaInteractionResponse({ output_text: 'blocked by policy' }, 'lyria-3.5');
      throw new Error('expected throw');
    } catch (error) {
      expect(error).toBeInstanceOf(LyriaError);
      expect((error as LyriaError).code).toBe('generation_failure');
    }
  });

  it('rejects unsupported mime types', () => {
    try {
      parseLyriaInteractionResponse(
        { output_audio: { data: Buffer.from('x').toString('base64'), mime_type: 'image/png' } },
        'lyria-3.5'
      );
      throw new Error('expected throw');
    } catch (error) {
      expect(error).toBeInstanceOf(LyriaError);
      expect((error as LyriaError).code).toBe('unsupported_format');
    }
  });
});

describe('generateLyriaAudio', () => {
  it('fails when GEMINI_API_KEY is missing', async () => {
    delete process.env.GEMINI_API_KEY;
    await expect(generateLyriaAudio('a song')).rejects.toMatchObject({ code: 'missing_api_key' });
  });

  it('maps HTTP errors to api_failure', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify({ error: { message: 'permission denied' } }), { status: 403 })
      )
    );
    await expect(generateLyriaAudio('a song')).rejects.toMatchObject({
      code: 'api_failure',
      message: 'permission denied'
    });
  });

  it('maps abort to timeout', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    process.env.LYRIA_TIMEOUT_MS = '1';
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        return await new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const err = new Error('aborted');
            err.name = 'AbortError';
            reject(err);
          });
        });
      })
    );
    await expect(generateLyriaAudio('a song')).rejects.toMatchObject({ code: 'timeout' });
  });

  it('rejects malformed JSON', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    vi.stubGlobal('fetch', vi.fn(async () => new Response('not-json', { status: 200 })));
    await expect(generateLyriaAudio('a song')).rejects.toMatchObject({ code: 'malformed_response' });
  });
});
