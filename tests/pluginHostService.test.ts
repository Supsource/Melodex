import { describe, expect, it } from 'vitest';

import { parsePluginHostLine } from '../src/common/pluginProtocol';

describe('plugin host lifecycle contract', () => {
  it('treats a worker crash payload as a failed response the UI can surface', () => {
    const parsed = parsePluginHostLine(
      JSON.stringify({ v: 1, id: 'load-1', ok: false, error: 'plugin worker exited' })
    );
    expect(parsed?.ok).toBe(false);
    expect(parsed?.error).toMatch(/exited/);
  });
});
