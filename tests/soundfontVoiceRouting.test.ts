import { describe, expect, it, vi } from 'vitest';

const workletConnect = vi.fn();

vi.mock('../src/audio/engine/soundfontEngine', () => ({
  soundfontEngine: {
    getWorkletNode: async () => ({
      disconnect: vi.fn(),
      connect: workletConnect,
      parameters: { get: () => undefined }
    }),
    getWorkletNodeForContext: async () => ({
      disconnect: vi.fn(),
      connect: workletConnect,
      parameters: { get: () => undefined }
    })
  }
}));

import { wireVoicesToDestination, type TrackVoice } from '../src/renderer/services/audioGraph';

function fakeNode() {
  const connected: unknown[] = [];
  return {
    connected,
    disconnect: vi.fn(() => {
      connected.length = 0;
    }),
    connect: vi.fn((dest: unknown) => {
      connected.push(dest);
      return dest;
    }),
    gain: { value: 1 },
    pan: { value: 0 }
  };
}

describe('SoundFont voice routing', () => {
  it('connects SoundFont voiceGain into the master destination', async () => {
    workletConnect.mockClear();
    const panNode = fakeNode();
    const voiceGain = fakeNode();
    const dest = fakeNode();
    const voice = {
      kind: 'soundfont',
      channel: 2,
      pan: 0,
      panNode,
      voiceGain,
      internalsWired: true
    } as unknown as TrackVoice;

    await wireVoicesToDestination(new Map([['rhodes', voice]]), dest as unknown as AudioNode);

    expect(workletConnect).toHaveBeenCalledWith(panNode, 2);
    expect(voiceGain.connect).toHaveBeenCalledWith(dest);
  });
});
