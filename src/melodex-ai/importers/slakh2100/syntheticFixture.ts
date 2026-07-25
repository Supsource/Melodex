import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { Midi } from '@tonejs/midi';

export interface WriteSyntheticSlakh2100FixtureOptions {
  rootDir: string;
}

function writeStemMidi(
  path: string,
  opts: {
    name: string;
    program: number;
    channel: number;
    isDrum?: boolean;
    notes: Array<{ midi: number; ticks: number; durationTicks: number; velocity: number }>;
  }
): void {
  const midi = new Midi();
  midi.header.tempos.push({ ticks: 0, bpm: 100 });
  midi.header.timeSignatures.push({ ticks: 0, timeSignature: [4, 4] });
  midi.header.update();

  const track = midi.addTrack();
  track.name = opts.name;
  track.channel = opts.channel;
  track.instrument.number = opts.program;
  if (opts.isDrum) {
    track.channel = 9;
  }
  for (const n of opts.notes) {
    track.addNote({
      midi: n.midi,
      ticks: n.ticks,
      durationTicks: n.durationTicks,
      velocity: n.velocity,
    });
  }
  writeFileSync(path, Buffer.from(midi.toArray()));
}

/**
 * Tiny Slakh2100-shaped tree for CI (train split + one broken project).
 * No audio decode; stem files are empty placeholders for metadata refs.
 */
export function writeSyntheticSlakh2100Fixture(
  options: WriteSyntheticSlakh2100FixtureOptions
): { rootDir: string; trackId: string; projectDir: string } {
  const rootDir = options.rootDir;
  const trackId = 'Track00001';
  const projectDir = join(rootDir, 'train', trackId);
  const midiDir = join(projectDir, 'MIDI');
  const stemsDir = join(projectDir, 'stems');
  mkdirSync(midiDir, { recursive: true });
  mkdirSync(stemsDir, { recursive: true });

  // Shared multi-track all_src for tempo/meter
  const allSrc = new Midi();
  allSrc.header.tempos.push({ ticks: 0, bpm: 100 });
  allSrc.header.timeSignatures.push({ ticks: 0, timeSignature: [4, 4] });
  allSrc.header.update();
  writeFileSync(join(projectDir, 'all_src.mid'), Buffer.from(allSrc.toArray()));

  writeStemMidi(join(midiDir, 'S00.mid'), {
    name: 'Piano',
    program: 0,
    channel: 0,
    notes: [
      { midi: 60, ticks: 0, durationTicks: 480, velocity: 0.8 },
      { midi: 64, ticks: 480, durationTicks: 480, velocity: 0.75 },
      { midi: 67, ticks: 960, durationTicks: 480, velocity: 0.7 },
    ],
  });
  writeStemMidi(join(midiDir, 'S01.mid'), {
    name: 'Electric Bass',
    program: 33,
    channel: 1,
    notes: [
      { midi: 36, ticks: 0, durationTicks: 960, velocity: 0.85 },
      { midi: 43, ticks: 960, durationTicks: 960, velocity: 0.8 },
    ],
  });
  writeStemMidi(join(midiDir, 'S02.mid'), {
    name: 'Distortion Guitar',
    program: 30,
    channel: 2,
    notes: [
      { midi: 52, ticks: 0, durationTicks: 1920, velocity: 0.7 },
    ],
  });
  writeStemMidi(join(midiDir, 'S03.mid'), {
    name: 'Drum Kit',
    program: 0,
    channel: 9,
    isDrum: true,
    notes: [
      { midi: 36, ticks: 0, durationTicks: 120, velocity: 0.9 }, // kick
      { midi: 38, ticks: 480, durationTicks: 120, velocity: 0.85 }, // snare
      { midi: 42, ticks: 240, durationTicks: 60, velocity: 0.6 }, // hihat
      { midi: 42, ticks: 720, durationTicks: 60, velocity: 0.55 },
    ],
  });
  writeStemMidi(join(midiDir, 'S04.mid'), {
    name: 'Pad',
    program: 88,
    channel: 3,
    notes: [
      { midi: 48, ticks: 0, durationTicks: 1920, velocity: 0.5 },
      { midi: 55, ticks: 0, durationTicks: 1920, velocity: 0.45 },
    ],
  });

  // Empty stem placeholders (metadata refs only — not real audio)
  for (const id of ['S00', 'S01', 'S02', 'S03', 'S04']) {
    writeFileSync(join(stemsDir, `${id}.flac`), Buffer.from('SLKH'));
  }
  writeFileSync(join(projectDir, 'mix.flac'), Buffer.from('MIX'));

  const yaml = `UUID: synthetic000000000000000000000001
audio_dir: stems
lmd_midi_dir: lmd_matched/X/X/X/synthetic.mid
midi_dir: MIDI
normalization_factor: -13.0
normalized: true
overall_gain: 0.2
target_peak: -1.0
stems:
  S00:
    audio_rendered: true
    inst_class: Piano
    integrated_loudness: -14.0
    is_drum: false
    midi_program_name: Acoustic Grand Piano
    midi_saved: true
    plugin_name: piano.nkm
    program_num: 0
  S01:
    audio_rendered: true
    inst_class: Bass
    integrated_loudness: -12.5
    is_drum: false
    midi_program_name: Electric Bass (finger)
    midi_saved: true
    plugin_name: bass.nkm
    program_num: 33
  S02:
    audio_rendered: true
    inst_class: Guitar
    integrated_loudness: -11.0
    is_drum: false
    midi_program_name: Distortion Guitar
    midi_saved: true
    plugin_name: elektrik_guitar.nkm
    program_num: 30
  S03:
    audio_rendered: true
    inst_class: Drums
    integrated_loudness: -10.0
    is_drum: true
    midi_program_name: Drum Kit
    midi_saved: true
    plugin_name: kit.nkm
    program_num: 0
  S04:
    audio_rendered: true
    inst_class: Synth Pad
    integrated_loudness: -16.0
    is_drum: false
    midi_program_name: Pad 1 (new age)
    midi_saved: true
    plugin_name: pad.nkm
    program_num: 88
`;
  writeFileSync(join(projectDir, 'metadata.yaml'), yaml, 'utf8');

  // Broken project: metadata but no MIDI → skipped/parse_error
  const brokenId = 'Track00002';
  const brokenDir = join(rootDir, 'train', brokenId);
  mkdirSync(join(brokenDir, 'MIDI'), { recursive: true });
  writeFileSync(
    join(brokenDir, 'metadata.yaml'),
    `UUID: synthetic000000000000000000000002
audio_dir: stems
midi_dir: MIDI
stems:
  S00:
    audio_rendered: false
    inst_class: Piano
    is_drum: false
    midi_program_name: Acoustic Grand Piano
    midi_saved: true
    program_num: 0
`,
    'utf8'
  );

  return { rootDir, trackId, projectDir };
}
