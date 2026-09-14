import { describe, expect, it } from 'vitest';

import { PROJECT_VERSION, type MusicProject, type Track } from '../src/common/types';
import { resolveSynthPatch } from '../src/audio/instruments/synthPresetPack';
import {
  finalizeLaunchGeneration,
  remapLaunchOrchestrationTrack,
} from '../src/services/launchGenerationBaseline';
import { applyGenreSynthPack } from '../src/services/mixBrain/genreInstruments';
import { applyMixToProject } from '../src/services/mixBrain/applier';
import { applyGenerationQualityGate } from '../src/services/mixBrain/qualityGate';
import { buildArrangementPlan } from '../src/core-music/arrangement/ArrangementEngine';
import { buildSongIntent } from '../src/core-music/song-brain/SongBrain';
import { generateChordVoicing } from '../src/core-music/generator/ChordVoicer';
import { buildFullSongHarmonicPlan } from '../src/core-music/harmony/HarmonicArchitect';
import { generateProjectMidi } from '../src/services/midiGenerator';

function note(id: string) {
  return { id, pitch: 60, startTick: 0, durationTicks: 240, velocity: 80 };
}

function track(partial: Partial<Track> & Pick<Track, 'id' | 'name' | 'type'>): Track {
  return {
    clips: [
      {
        id: `${partial.id}-c`,
        trackId: partial.id,
        section: 'verse',
        startBar: 1,
        lengthBars: 4,
        pattern: '',
        notes: [note(`${partial.id}-n`)],
        updatedAt: '',
      },
    ],
    color: '#000',
    volume: 0,
    pan: 0,
    muted: false,
    solo: false,
    ...partial,
  };
}

function project(tracks: Track[], style = 'lofi'): MusicProject {
  const now = new Date().toISOString();
  return {
    version: PROJECT_VERSION,
    id: 'audial-q',
    name: 'Q',
    createdAt: now,
    updatedAt: now,
    bpm: 85,
    key: 'A minor',
    timeSignature: '4/4',
    durationBars: 16,
    tracks,
    arrangement: [
      { id: 's1', type: 'intro', startBar: 1, length: 4 },
      { id: 's2', type: 'verse', startBar: 5, length: 8 },
    ],
    metadata: { style },
  };
}

describe('Audial-inspired sound quality', () => {
  it('aliases pad and bass ids onto filtered Audial synth patches', () => {
    expect(resolveSynthPatch('warmPad')?.id).toBe('audialPad');
    expect(resolveSynthPatch('tapePad')?.id).toBe('audialPad');
    expect(resolveSynthPatch('lofiSubBass')?.id).toBe('audialBass');
    expect(resolveSynthPatch('audialPad')?.filterFreq).toBe(1100);
    expect(resolveSynthPatch('audialBass')?.filterFreq).toBe(280);
  });

  it('keeps synth harmonic beds instead of remapping them to Rhodes', () => {
    const chords = remapLaunchOrchestrationTrack({
      role: 'harmonicFoundation',
      name: 'Cloud Pad',
      trackType: 'pads',
      instrumentId: 'warmPad',
    });
    expect(chords.instrumentId).toBe('warmPad');
    expect(chords.trackType).toBe('pads');
  });

  it('preserves sampled renderer ids through launch finalize', () => {
    const next = finalizeLaunchGeneration(project([
      track({ id: 'drums', name: 'Drums', type: 'drums', rendererId: 'sampled:kit_lofi', instrumentId: 'dustyDrums' }),
    ]));
    expect(next.tracks[0]?.rendererId).toBe('sampled:kit_lofi');
  });

  it('stamps synth renderers on electronic pads and bass, sampled kits on drums', () => {
    const packed = applyGenreSynthPack(project([
      track({ id: 'drums', name: 'Drums', type: 'drums', instrumentId: 'dustyDrums' }),
      track({ id: 'bass', name: 'Bass', type: 'bass', instrumentId: 'lofiSubBass' }),
      track({ id: 'pads', name: 'Pads', type: 'pads', instrumentId: 'tapePad' }),
    ], 'lofi'), 'lofi');
    expect(packed.tracks.find((t) => t.type === 'drums')?.rendererId).toBe('sampled:kit_lofi');
    expect(packed.tracks.find((t) => t.type === 'bass')?.rendererId?.startsWith('synth:')).toBe(true);
    expect(packed.tracks.find((t) => t.type === 'pads')?.rendererId).toBe('synth:audialPad');
  });

  it('keeps acoustic guitar palettes for jazz/rock', () => {
    const packed = applyGenreSynthPack(project([
      track({ id: 'gtr', name: 'Guitar', type: 'guitar', instrumentId: 'guitar_clean' }),
    ], 'jazz'), 'jazz');
    expect(packed.tracks[0]?.rendererId).toBe('sampled:guitar_acoustic');
  });

  it('stages mix volumes so drums support bass and pads stay quieter', () => {
    const mixed = applyMixToProject(project([
      track({ id: 'drums', name: 'Drums', type: 'drums' }),
      track({ id: 'bass', name: 'Bass', type: 'bass' }),
      track({ id: 'pads', name: 'Pads', type: 'pads' }),
      track({ id: 'lead', name: 'Lead', type: 'lead' }),
    ], 'lofi'), { genre: 'lofi' });
    const vol = (type: string) => mixed.tracks.find((t) => t.type === type)!.volume;
    expect(vol('drums')).toBeLessThan(vol('bass'));
    expect(vol('pads')).toBeLessThan(vol('bass'));
    expect(vol('drums')).toBeLessThanOrEqual(vol('pads'));
    expect(vol('lead')).toBeLessThan(0);
    expect(mixed.tracks.find((t) => t.type === 'lead')?.insertFx?.some((fx) => fx.kind === 'delay')).toBe(true);
    expect(mixed.sidechain).toBeFalsy();
  });

  it('mutes extra voices beyond a 6-track budget', () => {
    const gated = applyGenerationQualityGate(project([
      track({ id: 'd', name: 'Drums', type: 'drums' }),
      track({ id: 'b', name: 'Bass', type: 'bass' }),
      track({ id: 'p', name: 'Piano', type: 'piano' }),
      track({ id: 'pad', name: 'Pads', type: 'pads' }),
      track({ id: 'l', name: 'Lead', type: 'lead' }),
      track({ id: 'g', name: 'Guitar', type: 'guitar' }),
      track({ id: 'fx', name: 'FX', type: 'fx' }),
    ]));
    expect(gated.tracks.filter((t) => !t.muted).length).toBe(6);
    expect(gated.tracks.find((t) => t.type === 'fx')?.muted).toBe(true);
  });

  it('thins the intro relative to the chorus', () => {
    const intent = buildSongIntent({
      tempo: 85,
      key: 'A minor',
      genre: 'lofi',
      mood: 'chill',
      seed: 11,
    });
    const arranged = buildArrangementPlan(intent, 'audial-arc');
    const intro = intent.sections.find((s) => s.type === 'intro');
    const chorus = intent.sections.find((s) => s.type === 'chorus') ?? intent.sections.find((s) => s.type === 'verse');
    expect(intro && chorus).toBeTruthy();
    const introCount = arranged.sectionTrackMap[intro!.id]?.length ?? 0;
    const chorusCount = arranged.sectionTrackMap[chorus!.id]?.length ?? 0;
    expect(chorusCount).toBeGreaterThanOrEqual(introCount);
  });

  it('uses sustained stacked chord beds for chill electronic harmony', () => {
    const intent = buildSongIntent({
      tempo: 80,
      key: 'A minor',
      genre: 'lofi',
      mood: 'chill',
      seed: 3,
    });
    const plan = buildFullSongHarmonicPlan(intent, 'audial-chords')[0]!;
    const notes = generateChordVoicing(4, 0.5, plan, intent, 3, 'audial-chords');
    expect(notes.length).toBeGreaterThan(0);
    expect(notes.every((n) => n.duration >= 3)).toBe(true);
  });

  it('generated lofi/edm songs use synths and sampled drums; jazz keeps acoustic guitar', () => {
    const lofi = generateProjectMidi(project([
      track({ id: 'placeholder', name: 'Keys', type: 'piano' }),
    ], 'lofi'), { seed: 11 });
    expect(lofi.tracks.some((t) => (t.rendererId ?? '').startsWith('sampled:'))).toBe(true);
    expect(lofi.tracks.some((t) => (t.rendererId ?? '').startsWith('synth:'))).toBe(true);
    const lofiDrums = lofi.tracks.find((t) => t.type === 'drums');
    const lofiBass = lofi.tracks.find((t) => t.type === 'bass');
    const lofiPads = lofi.tracks.find((t) => t.type === 'pads');
    expect(lofiDrums?.rendererId).toBe('sampled:kit_lofi');
    expect(lofiBass?.rendererId?.startsWith('synth:')).toBe(true);
    if (lofiPads) expect(lofiPads.rendererId?.startsWith('synth:')).toBe(true);

    const edm = generateProjectMidi(project([
      track({ id: 'placeholder', name: 'Keys', type: 'piano' }),
    ], 'edm'), { seed: 11 });
    expect(edm.tracks.find((t) => t.type === 'drums')?.rendererId).toBe('sampled:kit_lofi');
    expect(edm.tracks.find((t) => t.type === 'bass')?.rendererId?.startsWith('synth:')).toBe(true);

    const jazz = generateProjectMidi(project([
      track({ id: 'placeholder', name: 'Keys', type: 'piano' }),
    ], 'jazz'), { seed: 11 });
    const jazzGuitar = jazz.tracks.find((t) => t.type === 'guitar' || t.type === 'acoustic_guitar');
    if (jazzGuitar) {
      expect(jazzGuitar.rendererId).toMatch(/^sampled:guitar_/);
    }
    const jazzPads = jazz.tracks.find((t) => t.type === 'pads');
    if (jazzPads) {
      expect(jazzPads.rendererId?.startsWith('synth:')).not.toBe(true);
    }
  });
});
