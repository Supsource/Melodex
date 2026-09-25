import { describe, expect, it } from 'vitest';
import { audioClipPlaybackGain, dbToGain, gainToDb } from '@common/audioRender';

describe('audio clip playback gain', () => {
  it('treats 0 dB as unity and -6 dB as a 6 dB cut', () => {
    const unity = audioClipPlaybackGain(0, 1);
    const cut = audioClipPlaybackGain(-6, 1);
    expect(unity).toBeCloseTo(1, 6);
    expect(gainToDb(cut)).toBeCloseTo(-6, 5);
    expect(cut).toBeCloseTo(dbToGain(-6), 6);
    expect(Math.abs(cut)).toBeLessThan(1);
  });

  it('does not pass a negative dB fader through as linear amplitude', () => {
    const linearBug = 1 * -6;
    const corrected = audioClipPlaybackGain(-6, 1);
    expect(Math.abs(linearBug)).toBeGreaterThan(1);
    expect(corrected).toBeGreaterThan(0);
    expect(corrected).toBeLessThan(1);
  });

  it('keeps mute and solo routing at silence', () => {
    expect(audioClipPlaybackGain(-6, 0)).toBe(0);
    expect(audioClipPlaybackGain(0, 0, -3)).toBe(0);
  });

  it('stacks clip gainDb in decibels on top of the track fader', () => {
    const combined = audioClipPlaybackGain(-6, 1, -6);
    expect(gainToDb(combined)).toBeCloseTo(-12, 5);
  });
});
