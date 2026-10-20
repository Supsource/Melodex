import { describe, expect, it } from 'vitest';
import { createAirouterClient } from '../src/ai/airouter/client';
import { withHistoryCacheBreakpoint } from '../src/services/aiCopilotAirouter';

function sse(lines: unknown[]): Response {
  const body = lines.map((l) => `data: ${JSON.stringify(l)}\n\n`).join('') + 'data: [DONE]\n\n';
  return new Response(body, { status: 200 });
}

describe('airouter request: cacheable prefix and usage reporting', () => {
  it('sends the system prefix with cache_control, asks for usage, and returns cached tokens', async () => {
    let sent: any;
    const client = createAirouterClient({
      getKey: () => 'k',
      getBaseUrl: () => 'http://x',
      log: () => {},
      fetchImpl: async (_url, init) => {
        sent = JSON.parse(String(init.body));
        return sse([
          { model: 'm', choices: [{ delta: { content: 'hi' }, finish_reason: null }] },
          { model: 'm', choices: [{ delta: {}, finish_reason: 'stop' }] },
          { model: 'm', choices: [], usage: { prompt_tokens: 8000, completion_tokens: 50, prompt_tokens_details: { cached_tokens: 6800 } } }
        ]);
      }
    });
    const res = await client.completeStream({
      provider: 'anthropic',
      model: 'm',
      maxTokens: 10,
      messages: [
        { role: 'system', content: [{ type: 'text', text: 'STATIC', cache_control: { type: 'ephemeral' } }, { type: 'text', text: 'DYNAMIC' }] },
        { role: 'user', content: 'yo' }
      ]
    } as never);
    expect(sent.stream_options).toEqual({ include_usage: true });
    expect(sent.messages[0].content[0].cache_control).toEqual({ type: 'ephemeral' });
    expect(sent.messages[0].content[1].cache_control).toBeUndefined();
    expect(res.usage).toEqual({ promptTokens: 8000, completionTokens: 50, cachedTokens: 6800 });
  });

  it('reports the gateway total_cost as costUsd', async () => {
    const client = createAirouterClient({
      getKey: () => 'k',
      getBaseUrl: () => 'http://x',
      log: () => {},
      fetchImpl: async () =>
        sse([
          { model: 'm', choices: [{ delta: {}, finish_reason: 'stop' }] },
          { model: 'm', choices: [], usage: { prompt_tokens: 10, completion_tokens: 1, total_cost: 0.0123 } }
        ])
    });
    const res = await client.completeStream({ provider: 'anthropic', model: 'm', maxTokens: 10, messages: [{ role: 'user', content: 'yo' }] });
    expect(res.usage?.costUsd).toBe(0.0123);
  });
});

describe('copilot history cache breakpoint', () => {
  it('marks the last tool result so the next round reuses the whole history', () => {
    const out = withHistoryCacheBreakpoint([
      { role: 'user', content: 'make a beat' },
      { role: 'assistant', content: null, tool_calls: [{ id: 't1', type: 'function', function: { name: 'x', arguments: '{}' } }] },
      { role: 'tool', tool_call_id: 't1', content: 'result' }
    ]);
    expect(out[0]!.content).toBe('make a beat');
    expect(out[2]!.content).toEqual([{ type: 'text', text: 'result', cache_control: { type: 'ephemeral' } }]);
    expect(out[2]!.tool_call_id).toBe('t1');
  });

  it('leaves a trailing assistant message alone', () => {
    const msgs = [{ role: 'assistant' as const, content: 'hi' }];
    expect(withHistoryCacheBreakpoint(msgs)).toBe(msgs);
  });
});
