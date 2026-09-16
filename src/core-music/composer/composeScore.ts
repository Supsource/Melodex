import { completeChat as defaultCompleteChat } from '../../ai/airouter/client';
import { COMPOSER_MAX_TOKENS, modelForProvider } from '../../ai/airouter/config';
import type { AirouterCompleteRequest, AirouterCompleteResult } from '../../ai/airouter/types';
import type { AIResponse, AiPlannerProvider, JsonValue } from '../../common/types';
import { extractJsonObject } from '../../music-ops/schema';
import type { ExistingTrackRef, MusicPlanCompileInput } from '../bridge/compileMusicPlan';
import { buildComposerRequest, composerUserMessage } from './buildRequest';
import { composerProviderLabel, COMPOSER_SYSTEM_PROMPT } from './prompt';
import { parseComposerScore } from './schema';
import type {
  ComposerIssue,
  ComposerRequest,
  ComposerScore,
  ComposerSource,
  CompositionMode,
} from './types';

export type CompleteChatFn = (request: AirouterCompleteRequest) => Promise<AirouterCompleteResult>;

export interface ComposeMusicalScoreOptions {
  provider: AiPlannerProvider;
  model?: string | null | undefined;
  completeChat?: CompleteChatFn | undefined;
  /** Full musicPlan JSON included in the user payload. */
  musicPlan?: unknown;
}

export interface ComposeMusicalScoreResult {
  ok: boolean;
  source: ComposerSource;
  score?: ComposerScore | undefined;
  reason?: string | undefined;
  provider: AiPlannerProvider;
  model: string;
  latencyMs: number;
  composerCallId: string;
  validation: 'ok' | 'skipped' | 'failed';
}

export interface AttachLlmComposerOptions {
  enabled: boolean;
  userPrompt: string;
  provider: AiPlannerProvider;
  model?: string | null | undefined;
  completeChat?: CompleteChatFn | undefined;
  existingTracks?: ExistingTrackRef[] | undefined;
  constraints?: string[] | undefined;
  preserve?: string[] | undefined;
  change?: string[] | undefined;
}

const PROVIDER_FALLBACK_TRACK = 'melody' as const;

export function parseComposerDirective(prompt: string): { enabled: boolean; prompt: string } {
  const match = prompt.match(/^\s*\/composer(?:\s+|$)/i);
  if (!match) {
    return { enabled: false, prompt };
  }
  const stripped = prompt.slice(match[0].length).trim();
  return { enabled: true, prompt: stripped.length > 0 ? stripped : 'generate a song' };
}

export function composerMarkerLine(source: ComposerSource, provider: AiPlannerProvider, reason?: string): string {
  if (source === 'llm') {
    return `COMPOSER_SOURCE=llm | Composer: AIRouter → ${composerProviderLabel(provider)}`;
  }
  if (source === 'fallback') {
    return `COMPOSER_SOURCE=fallback | Composer: algorithmic fallback${reason ? ` (${reason})` : ''}`;
  }
  if (source === 'fixture') {
    return 'COMPOSER_SOURCE=fixture | Composer: test fixture';
  }
  return 'COMPOSER_SOURCE=algorithmic | Composer: engines';
}

function parseComposerPayload(text: string): unknown {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    try {
      return extractJsonObject(trimmed);
    } catch {
      return null;
    }
  }
}

function providerIssue(sectionId: string, message: string): ComposerIssue {
  return {
    sectionId,
    track: PROVIDER_FALLBACK_TRACK,
    code: 'provider_failed',
    message,
    severity: 'syntax',
  };
}

function asMusicPlan(value: unknown): MusicPlanCompileInput | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  const harmony = row.harmony;
  if (
    typeof row.tempo !== 'number' ||
    typeof row.key !== 'string' ||
    typeof row.genre !== 'string' ||
    typeof row.mood !== 'string' ||
    !Array.isArray(row.structure) ||
    !Array.isArray(row.tracks) ||
    !harmony ||
    typeof harmony !== 'object' ||
    !Array.isArray((harmony as { progression?: unknown }).progression)
  ) {
    return null;
  }
  return row as unknown as MusicPlanCompileInput;
}

function stampPlan(
  plan: MusicPlanCompileInput,
  patch: {
    compositionMode: CompositionMode;
    composerSource: ComposerSource;
    composerScore?: ComposerScore;
    composerIssues?: ComposerIssue[];
  },
): MusicPlanCompileInput {
  const next: MusicPlanCompileInput = {
    ...plan,
    compositionMode: patch.compositionMode,
    composerSource: patch.composerSource,
  };
  if (patch.composerScore) next.composerScore = patch.composerScore;
  if (patch.composerIssues && patch.composerIssues.length > 0) next.composerIssues = patch.composerIssues;
  return next;
}

function appendMarker(existing: string | undefined, marker: string): string {
  if (!existing || existing.trim().length === 0) return marker;
  if (existing.includes('COMPOSER_SOURCE=')) return existing;
  return `${existing} ${marker}`;
}

/**
 * Calls the existing AIRouter `completeChat` path. Does not use the test fixture.
 * Algorithmic mode makes zero network calls.
 */
export async function composeMusicalScore(
  request: ComposerRequest,
  options: ComposeMusicalScoreOptions,
): Promise<ComposeMusicalScoreResult> {
  const composerCallId = crypto.randomUUID();
  const model = modelForProvider(options.provider, options.model);
  const chat = options.completeChat ?? defaultCompleteChat;

  if (request.compositionMode !== 'llm_composed') {
    console.log('[Composer] skipped', {
      composerCallId,
      compositionMode: request.compositionMode,
      reason: 'compositionMode is not llm_composed',
    });
    console.log(`[Composer] ${composerMarkerLine('algorithmic', options.provider)}`);
    return {
      ok: false,
      source: 'algorithmic',
      reason: 'compositionMode is not llm_composed',
      provider: options.provider,
      model,
      latencyMs: 0,
      composerCallId,
      validation: 'skipped',
    };
  }

  console.log('[Composer] started', {
    composerCallId,
    provider: options.provider,
    model,
    compositionMode: request.compositionMode,
    sections: request.sections.map((section) => section.id),
    tracks: request.tracks.map((track) => track.role),
  });

  const started = Date.now();
  try {
    const result = await chat({
      provider: options.provider,
      model,
      maxTokens: COMPOSER_MAX_TOKENS,
      jsonObject: true,
      temperature: 0.4,
      messages: [
        { role: 'system', content: COMPOSER_SYSTEM_PROMPT },
        { role: 'user', content: composerUserMessage(request, options.musicPlan ?? null) },
      ],
    });
    const latencyMs = Date.now() - started;
    console.log('[Composer] response received', {
      composerCallId,
      provider: options.provider,
      model: result.model || model,
      latencyMs,
      finishReason: result.finishReason,
      requestId: null,
    });

    const payload = parseComposerPayload(result.text);
    const score = payload ? parseComposerScore(payload) : null;
    if (!score) {
      const reason = payload ? 'ComposerScore Zod validation failed' : 'composer response was not JSON';
      console.log('[Composer] validation failed', { composerCallId, reason, latencyMs });
      console.log(`[Composer] ${composerMarkerLine('fallback', options.provider, reason)}`);
      return {
        ok: false,
        source: 'fallback',
        reason,
        provider: options.provider,
        model: result.model || model,
        latencyMs,
        composerCallId,
        validation: 'failed',
      };
    }

    console.log('[Composer] validation ok', {
      composerCallId,
      latencyMs,
      sections: score.sections.map((section) => section.id),
    });
    console.log(`[Composer] ${composerMarkerLine('llm', options.provider)}`);
    return {
      ok: true,
      source: 'llm',
      score,
      provider: options.provider,
      model: result.model || model,
      latencyMs,
      composerCallId,
      validation: 'ok',
    };
  } catch (error) {
    const latencyMs = Date.now() - started;
    const reason = error instanceof Error ? error.message : 'composer provider failed';
    console.log('[Composer] provider failure', { composerCallId, reason, latencyMs });
    console.log(`[Composer] ${composerMarkerLine('fallback', options.provider, reason)}`);
    return {
      ok: false,
      source: 'fallback',
      reason,
      provider: options.provider,
      model,
      latencyMs,
      composerCallId,
      validation: 'failed',
    };
  }
}

/**
 * After interpretPrompt, optionally compose MPN and attach it to create_song.musicPlan.
 * Default create_song is unchanged unless `enabled` is true.
 */
export async function attachLlmComposerToCreateSong(
  response: AIResponse,
  options: AttachLlmComposerOptions,
): Promise<AIResponse> {
  if (!options.enabled) {
    return response;
  }

  const action = response.actions.find((entry) => entry.type === 'create_song');
  if (!action) {
    return response;
  }

  const plan = asMusicPlan(action.parameters.musicPlan);
  if (!plan) {
    console.log('[Composer] skipped', { reason: 'create_song has no musicPlan' });
    return response;
  }

  const request = buildComposerRequest({
    userPrompt: options.userPrompt,
    musicPlan: plan,
    existingTracks: options.existingTracks,
    constraints: options.constraints,
    preserve: options.preserve,
    change: options.change,
  });

  const composed = await composeMusicalScore(request, {
    provider: options.provider,
    model: options.model,
    completeChat: options.completeChat,
    musicPlan: plan,
  });

  const marker = composerMarkerLine(composed.source === 'llm' ? 'llm' : 'fallback', options.provider, composed.reason);
  const nextPlan = composed.ok && composed.score
    ? stampPlan(plan, {
      compositionMode: 'llm_composed',
      composerSource: 'llm',
      composerScore: composed.score,
    })
    : stampPlan(plan, {
      compositionMode: 'llm_composed',
      composerSource: 'fallback',
      composerIssues: [providerIssue(request.sections[0]?.id ?? 'unknown', composed.reason ?? 'composer failed')],
    });

  action.parameters.musicPlan = nextPlan as unknown as JsonValue;

  const thinking = typeof action.parameters.thinkingSummary === 'string'
    ? action.parameters.thinkingSummary
    : response.thinkingSummary;
  action.parameters.thinkingSummary = appendMarker(thinking, marker);
  response.thinkingSummary = appendMarker(response.thinkingSummary, marker);
  response.warnings = [...(response.warnings ?? []), marker];
  return response;
}
