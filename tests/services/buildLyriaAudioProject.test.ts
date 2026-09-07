import { describe, expect, it } from 'vitest';

import { buildLyriaAudioProject } from '../../src/services/lyria/buildLyriaAudioProject';
import { buildLyriaPrompt } from '../../src/services/lyria/buildLyriaPrompt';

describe('buildLyriaPrompt', () => {
  it('includes user prompt and planner intent without claiming MIDI structure', () => {
    const prompt = buildLyriaPrompt('dreamy lo-fi at night', {
      genre: 'lofi',
      bpm: 82,
      key: 'A Minor'
    });
    expect(prompt).toContain('dreamy lo-fi at night');
    expect(prompt).toContain('82 BPM');
    expect(prompt).toContain('A Minor');
    expect(prompt).toContain('not a MIDI arrangement');
  });
});

describe('buildLyriaAudioProject', () => {
  it('creates an audio clip project, not MIDI notes', () => {
    const project = buildLyriaAudioProject(
      undefined,
      { bpm: 90, key: 'C Minor', genre: 'lofi' },
      {
        filePath: '/tmp/lyria-test.mp3',
        durationSec: 30,
        model: 'lyria-3.5',
        lyrics: 'hello'
      }
    );

    expect(project.metadata.generationSource).toBe('lyria');
    expect(project.metadata.lyriaModel).toBe('lyria-3.5');
    expect(project.bpm).toBe(90);
    expect(project.key).toBe('C Minor');
    expect(project.tracks).toHaveLength(1);

    const track = project.tracks[0]!;
    expect(track.type).toBe('audio');
    const clip = track.midiData?.clips[0] ?? track.clips[0];
    expect(clip?.kind).toBe('audio');
    expect(clip?.audioSource).toBe('/tmp/lyria-test.mp3');
    expect(clip?.notes).toEqual([]);
    expect(clip?.audioDurationSec).toBe(30);
    expect(project.arrangement).toHaveLength(1);
    expect(project.arrangement[0]?.length).toBe(project.durationBars);
  });
});
