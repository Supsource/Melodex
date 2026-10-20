import {
  AIROUTER_BACKOFF_MS,
  AIROUTER_MAX_ATTEMPTS,
  airouterNotConfiguredMessage,
  getAirouterApiKey,
  getAirouterBaseUrl,
  getAirouterFetch,
  isAirouterRuntimeActive
} from './config';
import { safePlannerErrorText } from './plannerAttempt';
import {
  AirouterRequestError,
  type AirouterChatMessage,
  type AirouterCompleteRequest,
  type AirouterCompleteResult,
  type AirouterLogEntry,
  type AirouterTool,
  type AirouterToolCall,
  type AirouterToolCallDelta
} from './types';

export type AirouterFetch = (input: string, init: RequestInit) => Promise<Response>;

export interface AirouterClientDeps {
  fetchImpl?: AirouterFetch;
  sleep?: (ms: number) => Promise<void>;
  nowMs?: () => number;
  log?: (entry: AirouterLogEntry) => void;
  getKey?: () => string | undefined;
  getBaseUrl?: () => string;
}

const TRANSIENT_STATUS = new Set([429, 500, 502, 503, 504]);

function defaultLog(entry: AirouterLogEntry): void {
  console.log('[AIRouter]', {
    provider: entry.provider,
    model: entry.model,
    ok: entry.ok,
    status: entry.status,
    latencyMs: entry.latencyMs,
    retryCount: entry.retryCount,
    ...(entry.usage ? { promptTokens: entry.usage.promptTokens, completionTokens: entry.usage.completionTokens, cachedTokens: entry.usage.cachedTokens ?? 0 } : {})
  });
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function parseRetryAfterMs(header: string | null): number | undefined {
  if (!header) {
    return undefined;
  }
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.round(seconds * 1000);
  }
  return undefined;
}

function backoffMs(attempt: number, retryAfterMs?: number): number {
  if (retryAfterMs !== undefined) {
    return Math.min(Math.max(retryAfterMs, 300), 3000);
  }
  return AIROUTER_BACKOFF_MS[Math.min(attempt - 1, AIROUTER_BACKOFF_MS.length - 1)] ?? 800;
}

function isUnsupportedJsonObject(status: number, message: string): boolean {
  if (status !== 400) {
    return false;
  }
  const lowered = message.toLowerCase();
  return (
    lowered.includes('response_format') ||
    lowered.includes('json_object') ||
    lowered.includes('json mode') ||
    lowered.includes('json_schema')
  );
}

function textFromContent(content: unknown): string {
  if (typeof content === 'string') {
    return content;
  }
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === 'string' ? part : (part as { text?: string })?.text ?? ''))
      .join('\n');
  }
  return '';
}

function parseToolInput(raw: string): Record<string, unknown> {
  try {
    const value = JSON.parse(raw || '{}') as unknown;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
    return {};
  } catch {
    return {};
  }
}

/** Provider function names must match ^[a-zA-Z0-9_-]{1,64}$; DAW tool names may contain dots. */
export function encodeToolName(name: string): string {
  return name.replace(/\./g, '_dot_');
}
export function decodeToolName(name: string): string {
  return name.replace(/_dot_/g, '.');
}

function toolCallsFromMessage(toolCalls: unknown): AirouterToolCall[] {
  if (!Array.isArray(toolCalls)) {
    return [];
  }
  const out: AirouterToolCall[] = [];
  for (const raw of toolCalls) {
    const item = raw as {
      id?: string;
      function?: { name?: string; arguments?: string };
    };
    const id = typeof item.id === 'string' ? item.id : '';
    const name = typeof item.function?.name === 'string' ? item.function.name : '';
    if (!id || !name) {
      continue;
    }
    out.push({
      id,
      name: decodeToolName(name),
      input: parseToolInput(item.function?.arguments ?? '{}')
    });
  }
  return out;
}

export function toOpenAiTools(
  tools: Array<{ name: string; description?: string; input_schema: Record<string, unknown> }>
): AirouterTool[] {
  return tools.map((tool) => ({
    type: 'function',
    function: {
      name: encodeToolName(tool.name),
      description: tool.description ?? '',
      parameters: tool.input_schema
    }
  }));
}

function errorMessageForStatus(status: number, detail: string): string {
  if (isAirouterRuntimeActive()) {
    if (status === 401 || status === 403) {
      return `Sign in to use Cloud AI.${detail}`;
    }
    if (status === 402) {
      return `You do not have enough credits for this Cloud AI request.${detail}`;
    }
    if (status === 429) {
      return `Cloud AI is rate-limited. Try again shortly.${detail}`;
    }
    if (status === 503) {
      return `Cloud AI is unavailable.${detail}`;
    }
    if (status === 504) {
      return `Cloud AI timed out.${detail}`;
    }
    return `Cloud AI request failed (${status}).${detail}`;
  }
  if (status === 401 || status === 403) {
    return `AIRouter API key is invalid or disabled. Update AIROUTER_API_KEY in .env.${detail}`;
  }
  if (status === 402) {
    return `AIRouter credits are insufficient.${detail}`;
  }
  if (status === 429) {
    return `AIRouter request failed with 429 (rate limit).${detail}`;
  }
  return `AIRouter request failed with ${status}.${detail}`;
}

interface ChatCompletionsPayload {
  model?: string;
  choices?: Array<{
    finish_reason?: string | null;
    delta?: {
      content?: string | null;
      tool_calls?: Array<{
        index?: number;
        id?: string;
        type?: string;
        function?: { name?: string; arguments?: string };
      }>;
    };
    message?: {
      content?: unknown;
      tool_calls?: unknown;
    };
  }>;
  error?: { message?: string; type?: string };
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    prompt_tokens_details?: { cached_tokens?: number };
    total_cost?: number;
  };
}

function usageFromPayload(payload: ChatCompletionsPayload): AirouterCompleteResult['usage'] {
  const u = payload.usage;
  if (!u || typeof u.prompt_tokens !== 'number') return undefined;
  const cached = u.prompt_tokens_details?.cached_tokens;
  return {
    promptTokens: u.prompt_tokens,
    completionTokens: u.completion_tokens ?? 0,
    ...(typeof cached === 'number' ? { cachedTokens: cached } : {}),
    ...(typeof u.total_cost === 'number' ? { costUsd: u.total_cost } : {})
  };
}

function resultFromPayload(payload: ChatCompletionsPayload, fallbackModel: string): AirouterCompleteResult {
  const choice = payload.choices?.[0];
  const text = textFromContent(choice?.message?.content).trim();
  return {
    text,
    model: payload.model || fallbackModel,
    finishReason: choice?.finish_reason ?? null,
    toolCalls: toolCallsFromMessage(choice?.message?.tool_calls),
    ...(usageFromPayload(payload) ? { usage: usageFromPayload(payload)! } : {})
  };
}

async function readErrorDetail(response: Response): Promise<string> {
  try {
    const payload = (await response.json()) as ChatCompletionsPayload;
    const message = payload.error?.message ?? '';
    return message ? ` — ${message}` : '';
  } catch {
    return '';
  }
}

async function parseSseStream(
  response: Response,
  onTextDelta?: (text: string) => void
): Promise<AirouterCompleteResult> {
  if (!response.body) {
    throw new AirouterRequestError('AIRouter stream returned an empty body.', 502);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let text = '';
  let model = '';
  let finishReason: string | null = null;
  let usage: AirouterCompleteResult['usage'];
  const toolAcc = new Map<number, { id: string; name: string; arguments: string }>();

  const consumeData = (data: string): void => {
    if (!data || data === '[DONE]') {
      return;
    }
    let payload: ChatCompletionsPayload;
    try {
      payload = JSON.parse(data) as ChatCompletionsPayload;
    } catch {
      return;
    }
    if (payload.error) {
      throw new AirouterRequestError(
        `AIRouter upstream error: ${payload.error.message || payload.error.type || 'unknown'}`,
        502
      );
    }
    if (typeof payload.model === 'string' && payload.model.length > 0) {
      model = payload.model;
    }
    usage = usageFromPayload(payload) ?? usage;
    const choice = payload.choices?.[0];
    if (!choice) {
      return;
    }
    if (choice.finish_reason) {
      finishReason = choice.finish_reason;
    }
    const deltaText = choice.delta?.content;
    if (typeof deltaText === 'string' && deltaText.length > 0) {
      text += deltaText;
      onTextDelta?.(deltaText);
    }
    for (const call of choice.delta?.tool_calls ?? []) {
      const index = typeof call.index === 'number' ? call.index : 0;
      const current = toolAcc.get(index) ?? { id: '', name: '', arguments: '' };
      if (typeof call.id === 'string' && call.id.length > 0) {
        current.id = call.id;
      }
      if (typeof call.function?.name === 'string' && call.function.name.length > 0) {
        current.name = call.function.name;
      }
      if (typeof call.function?.arguments === 'string') {
        current.arguments += call.function.arguments;
      }
      toolAcc.set(index, current);
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    buffer += decoder.decode(value, { stream: true });
    const blocks = buffer.split('\n\n');
    buffer = blocks.pop() ?? '';
    for (const block of blocks) {
      for (const line of block.split('\n')) {
        const trimmed = line.trim();
        if (trimmed.startsWith('data:')) {
          const data = trimmed.slice(5).trim();
          if (data === '[DONE]') {
            continue;
          }
          consumeData(data);
        }
      }
    }
  }

  if (buffer.trim()) {
    for (const line of buffer.split('\n')) {
      const trimmed = line.trim();
      if (trimmed.startsWith('data:')) {
        const data = trimmed.slice(5).trim();
        if (data !== '[DONE]') {
          consumeData(data);
        }
      }
    }
  }

  const toolCalls: AirouterToolCall[] = [...toolAcc.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, call]) => ({
      id: call.id,
      name: decodeToolName(call.name),
      input: parseToolInput(call.arguments)
    }))
    .filter((call) => call.id && call.name);

  return {
    text: text.trim(),
    model,
    finishReason,
    toolCalls,
    ...(usage ? { usage } : {})
  };
}

function buildRequestBody(
  request: AirouterCompleteRequest,
  useJsonObject: boolean,
  stream: boolean
): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model: request.model,
    messages: request.messages,
    max_tokens: request.maxTokens,
    stream,
    ...(stream ? { stream_options: { include_usage: true } } : {})
  };
  if (typeof request.temperature === 'number') {
    body.temperature = request.temperature;
  }
  if (useJsonObject) {
    body.response_format = { type: 'json_object' };
  }
  if (request.tools && request.tools.length > 0) {
    body.tools = request.tools;
  }
  return body;
}

export function createAirouterClient(deps: AirouterClientDeps = {}) {
  const fetchImpl: AirouterFetch =
    deps.fetchImpl ??
    ((input, init) => {
      const runtimeFetch = getAirouterFetch();
      return (runtimeFetch ?? globalThis.fetch)(input, init);
    });
  const sleep = deps.sleep ?? defaultSleep;
  const nowMs = deps.nowMs ?? (() => Date.now());
  const log = deps.log ?? defaultLog;
  const getKey = deps.getKey ?? getAirouterApiKey;
  const getBaseUrl = deps.getBaseUrl ?? getAirouterBaseUrl;

  function logPlan(line: string): void {
    if (requestPlanAttempt === undefined) {
      return;
    }
    console.log(line);
  }

  let requestPlanAttempt: number | undefined;

  async function send(request: AirouterCompleteRequest, stream: boolean): Promise<AirouterCompleteResult> {
    const apiKey = getKey();
    if (!apiKey) {
      throw new AirouterRequestError(airouterNotConfiguredMessage(), 401);
    }

    requestPlanAttempt = request.planAttempt;
    const started = nowMs();
    let useJsonObject = Boolean(request.jsonObject) && !(request.tools && request.tools.length > 0);
    let lastStatus: number | null = null;
    let lastDetail = '';

    if (request.planAttempt !== undefined) {
      console.log(`[AI PLAN] attempt=${request.planAttempt} model=${request.model}`);
      console.log('[AI PLAN] request started');
    }

    const maxAttempts = Math.max(1, request.maxAttempts ?? AIROUTER_MAX_ATTEMPTS);
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      let response: Response;
      try {
        response = await fetchImpl(`${getBaseUrl()}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`
          },
          body: JSON.stringify(buildRequestBody(request, useJsonObject, stream))
        });
      } catch (error) {
        lastStatus = 504;
        lastDetail = '';
        const reason = safePlannerErrorText(error instanceof Error ? error.message : 'network');
        logPlan(`[AI PLAN] request failed status=504 error=${reason || 'network'}`);
        if (attempt < maxAttempts) {
          await sleep(backoffMs(attempt));
          continue;
        }
        throw new AirouterRequestError(
          errorMessageForStatus(504, ''),
          504
        );
      }

      lastStatus = response.status;
      logPlan(`[AI PLAN] response status=${response.status}`);

      if (response.ok) {
        const result = stream
          ? await parseSseStream(response, request.onTextDelta)
          : resultFromPayload((await response.json()) as ChatCompletionsPayload, request.model);
        log({
          provider: request.provider,
          model: request.model,
          ok: true,
          status: response.status,
          latencyMs: nowMs() - started,
          retryCount: attempt - 1,
          ...(result.usage ? { usage: result.usage } : {})
        });
        return {
          ...result,
          model: result.model || request.model
        };
      }

      const detail = await readErrorDetail(response);
      lastDetail = detail;

      if (useJsonObject && isUnsupportedJsonObject(response.status, detail)) {
        useJsonObject = false;
        continue;
      }

      if (response.status === 401 || response.status === 403) {
        log({
          provider: request.provider,
          model: request.model,
          ok: false,
          status: response.status,
          latencyMs: nowMs() - started,
          retryCount: attempt - 1
        });
        const authError = new AirouterRequestError(errorMessageForStatus(response.status, detail), response.status);
        logPlan(`[AI PLAN] request failed status=${response.status} error=${safePlannerErrorText(authError.message)}`);
        throw authError;
      }

      if (TRANSIENT_STATUS.has(response.status) && attempt < maxAttempts) {
        const retryAfterMs = parseRetryAfterMs(response.headers.get('retry-after'));
        await sleep(backoffMs(attempt, retryAfterMs));
        continue;
      }

      log({
        provider: request.provider,
        model: request.model,
        ok: false,
        status: response.status,
        latencyMs: nowMs() - started,
        retryCount: attempt - 1
      });
      const failed = new AirouterRequestError(errorMessageForStatus(response.status, detail), response.status);
      logPlan(`[AI PLAN] request failed status=${response.status} error=${safePlannerErrorText(failed.message)}`);
      throw failed;
    }

    log({
      provider: request.provider,
      model: request.model,
      ok: false,
      status: lastStatus,
      latencyMs: nowMs() - started,
      retryCount: maxAttempts - 1
    });
    throw new AirouterRequestError(
      errorMessageForStatus(lastStatus ?? 500, lastDetail),
      lastStatus ?? 500
    );
  }

  return {
    complete(request: AirouterCompleteRequest): Promise<AirouterCompleteResult> {
      return send(request, false);
    },
    completeStream(request: AirouterCompleteRequest): Promise<AirouterCompleteResult> {
      return send(request, true);
    }
  };
}

const defaultClient = createAirouterClient();

export function completeChat(request: AirouterCompleteRequest): Promise<AirouterCompleteResult> {
  return defaultClient.complete(request);
}

export function completeChatStream(request: AirouterCompleteRequest): Promise<AirouterCompleteResult> {
  return defaultClient.completeStream(request);
}

export function toAirouterMessages(
  messages: Array<{
    role: string;
    content?: unknown;
    tool_calls?: AirouterToolCallDelta[];
    tool_call_id?: string;
  }>
): AirouterChatMessage[] {
  const out: AirouterChatMessage[] = [];
  for (const message of messages) {
    if (
      message.role !== 'system' &&
      message.role !== 'user' &&
      message.role !== 'assistant' &&
      message.role !== 'tool'
    ) {
      continue;
    }
    const content =
      typeof message.content === 'string' || message.content === null
        ? message.content
        : textFromContent(message.content);
    out.push({
      role: message.role,
      content,
      ...(message.tool_calls && message.tool_calls.length > 0
        ? {
            tool_calls: message.tool_calls.map((c) => ({
              ...c,
              function: c.function ? { ...c.function, name: encodeToolName(c.function.name ?? '') } : c.function
            }))
          }
        : {}),
      ...(typeof message.tool_call_id === 'string' ? { tool_call_id: message.tool_call_id } : {})
    });
  }
  return out;
}
