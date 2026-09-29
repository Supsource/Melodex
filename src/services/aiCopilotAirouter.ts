import { completeChatStream, toAirouterMessages, toOpenAiTools } from '../ai/airouter/client';
import { COPILOT_MAX_TOKENS, isAirouterConfigured, modelForProvider } from '../ai/airouter/config';
import {
  buildProjectSnapshot,
  COPILOT_TOOL_SYSTEM_PROMPT,
  DAW_TOOLS
} from '../common/aiCopilotShared';
import type { AiPlannerProvider, CopilotApiMessage, CopilotToolCall, MusicProject } from '../common/types';

// NOTE: model/provider come from the AIRouter configuration
// (`modelForProvider` in `src/ai/airouter/config.ts`), which respects
// user preferences and env overrides. Product code must not hardcode a
// provider — call `modelForProvider(provider)` when you need a fallback.

export type CopilotStreamChunk =
  | { type: 'text_delta'; text: string }
  | { type: 'message_stop'; stopReason: string | null };

export function assistantMessageFromRound(
  assistantText: string,
  toolUses: Array<{ id: string; name: string; input: Record<string, unknown> }>
): CopilotApiMessage {
  const tool_calls: CopilotToolCall[] = toolUses.map((tool) => ({
    id: tool.id,
    type: 'function',
    function: {
      name: tool.name,
      arguments: JSON.stringify(tool.input ?? {})
    }
  }));
  return {
    role: 'assistant',
    content: assistantText || null,
    ...(tool_calls.length > 0 ? { tool_calls } : {})
  };
}

export async function runCopilotRound(options: {
  project: MusicProject;
  messages: CopilotApiMessage[];
  onStream: (chunk: CopilotStreamChunk) => void;
  provider?: AiPlannerProvider;
  model?: string | null;
}): Promise<{
  stopReason: string | null;
  assistantText: string;
  toolUses: Array<{ id: string; name: string; input: Record<string, unknown> }>;
  model: string;
  content: CopilotApiMessage;
}> {
  if (!isAirouterConfigured()) {
    throw new Error('AIRouter is not configured. Set AIROUTER_API_KEY in .env.');
  }

  const provider = options.provider ?? 'anthropic';
  const model = options.model?.trim() || modelForProvider(provider);
  const selectedRaw = options.project.metadata?.copilotSelectedClipIds;
  const selectedClipIds = Array.isArray(selectedRaw)
    ? new Set(selectedRaw.filter((id): id is string => typeof id === 'string'))
    : null;
  const snapshot = selectedClipIds
    ? buildProjectSnapshot(options.project, { selectedClipIds })
    : buildProjectSnapshot(options.project);
  const system = `${COPILOT_TOOL_SYSTEM_PROMPT}\n\n${snapshot}`;

  const result = await completeChatStream({
    provider,
    model,
    maxTokens: COPILOT_MAX_TOKENS,
    tools: toOpenAiTools(
      DAW_TOOLS.map((tool) => ({
        name: tool.name,
        ...(tool.description ? { description: tool.description } : {}),
        input_schema: tool.input_schema as Record<string, unknown>
      }))
    ),
    messages: [
      { role: 'system', content: system },
      ...toAirouterMessages(options.messages)
    ],
    onTextDelta: (text) => {
      options.onStream({ type: 'text_delta', text });
    }
  });

  const stopReason = result.finishReason === 'tool_calls' ? 'tool_use' : (result.finishReason ?? 'stop');
  options.onStream({ type: 'message_stop', stopReason });

  const assistantText = result.text;
  const toolUses = result.toolCalls;
  return {
    stopReason,
    assistantText,
    toolUses,
    model: result.model || model,
    content: assistantMessageFromRound(assistantText, toolUses)
  };
}
