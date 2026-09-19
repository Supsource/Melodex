import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

describe('real-time mixer controls', () => {
  const root = process.cwd();
  const storeSource = readFileSync(join(root, 'src/renderer/hooks/useAppStore.ts'), 'utf8');
  const engineSource = readFileSync(join(root, 'src/renderer/services/audioEngine.ts'), 'utf8');

  it('does not expose legacy mute/solo schedule rebuild methods', () => {
    expect(engineSource).not.toContain('async toggleTrackMute(');
    expect(engineSource).not.toContain('async toggleTrackSolo(');
    expect(storeSource).not.toContain('audioEngine.toggleTrackMute(');
    expect(storeSource).not.toContain('audioEngine.toggleTrackSolo(');
  });

  it('labels mute transitions from the committed muted value', () => {
    expect(storeSource).toContain("`${newMuted ? 'Muted' : 'Unmuted'} ${track.name}`");
    expect(storeSource).not.toContain('const willMute = !newMuted');
  });
});
