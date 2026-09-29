import type { CopilotApiMessage } from './types';

/**
 * Structural (not semantic) trimming of the agent's running conversation.
 *
 * Turns are delimited by user messages. The most recent `keepFullTurns` completed turns
 * stay verbatim. In older turns the raw tool arguments and tool results are dropped;
 * user messages and the assistant's own text stay, so the dialogue remains readable.
 * What those tools did is already reflected in the project state and the
 * "recent operation" block the model receives each round.
 *
 * Nothing here reads the meaning of any message.
 */
export function compactConversation(
  messages: readonly CopilotApiMessage[],
  keepFullTurns = 1
): CopilotApiMessage[] {
  const turnStarts: number[] = [];
  messages.forEach((m, i) => {
    if (m.role === 'user') turnStarts.push(i);
  });
  if (turnStarts.length <= keepFullTurns) return [...messages];
  const firstFull = turnStarts[turnStarts.length - keepFullTurns]!;

  const out: CopilotApiMessage[] = [];
  messages.forEach((m, i) => {
    if (i >= firstFull || m.role === 'user') {
      out.push(m);
      return;
    }
    if (m.role === 'assistant') {
      const text = typeof m.content === 'string' ? m.content.trim() : '';
      if (text) out.push({ role: 'assistant', content: text });
    }
    // role === 'tool' → dropped
  });
  return out;
}
