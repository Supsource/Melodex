import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/ai/airouter/client', () => ({
  completeChat: vi.fn()
}));

import { completeChat } from '../src/ai/airouter/client';
import type { AirouterCompleteRequest, AirouterCompleteResult } from '../src/ai/airouter/types';
import { PROJECT_VERSION, type MusicProject, type Track } from '../src/common/types';
import {
  buildPromptContext,
  EMPTY_PROJECT_CREATE_SONG_RETRY_USER,
  interpretPrompt
} from '../src/services/aiInterpreter';
import {
  assertValidCreateSongPlan,
  GENERATION_NO_PLAN_ERROR,
  hasValidCreateSongPlan
} from '../src/services/generationOutput';

const completeChatMock = vi.mocked(completeChat);

const VALID_MUSIC_PLAN = {
  tempo: 120,
  key: 'E Minor',
  genre: 'rock',
  mood: 'energetic' as const,
  structure: [
    { section: 'intro' as const, bars: 4 },
    { section: 'verse' as const, bars: 8 },
    { section: 'chorus' as const, bars: 8 }
  ],
  harmony: {
    progression: ['Em', 'C', 'G', 'D'],
    rhythmPattern: 'driving'
  },
  tracks: [
    { type: 'drums' as const, instrumentHint: 'rockKit' },
    { type: 'bass' as const, instrumentHint: 'pickBass' },
    { type: 'chords' as const, instrumentHint: 'overdriveGuitar' },
    { type: 'melody' as const, presence: 'chorus hook' }
  ]
};

function emptyProject(): MusicProject {
  return {
    version: PROJECT_VERSION,
    id: 'p-empty-retry',
    name: 'Untitled',
    createdAt: '2020-01-01T00:00:00.000Z',
    updatedAt: '2020-01-01T00:00:00.000Z',
    bpm: 85,
    key: 'A Minor',
    timeSignature: '4/4',
    durationBars: 32,
    tracks: [],
    arrangement: [{ id: 's1', type: 'intro', startBar: 1, length: 4 }],
    metadata: { style: 'lofi', mood: 'chill' }
  };
}

function filledProject(): MusicProject {
  const clip = {
    id: 'c1',
    trackId: 't-drums',
    section: 'verse' as const,
    startBar: 1,
    lengthBars: 4,
    pattern: 'kit',
    notes: [],
    updatedAt: '2020-01-01T00:00:00.000Z'
  };
  const track: Track = {
    id: 't-drums',
    name: 'Drums',
    type: 'drums',
    color: '#888',
    volume: 0,
    pan: 0,
    muted: false,
    solo: false,
    clips: [clip],
    midiData: { clips: [clip] }
  };
  return { ...emptyProject(), id: 'p-filled', tracks: [track] };
}

function chatResult(payload: unknown): AirouterCompleteResult {
  return {
    text: JSON.stringify(payload),
    model: 'anthropic/claude-sonnet-4',
    finishReason: 'stop',
    toolCalls: []
  };
}

const addInstrumentPayload = {
  actions: [
    {
      type: 'add_instrument',
      parameters: {
        allocation: 'create',
        trackType: 'drums',
        pattern: 'boom-bip pocket groove',
        density: 0.6,
        instrumentHint: 'dustyDrums',
        trackName: 'Drums'
      },
      reasoning: 'Foundational groove'
    },
    {
      type: 'add_instrument',
      parameters: {
        allocation: 'create',
        trackType: 'bass',
        style: 'warm sub bass',
        instrumentHint: 'lofiSubBass',
        trackName: 'Bass'
      },
      reasoning: 'Locks with the kick'
    }
  ],
  explanation: 'Stacked lofi layers on an empty project.',
  changes: ['Drums', 'Bass'],
  affectedTracks: ['Drums', 'Bass'],
  affectedBars: [1, 2, 3, 4]
};

const createSongPayload = {
  actions: [
    {
      type: 'create_song',
      parameters: { musicPlan: VALID_MUSIC_PLAN },
      reasoning: 'Full rock arrangement'
    }
  ],
  explanation: 'Created a rock beat with drums, bass, chords, and a chorus hook.',
  changes: ['Rock arrangement'],
  affectedTracks: ['drums', 'bass', 'chords', 'melody'],
  affectedBars: [1, 2, 3, 4]
};

const originalKey = process.env.AIROUTER_API_KEY;

beforeEach(() => {
  process.env.AIROUTER_API_KEY = 'sk-air-v1-test-retry';
  completeChatMock.mockReset();
});

afterEach(() => {
  if (originalKey === undefined) {
    delete process.env.AIROUTER_API_KEY;
  } else {
    process.env.AIROUTER_API_KEY = originalKey;
  }
});

describe('empty-project generate planner contract', () => {
  it('stamps plannerContract on empty generate prompts for any genre', () => {
    for (const prompt of ['generate a chill lofi beat', 'generate a rock beat', 'generate a rock melody']) {
      const context = JSON.parse(buildPromptContext(prompt, emptyProject())) as {
        plannerContract?: { requiredAction?: string; forbidden?: string[] };
      };
      expect(context.plannerContract?.requiredAction, prompt).toBe('create_song');
      expect(context.plannerContract?.forbidden, prompt).toContain('add_instrument');
    }
  });

  it('does not stamp plannerContract for edits on a filled project', () => {
    const context = JSON.parse(buildPromptContext('add guitar', filledProject())) as {
      plannerContract?: unknown;
    };
    expect(context.plannerContract).toBeUndefined();
  });

  it('retries once when empty generate returns add_instrument, then accepts create_song', async () => {
    completeChatMock
      .mockResolvedValueOnce(chatResult(addInstrumentPayload))
      .mockResolvedValueOnce(chatResult(createSongPayload));

    const response = await interpretPrompt('generate a chill lofi beat', emptyProject(), undefined, 'anthropic');

    expect(completeChatMock).toHaveBeenCalledTimes(2);
    const retryRequest = completeChatMock.mock.calls[1]?.[0] as AirouterCompleteRequest;
    expect(retryRequest.messages.some((message) => message.content === EMPTY_PROJECT_CREATE_SONG_RETRY_USER)).toBe(true);
    expect(hasValidCreateSongPlan(response.actions)).toBe(true);
    expect(assertValidCreateSongPlan(response.actions).type).toBe('create_song');
  });

  it('retries generate a rock beat the same way', async () => {
    completeChatMock
      .mockResolvedValueOnce(chatResult(addInstrumentPayload))
      .mockResolvedValueOnce(chatResult(createSongPayload));

    const response = await interpretPrompt('generate a rock beat', emptyProject(), undefined, 'anthropic');

    expect(completeChatMock).toHaveBeenCalledTimes(2);
    expect(hasValidCreateSongPlan(response.actions)).toBe(true);
  });

  it('does not retry when the first response already has a valid musicPlan', async () => {
    completeChatMock.mockResolvedValueOnce(chatResult(createSongPayload));

    const response = await interpretPrompt('generate a rock beat', emptyProject(), undefined, 'anthropic');

    expect(completeChatMock).toHaveBeenCalledTimes(1);
    expect(hasValidCreateSongPlan(response.actions)).toBe(true);
  });

  it('does not retry add_instrument on a filled project', async () => {
    completeChatMock.mockResolvedValueOnce(chatResult(addInstrumentPayload));

    const response = await interpretPrompt('add a bass line', filledProject(), undefined, 'anthropic');

    expect(completeChatMock).toHaveBeenCalledTimes(1);
    expect(response.actions.every((action) => action.type === 'add_instrument')).toBe(true);
  });

  it('still fail-closes if retry also has no valid musicPlan', async () => {
    completeChatMock
      .mockResolvedValueOnce(chatResult(addInstrumentPayload))
      .mockResolvedValueOnce(chatResult(addInstrumentPayload));

    const response = await interpretPrompt('generate a chill lofi beat', emptyProject(), undefined, 'anthropic');

    expect(completeChatMock).toHaveBeenCalledTimes(2);
    expect(hasValidCreateSongPlan(response.actions)).toBe(false);
    expect(() => assertValidCreateSongPlan(response.actions)).toThrow(GENERATION_NO_PLAN_ERROR);
  });
});
