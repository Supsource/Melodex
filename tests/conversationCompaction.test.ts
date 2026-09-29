import { describe, expect, it } from 'vitest';
import { compactConversation } from '../src/common/conversationCompaction';
import type { CopilotApiMessage } from '../src/common/types';

const call = (id: string): CopilotApiMessage => ({ role: 'assistant', content: null, tool_calls: [{ id, type: 'function', function: { name: 'x', arguments: '{"big":1}' } }] });

describe('compactConversation', () => {
  const convo: CopilotApiMessage[] = [
    { role: 'user', content: 'one' }, call('a'), { role: 'tool', tool_call_id: 'a', content: 'result-a' }, { role: 'assistant', content: 'done one' },
    { role: 'user', content: 'two' }, call('b'), { role: 'tool', tool_call_id: 'b', content: 'result-b' }, { role: 'assistant', content: 'done two' },
    { role: 'user', content: 'three' }, call('c'), { role: 'tool', tool_call_id: 'c', content: 'result-c' }
  ];
  it('drops raw tool payloads of older turns, keeps dialogue and the latest turn verbatim', () => {
    const out = compactConversation(convo, 1);
    expect(out.map((m) => (m.role === 'tool' ? `tool:${m.content}` : m.role === 'assistant' && m.tool_calls ? 'call' : m.content))).toEqual([
      'one', 'done one', 'two', 'done two', 'three', 'call', 'tool:result-c'
    ]);
  });
  it('keeps the previous turn when asked', () => {
    const out = compactConversation(convo, 2);
    expect(out.filter((m) => m.role === 'tool')).toHaveLength(2);
  });
  it('is a no-op for short conversations', () => {
    expect(compactConversation(convo.slice(0, 4), 1)).toHaveLength(4);
  });
});
