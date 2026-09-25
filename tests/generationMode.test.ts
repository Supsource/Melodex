import { describe, expect, it } from 'vitest';

import { insertGeneratedAudioClip } from '../src/common/generateInstrument';
import { getTrackClips } from '../src/common/tracks';
import { PROJECT_VERSION, type MusicProject } from '../src/common/types';
import {
  buildLyriaRequest,
  isClearProjectEdit,
  isNewLyriaGeneration,
  isSongDescription,
  lyriaSuccessMessage,
  shouldUseLyriaGeneration
} from '../src/common/generationMode';

function emptyProject(): MusicProject {
  return {
    version: PROJECT_VERSION,
    id: 'p-empty',
    name: 'Untitled',
    createdAt: '2020-01-01T00:00:00.000Z',
    updatedAt: '2020-01-01T00:00:00.000Z',
    bpm: 85,
    key: 'A Minor',
    timeSignature: '4/4',
    durationBars: 32,
    tracks: [],
    arrangement: [
      { id: 's1', type: 'intro', startBar: 1, length: 8 },
      { id: 's2', type: 'verse', startBar: 9, length: 8 }
    ],
    metadata: { style: 'lofi' }
  };
}

describe('explicit Lyria modes', () => {
  it('builds one prompt per mode without project tempo or key', () => {
    const midi = buildLyriaRequest('generate a chill lofi beat', 'midi');
    expect(midi.output).toBe('midi');
    expect(midi.useSourceDuration).toBe(true);
    expect(midi.bars).toBeNull();
    expect(midi.statedBpm).toBeNull();
    expect(midi.statedKey).toBeNull();
    expect(midi.lyriaPrompt).toContain('generate a chill lofi beat');
    expect(midi.lyriaPrompt).toContain('Instrumental only.');
    expect(midi.lyriaPrompt).not.toContain('16-bar');
    expect(midi.lyriaPrompt).not.toContain('85');
    expect(midi.lyriaPrompt).not.toContain('A Minor');

    const wav = buildLyriaRequest('generate a chill lofi beat', 'wav');
    expect(wav.output).toBe('audio');
    expect(wav.lyriaPrompt).toBe('generate a chill lofi beat');

    const instrumental = buildLyriaRequest('Generate a dark emotional sitar melody', 'instrument_only');
    expect(instrumental.output).toBe('audio');
    expect(instrumental.lyriaPrompt).toContain('sitar');
    expect(instrumental.lyriaPrompt).toContain('No vocals');
    expect(instrumental.lyriaPrompt).not.toContain('85');

    const vocals = buildLyriaRequest('Generate a melancholic indie song about missing someone', 'instrument_vocals');
    expect(vocals.output).toBe('audio');
    expect(vocals.lyriaPrompt).not.toContain('No vocals');
    expect(vocals.lyriaPrompt).not.toContain('Instrumental only');
  });

  it('keeps an explicit bar count and a requested duration', () => {
    const bars = buildLyriaRequest('Generate an 8-bar piano idea', 'midi');
    expect(bars.bars).toBe(8);
    expect(bars.useSourceDuration).toBe(false);
    expect(bars.lyriaPrompt).not.toContain('16-bar');
    const minutes = buildLyriaRequest('Generate a 2 minute cinematic track', 'wav');
    expect(minutes.requestedDurationSec).toBe(120);
    expect(minutes.useSourceDuration).toBe(false);
    expect(minutes.bars).toBeNull();
  });

  it('sends project edits to the existing edit path', () => {
    expect(isClearProjectEdit('make the bass quieter')).toBe(true);
    expect(isNewLyriaGeneration('make the bass quieter')).toBe(false);
    expect(isClearProjectEdit('remove the piano')).toBe(true);
    expect(isClearProjectEdit('make this melody darker')).toBe(true);
    expect(isClearProjectEdit('change the chords in bars 8-16')).toBe(true);
    expect(isClearProjectEdit('add reverb to the guitar')).toBe(true);
    expect(isNewLyriaGeneration('generate a chill lofi beat')).toBe(true);
    expect(isNewLyriaGeneration('geneate a sad beat')).toBe(true);
    expect(isClearProjectEdit('geneate a sad beat')).toBe(false);
    expect(isNewLyriaGeneration('genrate a sad beat')).toBe(true);
    expect(isNewLyriaGeneration('generate a darker lofi beat')).toBe(true);
    expect(isNewLyriaGeneration('Generate a dark emotional sitar melody')).toBe(true);
  });

  it('sends MIDI mode to native generation and the audio modes to Lyria', () => {
    const prompt = 'generate a chill lofi beat';
    expect(shouldUseLyriaGeneration(prompt, 'midi')).toBe(false);
    expect(shouldUseLyriaGeneration(prompt, 'wav')).toBe(true);
    expect(shouldUseLyriaGeneration(prompt, 'instrument_only')).toBe(true);
    expect(shouldUseLyriaGeneration(prompt, 'instrument_vocals')).toBe(true);
    expect(shouldUseLyriaGeneration('make a 16 bar beat', 'midi')).toBe(false);
    expect(shouldUseLyriaGeneration('make the bass quieter', 'midi')).toBe(false);
    expect(shouldUseLyriaGeneration('make the bass quieter', 'wav')).toBe(false);
    expect(shouldUseLyriaGeneration('remove the piano', 'instrument_only')).toBe(false);
    expect(shouldUseLyriaGeneration('add reverb to the guitar', 'instrument_vocals')).toBe(false);

    const bollywood = [
      'A fun, energetic Bollywood song with a playful, feel-good romantic vibe.',
      'Catchy Hindi lyrics about two people falling in love.',
      'Male and female vocals trading playful lines, with both joining together in the chorus.',
      'Joyful, cheeky, romantic and high-energy.'
    ].join(' ');
    expect(isSongDescription(bollywood)).toBe(true);
    expect(isClearProjectEdit(bollywood)).toBe(false);
    expect(shouldUseLyriaGeneration(bollywood, 'instrument_vocals')).toBe(true);
    expect(shouldUseLyriaGeneration(bollywood, 'wav')).toBe(true);
    expect(shouldUseLyriaGeneration(bollywood, 'midi')).toBe(false);
    expect(isSongDescription('make the chorus more intense')).toBe(false);

    const stems = buildLyriaRequest('generate a chill lofi beat', 'stems');
    expect(stems.output).toBe('audio');
    expect(stems.generationMode).toBe('stems');
    expect(stems.lyriaPrompt).toBe('generate a chill lofi beat');
    expect(shouldUseLyriaGeneration('generate a chill lofi beat', 'stems')).toBe(true);
    expect(shouldUseLyriaGeneration('make the bass quieter', 'stems')).toBe(false);
    expect(lyriaSuccessMessage('stems')).toContain('Drums');
  });

  it('inserts visible audio and no MIDI for an audio mode', () => {
    const inserted = insertGeneratedAudioClip(emptyProject(), {
      prompt: 'generate a chill lofi beat',
      bars: 28,
      bpm: 85,
      key: 'A Minor',
      startBar: 1,
      applyProjectBpmKey: false,
      generationGroupId: 'g1',
      audioFilePath: '/tmp/lyria.wav',
      alignedDurationSec: 79,
      generationMode: 'wav',
      trackName: 'Audio'
    });
    expect(inserted.committed).toBe(true);
    expect(inserted.project.tracks).toHaveLength(1);
    const clips = getTrackClips(inserted.project.tracks[0]!);
    expect(clips).toHaveLength(1);
    expect(clips[0]?.kind).toBe('audio');
    expect(clips[0]?.audioSource).toBe('/tmp/lyria.wav');
    expect(clips[0]?.notes).toEqual([]);
    expect(clips[0]?.generationRole).toBe('lyria_audio');
    expect(lyriaSuccessMessage('wav')).toBe('Generated the audio and added it to the timeline.');
    expect(lyriaSuccessMessage('midi')).toBe('Generated the arrangement and converted it into editable MIDI.');
    expect(lyriaSuccessMessage('instrument_only')).toBe('Generated the instrumental.');
    expect(lyriaSuccessMessage('instrument_vocals')).toBe('Generated the song with vocals and instrumentation.');
  });
});
