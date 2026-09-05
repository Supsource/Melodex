import { describe, expect, it } from 'vitest';

import { copilotTrace, copilotTraceEnabled } from '../src/services/copilotTrace';

describe('copilotTrace renderer safety', () => {
  it('does not throw when tracing from the renderer-equivalent path', () => {
    expect(() => copilotTraceEnabled()).not.toThrow();
    expect(() => copilotTrace('routeUserCommand', { routeKind: 'delegate_llm' })).not.toThrow();
  });
});
