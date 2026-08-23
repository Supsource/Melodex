import { describe, expect, it } from 'vitest';

import {
  createPluginHostRequest,
  encodePluginHostRequest,
  parsePluginHostLine,
  PLUGIN_HOST_PROTOCOL
} from '../src/common/pluginProtocol';

describe('plugin host protocol', () => {
  it('encodes and parses a scan round-trip', () => {
    const request = createPluginHostRequest('scan');
    expect(request.v).toBe(PLUGIN_HOST_PROTOCOL);
    const line = encodePluginHostRequest(request).trim();
    const echoed = parsePluginHostLine(
      JSON.stringify({ v: 1, id: request.id, ok: true, plugins: [], hostKind: 'node' })
    );
    expect(line).toContain('"cmd":"scan"');
    expect(echoed?.ok).toBe(true);
    expect(echoed?.id).toBe(request.id);
  });

  it('returns null for invalid JSON', () => {
    expect(parsePluginHostLine('not-json')).toBeNull();
    expect(parsePluginHostLine('')).toBeNull();
  });
});
