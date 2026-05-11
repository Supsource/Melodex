import type { WebSearchResultItem } from './types';

/**
 * If the message contains `@web …`, returns the substring after `@web` (trimmed).
 * Matching is non-greedy from the directive to end of message.
 */
export function parseAtWebDirective(message: string): string | null {
  const trimmed = message.trim();
  const m = trimmed.match(/@web\s+([\s\S]+)/i);
  if (!m) {
    return null;
  }
  const q = m[1]?.trim();
  return q && q.length > 0 ? q : null;
}

/** Body sent to Claude / interpreter when `@web` was used and search returned hits. */
export function buildPromptWithWebResults(
  originalUserMessage: string,
  query: string,
  results: WebSearchResultItem[],
  error?: string
): string {
  if (error) {
    return [
      `Web search could not retrieve results: ${error}`,
      '',
      `Now answer the user's question using these results where relevant, or general knowledge if none apply.`,
      `User: ${originalUserMessage}`
    ].join('\n');
  }

  if (results.length === 0) {
    return [
      `Web search returned no results for "${query}".`,
      '',
      `Now answer the user's question if you still can.`,
      `User: ${originalUserMessage}`
    ].join('\n');
  }

  const numbered = results.map(
    (r, i) => `${i + 1}. [${r.title}](${r.url}): ${r.snippet ?? ''}`
  );

  return [
    `Web search results for "${query}":`,
    ...numbered,
    '',
    `Now answer the user's question using these results where relevant.`,
    `User: ${originalUserMessage}`
  ].join('\n');
}
