export type LyriaErrorCode =
  | 'missing_api_key'
  | 'api_failure'
  | 'timeout'
  | 'malformed_response'
  | 'unsupported_format'
  | 'generation_failure';

export class LyriaError extends Error {
  readonly code: LyriaErrorCode;

  constructor(code: LyriaErrorCode, message: string) {
    super(message);
    this.name = 'LyriaError';
    this.code = code;
  }
}

export const DEFAULT_LYRIA_MODEL_ID = 'lyria-3.5';
export const DEFAULT_LYRIA_TIMEOUT_MS = 240_000;
export const LYRIA_INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1beta/interactions';

export interface LyriaAudioPayload {
  bytes: Buffer;
  mimeType: string;
  lyrics?: string;
  model: string;
}

export function getLyriaModelId(): string {
  const fromEnv = process.env.LYRIA_MODEL_ID?.trim();
  return fromEnv && fromEnv.length > 0 ? fromEnv : DEFAULT_LYRIA_MODEL_ID;
}

export function getLyriaTimeoutMs(): number {
  const raw = process.env.LYRIA_TIMEOUT_MS?.trim();
  if (!raw) {
    return DEFAULT_LYRIA_TIMEOUT_MS;
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_LYRIA_TIMEOUT_MS;
}

export function getGeminiApiKey(): string | undefined {
  const key = process.env.GEMINI_API_KEY?.trim();
  return key && key.length > 0 ? key : undefined;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function googleErrorMessage(payload: unknown, status: number): string {
  const root = asRecord(payload);
  const error = asRecord(root?.error);
  if (typeof error?.message === 'string' && error.message.trim().length > 0) {
    return error.message;
  }
  if (typeof root?.message === 'string' && root.message.trim().length > 0) {
    return root.message;
  }
  return `Lyria API request failed (HTTP ${status}).`;
}

function mimeFromUnknown(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return undefined;
  }
  return value.trim().toLowerCase().split(';')[0]?.trim();
}

function decodeBase64Audio(data: unknown, mimeType: string | undefined): { bytes: Buffer; mimeType: string } | null {
  if (typeof data !== 'string' || data.trim().length === 0) {
    return null;
  }
  let bytes: Buffer;
  try {
    bytes = Buffer.from(data, 'base64');
  } catch {
    return null;
  }
  if (bytes.length === 0) {
    return null;
  }
  return { bytes, mimeType: mimeType && mimeType.length > 0 ? mimeType : 'audio/mpeg' };
}

function assertSupportedMime(mimeType: string): void {
  const mime = mimeType.toLowerCase().split(';')[0]?.trim() ?? '';
  if (!mime || mime === 'application/octet-stream' || mime.startsWith('audio/')) {
    return;
  }
  throw new LyriaError('unsupported_format', `Unsupported Lyria audio MIME type: ${mimeType}`);
}

function collectFromContentBlock(
  block: unknown,
  audio: { bytes: Buffer; mimeType: string } | null,
  lyrics: string[]
): { audio: { bytes: Buffer; mimeType: string } | null; lyrics: string[] } {
  const rec = asRecord(block);
  if (!rec) {
    return { audio, lyrics };
  }

  const type = typeof rec.type === 'string' ? rec.type.toLowerCase() : '';
  const inline = asRecord(rec.inline_data) ?? asRecord(rec.inlineData);
  const mime =
    mimeFromUnknown(rec.mime_type) ??
    mimeFromUnknown(rec.mimeType) ??
    mimeFromUnknown(inline?.mime_type) ??
    mimeFromUnknown(inline?.mimeType);

  const data = rec.data ?? rec.audio ?? inline?.data;
  if (type === 'audio' || type === 'inline_data' || inline || (typeof data === 'string' && mime?.startsWith('audio/'))) {
    const decoded = decodeBase64Audio(data, mime);
    if (decoded) {
      return { audio: decoded, lyrics };
    }
  }

  if (typeof rec.text === 'string' && rec.text.trim().length > 0) {
    return { audio, lyrics: [...lyrics, rec.text.trim()] };
  }

  return { audio, lyrics };
}

export function parseLyriaInteractionResponse(payload: unknown, model: string): LyriaAudioPayload {
  const root = asRecord(payload);
  if (!root) {
    throw new LyriaError('malformed_response', 'Lyria returned a non-object response.');
  }

  let audio: { bytes: Buffer; mimeType: string } | null = null;
  let lyrics: string[] = [];

  const outputAudio = asRecord(root.output_audio) ?? asRecord(root.outputAudio);
  if (outputAudio) {
    audio = decodeBase64Audio(
      outputAudio.data,
      mimeFromUnknown(outputAudio.mime_type) ?? mimeFromUnknown(outputAudio.mimeType)
    );
  }

  if (typeof root.output_text === 'string' && root.output_text.trim()) {
    lyrics.push(root.output_text.trim());
  }

  const steps = Array.isArray(root.steps) ? root.steps : [];
  for (const step of steps) {
    const rec = asRecord(step);
    if (!rec) {
      continue;
    }
    const content = Array.isArray(rec.content)
      ? rec.content
      : Array.isArray(rec.model_output)
        ? rec.model_output
        : [];
    for (const block of content) {
      const next = collectFromContentBlock(block, audio, lyrics);
      audio = next.audio;
      lyrics = next.lyrics;
    }
  }

  if (!audio) {
    const candidates = Array.isArray(root.candidates) ? root.candidates : [];
    for (const candidate of candidates) {
      const cand = asRecord(candidate);
      const content = asRecord(cand?.content);
      const parts = Array.isArray(content?.parts) ? content.parts : [];
      for (const part of parts) {
        const next = collectFromContentBlock(part, audio, lyrics);
        audio = next.audio;
        lyrics = next.lyrics;
      }
    }
  }

  if (!audio) {
    const errText = lyrics.join('\n').trim();
    if (errText) {
      throw new LyriaError(
        'generation_failure',
        `Lyria did not return audio. ${errText.slice(0, 400)}`
      );
    }
    throw new LyriaError('malformed_response', 'Lyria response did not include audio data.');
  }

  assertSupportedMime(audio.mimeType);

  const uniqueLyrics = [...new Set(lyrics.filter((line) => line.length > 0))];
  return {
    bytes: audio.bytes,
    mimeType: audio.mimeType,
    ...(uniqueLyrics.length > 0 ? { lyrics: uniqueLyrics.join('\n') } : {}),
    model
  };
}

export async function generateLyriaAudio(prompt: string): Promise<LyriaAudioPayload> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new LyriaError(
      'missing_api_key',
      'GEMINI_API_KEY is not set. Add it to .env to use Lyria generation.'
    );
  }

  const trimmed = prompt.trim();
  if (!trimmed) {
    throw new LyriaError('generation_failure', 'Lyria prompt is empty.');
  }

  const model = getLyriaModelId();
  const timeoutMs = getLyriaTimeoutMs();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(LYRIA_INTERACTIONS_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify({
        model,
        input: trimmed
      }),
      signal: controller.signal
    });
  } catch (error) {
    if (error instanceof Error && (error.name === 'AbortError' || error.message.toLowerCase().includes('abort'))) {
      throw new LyriaError('timeout', `Lyria generation timed out after ${timeoutMs}ms.`);
    }
    throw new LyriaError(
      'api_failure',
      error instanceof Error ? error.message : 'Lyria request failed.'
    );
  } finally {
    clearTimeout(timer);
  }

  const rawText = await response.text();
  let parsed: unknown = null;
  if (rawText.trim().length > 0) {
    try {
      parsed = JSON.parse(rawText) as unknown;
    } catch {
      if (!response.ok) {
        throw new LyriaError('api_failure', googleErrorMessage(null, response.status));
      }
      throw new LyriaError('malformed_response', 'Lyria returned non-JSON content.');
    }
  }

  if (!response.ok) {
    throw new LyriaError('api_failure', googleErrorMessage(parsed, response.status));
  }

  if (parsed == null) {
    throw new LyriaError('malformed_response', 'Lyria returned an empty response.');
  }

  return parseLyriaInteractionResponse(parsed, model);
}
