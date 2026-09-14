import { describe, expect, it } from 'vitest';

import { predictMidiCopilot } from '../src/main/services/midiCopilotPredict';

describe('midiCopilot TypeScript predictor', () => {
  it('returns scale-aware suggestion list', () => {
    const suggestions = predictMidiCopilot({
      notes: [{ pitch: 60, startTick: 0, durationTicks: 480, velocity: 100 }],
      key: 'C',
      scale: 'major',
      bpm: 120,
      ppq: 480,
      noteCount: 4
    });

    expect(suggestions.length).toBeGreaterThanOrEqual(1);
    const first = suggestions[0]!;
    expect(typeof first.pitch).toBe('number');
    expect(typeof first.startTick).toBe('number');
    expect(typeof first.durationTicks).toBe('number');
  });

  it('keeps suggestions inside a packed clip instead of past the last note', () => {
    const clipLengthTicks = 1920;
    const suggestions = predictMidiCopilot({
      notes: [
        { pitch: 57, startTick: 0, durationTicks: 1920, velocity: 100 },
        { pitch: 60, startTick: 0, durationTicks: 1920, velocity: 100 },
        { pitch: 64, startTick: 0, durationTicks: 960, velocity: 100 },
        { pitch: 67, startTick: 960, durationTicks: 960, velocity: 100 }
      ],
      key: 'A',
      scale: 'minor',
      bpm: 85,
      ppq: 480,
      noteCount: 4,
      clipLengthTicks
    });

    expect(suggestions.length).toBeGreaterThan(0);
    for (const suggestion of suggestions) {
      expect(suggestion.startTick).toBeGreaterThanOrEqual(0);
      expect(suggestion.startTick).toBeLessThan(clipLengthTicks);
      expect(suggestion.startTick + suggestion.durationTicks).toBeLessThanOrEqual(clipLengthTicks);
    }
  });

  it('is deterministic for the same payload', () => {
    const payload = {
      notes: [{ pitch: 64, startTick: 0, durationTicks: 240, velocity: 90 }],
      key: 'E',
      scale: 'minor',
      bpm: 90,
      ppq: 480,
      noteCount: 6,
      clipLengthTicks: 3840
    };
    expect(predictMidiCopilot(payload)).toEqual(predictMidiCopilot(payload));
  });
});
