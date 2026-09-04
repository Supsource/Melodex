import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('@/lib/ipc', () => ({
  hasElectronBridge: () => false,
  getDesktopApi: () => ({
    content: {
      midi: {
        getClip: async () => null
      }
    }
  })
}));

import { resolveMusicalAttachments } from '../src/renderer/lib/resolveMusicalAttachments';

describe('resolveMusicalAttachments', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('resolves library identity to live pattern notes at send time', async () => {
    const { resolved, failed } = await resolveMusicalAttachments(
      [{ kind: 'midi_clip', source: 'library', id: 'lead-simple-motif', name: 'Simple Melody' }],
      null
    );
    expect(failed).toHaveLength(0);
    expect(resolved[0]?.id).toBe('lead-simple-motif');
    expect(resolved[0]?.notes.length).toBeGreaterThan(0);
    expect(resolved[0]?.bars).toBe(4);
  });

  it('drops unknown identities instead of sending stale notes', async () => {
    const { resolved, failed } = await resolveMusicalAttachments(
      [{ kind: 'midi_clip', source: 'library', id: 'does-not-exist', name: 'Gone' }],
      null
    );
    expect(resolved).toHaveLength(0);
    expect(failed).toHaveLength(1);
  });
});
