import { describe, expect, it, vi } from 'vitest';

import type { AIResponse, JsonValue } from '../../src/common/types';
import type { MusicPlanCompileInput } from '../../src/core-music/bridge/compileMusicPlan';
import { buildComposerRequest } from '../../src/core-music/composer/buildRequest';
import {
  attachLlmComposerToCreateSong,
  composeMusicalScore,
  parseComposerDirective,
} from '../../src/core-music/composer/composeScore';
import { SIMPLE_COMPOSER_SCORE } from '../../src/core-music/composer/fixture';
import type { ComposerRequest } from '../../src/core-music/composer/types';
import type { AirouterCompleteRequest, AirouterCompleteResult } from '../../src/ai/airouter/types';

const PLAN: MusicPlanCompileInput = {
  tempo: 82,
  key: 'G minor',
  genre: 'lofi',
  mood: 'emotional',
  structure: [{ section: 'verse', bars: 8 }],
  harmony: {
    progression: ['Gm', 'Eb', 'Cm', 'D'],
    rhythmPattern: 'simple',
  },
  tracks: [
    { type: 'drums' },
    { type: 'bass' },
    { type: 'chords', instrumentHint: 'feltPiano' },
    { type: 'melody' },
  ],
};

function chatResult(payload: unknown): AirouterCompleteResult {
  return {
    text: JSON.stringify(payload),
    model: 'anthropic/claude-sonnet-4',
    finishReason: 'stop',
    toolCalls: [],
  };
}

function baseRequest(mode: ComposerRequest['compositionMode']): ComposerRequest {
  return {
    ...buildComposerRequest({ userPrompt: 'a warm lofi verse', musicPlan: PLAN }),
    compositionMode: mode,
  };
}

function createSongResponse(): AIResponse {
  return {
    actions: [
      {
        type: 'create_song',
        parameters: {
          musicPlan: PLAN as unknown as JsonValue,
          thinkingSummary: 'lofi at 82 BPM',
        },
      },
    ],
    affectedBars: [],
    affectedTracks: [],
    changes: [],
    explanation: 'create a song',
    provider: 'anthropic',
    model: 'anthropic/claude-sonnet-4',
    thinkingSummary: 'lofi at 82 BPM',
  };
}

describe('parseComposerDirective', () => {
  it('strips a leading /composer token', () => {
    expect(parseComposerDirective('/composer generate a lofi beat')).toEqual({
      enabled: true,
      prompt: 'generate a lofi beat',
    });
  });

  it('leaves ordinary prompts unchanged', () => {
    expect(parseComposerDirective('generate a lofi beat')).toEqual({
      enabled: false,
      prompt: 'generate a lofi beat',
    });
  });
});

describe('composeMusicalScore', () => {
  it('calls the mocked AIRouter completeChat when mode is llm_composed', async () => {
    const completeChat = vi.fn(async (request: AirouterCompleteRequest) => {
      expect(request.jsonObject).toBe(true);
      expect(request.provider).toBe('anthropic');
      expect(request.messages[0]?.role).toBe('system');
      expect(request.messages[1]?.content).toContain('a warm lofi verse');
      expect(request.messages[1]?.content).toContain('ai-verse-0');
      expect(request.messages[1]?.content).toContain('"tempo": 82');
      return chatResult(SIMPLE_COMPOSER_SCORE);
    });

    const result = await composeMusicalScore(baseRequest('llm_composed'), {
      provider: 'anthropic',
      completeChat,
      musicPlan: PLAN,
    });

    expect(completeChat).toHaveBeenCalledTimes(1);
    expect(result.ok).toBe(true);
    expect(result.source).toBe('llm');
    expect(result.validation).toBe('ok');
    expect(result.score?.sections[0]?.id).toBe('ai-verse-0');
  });

  it('makes zero composer completeChat calls in algorithmic mode', async () => {
    const completeChat = vi.fn(async () => chatResult(SIMPLE_COMPOSER_SCORE));

    const result = await composeMusicalScore(baseRequest('algorithmic'), {
      provider: 'anthropic',
      completeChat,
      musicPlan: PLAN,
    });

    expect(completeChat).not.toHaveBeenCalled();
    expect(result.ok).toBe(false);
    expect(result.source).toBe('algorithmic');
    expect(result.validation).toBe('skipped');
    expect(result.score).toBeUndefined();
  });

  it('falls back without a fixture score when the provider fails', async () => {
    const completeChat = vi.fn(async () => {
      throw new Error('AIRouter 503');
    });

    const result = await composeMusicalScore(baseRequest('llm_composed'), {
      provider: 'anthropic',
      completeChat,
    });

    expect(completeChat).toHaveBeenCalledTimes(1);
    expect(result.ok).toBe(false);
    expect(result.source).toBe('fallback');
    expect(result.score).toBeUndefined();
    expect(result.reason).toContain('503');
  });
});

describe('attachLlmComposerToCreateSong', () => {
  it('does not call completeChat when the composer flag is off', async () => {
    const completeChat = vi.fn(async () => chatResult(SIMPLE_COMPOSER_SCORE));
    const response = createSongResponse();

    const next = await attachLlmComposerToCreateSong(response, {
      enabled: false,
      userPrompt: 'generate a lofi beat',
      provider: 'anthropic',
      completeChat,
    });

    expect(completeChat).not.toHaveBeenCalled();
    const plan = next.actions[0]?.parameters.musicPlan as MusicPlanCompileInput;
    expect(plan.compositionMode).toBeUndefined();
    expect(plan.composerScore).toBeUndefined();
  });

  it('attaches llm_composed ComposerScore when the provider returns valid JSON', async () => {
    const completeChat = vi.fn(async () => chatResult(SIMPLE_COMPOSER_SCORE));
    const response = createSongResponse();

    const next = await attachLlmComposerToCreateSong(response, {
      enabled: true,
      userPrompt: 'generate a lofi beat',
      provider: 'anthropic',
      completeChat,
    });

    expect(completeChat).toHaveBeenCalledTimes(1);
    const plan = next.actions[0]?.parameters.musicPlan as MusicPlanCompileInput;
    expect(plan.compositionMode).toBe('llm_composed');
    expect(plan.composerSource).toBe('llm');
    expect(plan.composerScore?.version).toBe(1);
    expect(next.thinkingSummary).toContain('COMPOSER_SOURCE=llm');
    expect(next.warnings?.some((warning) => warning.includes('Composer: AIRouter → Claude'))).toBe(true);
  });

  it('records fallback metadata and omits composerScore when validation fails', async () => {
    const completeChat = vi.fn(async () => chatResult({ not: 'a score' }));
    const response = createSongResponse();

    const next = await attachLlmComposerToCreateSong(response, {
      enabled: true,
      userPrompt: 'generate a lofi beat',
      provider: 'anthropic',
      completeChat,
    });

    const plan = next.actions[0]?.parameters.musicPlan as MusicPlanCompileInput;
    expect(plan.compositionMode).toBe('llm_composed');
    expect(plan.composerSource).toBe('fallback');
    expect(plan.composerScore).toBeUndefined();
    expect(plan.composerIssues?.[0]?.code).toBe('provider_failed');
    expect(next.thinkingSummary).toContain('COMPOSER_SOURCE=fallback');
  });
});
