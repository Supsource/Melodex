import { describe, expect, it } from 'vitest';

import { routeUserCommand } from '../../src/services/aiCommandRouter';
import {
  extractLyriaIntentFromPrompt,
  resolveLyriaSongParams,
  shouldBypassLocalMidiForLyria,
  shouldSkipAnthropicCopilotForLyria
} from '../../src/services/lyria/lyriaRouting';
import { PROJECT_VERSION, type MusicProject } from '../../src/common/types';

const DESCRIPTIVE_PROMPT =
  'A chill late-night lo-fi hip hop track, 85 BPM, D minor, warm Rhodes piano, dusty drums, soft bass, vinyl texture, melancholic but relaxing.';

function emptyProject(): MusicProject {
  return {
    version: PROJECT_VERSION,
    id: 'p-test',
    name: 'Test',
    createdAt: '2020-01-01T00:00:00.000Z',
    updatedAt: '2020-01-01T00:00:00.000Z',
    key: 'A Minor',
    timeSignature: '4/4',
    bpm: 85,
    durationBars: 8,
    tracks: [],
    arrangement: [{ id: 'a1', type: 'verse', startBar: 1, length: 4 }],
    metadata: {}
  };
}

describe('Lyria vs Melodex copilot routing', () => {
  it('Engine = Melodex keeps set_bpm for a descriptive 85 BPM prompt', () => {
    const route = routeUserCommand(DESCRIPTIVE_PROMPT, emptyProject());
    expect(route.kind).toBe('set_bpm');
    expect(shouldBypassLocalMidiForLyria('melodex', route.kind)).toBe(false);
    expect(shouldSkipAnthropicCopilotForLyria('melodex')).toBe(false);
  });

  it('Engine = Lyria bypasses set_bpm / local MIDI for the same 85 BPM prompt', () => {
    const route = routeUserCommand(DESCRIPTIVE_PROMPT, emptyProject());
    expect(route.kind).toBe('set_bpm');
    expect(shouldBypassLocalMidiForLyria('lyria', route.kind)).toBe(true);
    expect(shouldSkipAnthropicCopilotForLyria('lyria')).toBe(true);
  });

  it('Engine = Lyria bypasses other local MIDI generation routes', () => {
    for (const kind of [
      'nudge_bpm',
      'regenerate_bass',
      'add_melody_instrument',
      'boost_chorus_energy'
    ] as const) {
      expect(shouldBypassLocalMidiForLyria('lyria', kind)).toBe(true);
      expect(shouldBypassLocalMidiForLyria('melodex', kind)).toBe(false);
    }
  });

  it('Engine = Lyria still allows non-MIDI local commands such as mute', () => {
    expect(shouldBypassLocalMidiForLyria('lyria', 'mute_track')).toBe(false);
  });

  it('descriptive music prompt without generate/create still yields Lyria intent metadata', () => {
    const intent = extractLyriaIntentFromPrompt(DESCRIPTIVE_PROMPT);
    expect(intent.bpm).toBe(85);
    expect(intent.key).toBe('D Minor');
    expect(intent.genre).toBe('lofi');
    expect(intent.mood).toBe('chill');
  });

  it('create_song interpreter metadata wins over prompt extraction', () => {
    const resolved = resolveLyriaSongParams(
      { bpm: 100, key: 'C Major', genre: 'jazz' },
      DESCRIPTIVE_PROMPT
    );
    expect(resolved.bpm).toBe(100);
    expect(resolved.key).toBe('C Major');
    expect(resolved.genre).toBe('jazz');
  });

  it('Lyria failure stays on the Lyria path (no MIDI fallback flag)', () => {
    const route = routeUserCommand(DESCRIPTIVE_PROMPT, emptyProject());
    expect(shouldBypassLocalMidiForLyria('lyria', route.kind)).toBe(true);
    expect(shouldSkipAnthropicCopilotForLyria('lyria')).toBe(true);
  });
});
