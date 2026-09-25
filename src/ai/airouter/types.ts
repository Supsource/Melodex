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

export interface AirouterChatMessage {
  role: AirouterRole;
  content: string | null;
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
  signal?: AbortSignal;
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
}

export interface AirouterLogEntry {
  provider: AiPlannerProvider;
  model: string;
  ok: boolean;
  status: number | null;
  latencyMs: number;
  retryCount: number;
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
