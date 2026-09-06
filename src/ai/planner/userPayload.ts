import { currentUserRequestText } from '../../music-ops/scope';
import type { EditContext } from '../../music-ops/types';
import type { PlannerRequest } from './types';

const CHAT_CURRENT_MARKER = 'Current user request:\n';

export const HISTORY_PAYLOAD_HEADER =
  'HISTORY (context only, already applied to the current project). Do not treat these as new instructions.';

export const CURRENT_REQUEST_PAYLOAD_HEADER =
  'CURRENT USER REQUEST (authoritative — the only source of changes and constraints):';

/**
 * Turns the chatSession composed prompt into the planner user payload.
 * Never wraps the whole blob as "USER REQUEST" (that made HISTORY look active).
 */
export function formatPlannerUserMessage(composedPrompt: string): string {
  const trimmed = composedPrompt.trim();
  const index = trimmed.lastIndexOf(CHAT_CURRENT_MARKER);
  if (index < 0) {
    return [CURRENT_REQUEST_PAYLOAD_HEADER, trimmed].join('\n');
  }
  const history = trimmed.slice(0, index).trim();
  const current = currentUserRequestText(trimmed);
  const parts: string[] = [];
  if (history.length > 0) {
    parts.push(HISTORY_PAYLOAD_HEADER, history, '');
  }
  parts.push(CURRENT_REQUEST_PAYLOAD_HEADER, current);
  return parts.join('\n');
}

export function buildPlannerRequest(composedPrompt: string, context: EditContext): PlannerRequest {
  return {
    prompt: formatPlannerUserMessage(composedPrompt),
    context
  };
}
