import Anthropic from '@anthropic-ai/sdk';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  buildProjectSnapshot,
  COPILOT_TOOL_SYSTEM_PROMPT,
  DAW_TOOLS
} from '../common/aiCopilotShared';
import type { MusicProject } from '../common/types';
import { authorizationHeaderRecord } from '../main/services/authManager';

export const COPILOT_ANTHROPIC_MODEL = 'claude-3-5-haiku-latest';

export type CopilotStreamChunk =
  | { type: 'text_delta'; text: string }
  | { type: 'message_stop'; stopReason: Anthropic.Messages.Message['stop_reason'] };

export interface CopilotToolInvocation {
  id: string;
  name: string;
  input: Record<string, unknown>;
}

function readEnvFileValue(key: string): string | undefined {
  const envPath = resolve(process.cwd(), '.env');

  if (!existsSync(envPath)) {
    return undefined;
  }

  const content = readFileSync(envPath, 'utf8');

  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();

    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    const i = trimmed.indexOf('=');

    if (i === -1) {
      continue;
    }

    const k = trimmed.slice(0, i).trim();

    if (k !== key) {
      continue;
    }

    return trimmed
      .slice(i + 1)
      .trim()
      .replace(/^['"]|['"]$/g, '');
  }

  return undefined;
}

export function getAnthropicApiKey(): string | undefined {
  return process.env.ANTHROPIC_API_KEY ?? readEnvFileValue('ANTHROPIC_API_KEY');
}

function toAnthropicTools(): Anthropic.Tool[] {
  return DAW_TOOLS.map(
    (t) =>
      ({
        name: t.name,
        description: t.description ?? '',
        input_schema: t.input_schema
      }) as Anthropic.Tool
  );
}

export function extractTextFromContent(content: Anthropic.ContentBlock[]): string {
  return content
    .filter((b): b is Anthropic.TextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('');
}

export function extractToolUses(content: Anthropic.ContentBlock[]): CopilotToolInvocation[] {
  const out: CopilotToolInvocation[] = [];
  for (const block of content) {
    if (block.type === 'tool_use') {
      out.push({
        id: block.id,
        name: block.name,
        input: (block.input ?? {}) as Record<string, unknown>
      });
    }
  }
  return out;
}

/** Single Claude Messages API round with streaming (used repeatedly by renderer for tool loops). */
export async function runAnthropicCopilotRound(options: {
  project: MusicProject;
  messages: Anthropic.MessageParam[];
  onStream: (chunk: CopilotStreamChunk) => void;
  model?: string;
}): Promise<Anthropic.Messages.Message> {
  const apiKey = getAnthropicApiKey();
  if (!apiKey) {
    throw new Error('ANTHROPIC_API_KEY is not configured.');
  }

  const authHeaders = authorizationHeaderRecord();
  const client = new Anthropic({
    apiKey,
    ...(Object.keys(authHeaders).length > 0 ? { defaultHeaders: authHeaders } : {})
  });
  const tools = toAnthropicTools();
  const selectedRaw = options.project.metadata?.copilotSelectedClipIds;
  const selectedClipIds = Array.isArray(selectedRaw)
    ? new Set(selectedRaw.filter((id): id is string => typeof id === 'string'))
    : null;
  const snapshot = selectedClipIds
    ? buildProjectSnapshot(options.project, { selectedClipIds })
    : buildProjectSnapshot(options.project);
  const system = `${COPILOT_TOOL_SYSTEM_PROMPT}\n\n${snapshot}`;
  const model = options.model ?? COPILOT_ANTHROPIC_MODEL;

  const stream = await client.messages.stream({
    model,
    max_tokens: 8192,
    system,
    tools,
    messages: options.messages
  });

  for await (const event of stream) {
    if (
      event.type === 'content_block_delta' &&
      event.delta.type === 'text_delta' &&
      'text' in event.delta
    ) {
      options.onStream({ type: 'text_delta', text: event.delta.text });
    }
  }

  const final = await stream.finalMessage();
  options.onStream({ type: 'message_stop', stopReason: final.stop_reason });
  return final;
}
