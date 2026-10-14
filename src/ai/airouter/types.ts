import type { AiPlannerProvider } from '../../common/types';

export type AirouterRole = 'system' | 'user' | 'assistant' | 'tool';

export interface AirouterToolCallDelta {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
}

/** Text block; `cache_control` marks the end of a cacheable prefix (Anthropic prompt caching). */
export interface AirouterTextBlock {
  type: 'text';
  text: string;
  cache_control?: { type: 'ephemeral' };
}

export interface AirouterChatMessage {
  role: AirouterRole;
  content: string | null | AirouterTextBlock[];
  tool_calls?: AirouterToolCallDelta[];
  tool_call_id?: string;
}

export interface AirouterTool {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface AirouterCompleteRequest {
  provider: AiPlannerProvider;
  model: string;
  messages: AirouterChatMessage[];
  maxTokens: number;
  jsonObject?: boolean;
  tools?: AirouterTool[];
  temperature?: number;
  onTextDelta?: (text: string) => void;
  /** Defaults to AIROUTER_MAX_ATTEMPTS. Planner fallback sets this to 1. */
  maxAttempts?: number;
  /** 1-based musical-planner attempt. Present only for [AI PLAN] logs. */
  planAttempt?: number;
}

export interface AirouterToolCall {
  id: string;
  name: string;
  input: Record<string, unknown>;
}

export interface AirouterCompleteResult {
  text: string;
  model: string;
  finishReason: string | null;
  toolCalls: AirouterToolCall[];
  /** Provider-reported token usage for this request, when the gateway returns it. */
  usage?: { promptTokens: number; completionTokens: number; cachedTokens?: number; costUsd?: number };
}

export interface AirouterLogEntry {
  provider: AiPlannerProvider;
  model: string;
  ok: boolean;
  status: number | null;
  latencyMs: number;
  retryCount: number;
  usage?: AirouterCompleteResult['usage'];
}

export class AirouterRequestError extends Error {
  readonly status: number;
  readonly retryable: boolean;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'AirouterRequestError';
    this.status = status;
    this.retryable = status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
  }
}
