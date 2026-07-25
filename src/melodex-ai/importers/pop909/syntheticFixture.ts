import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { Midi } from '@tonejs/midi';

export interface WriteSyntheticPop909FixtureOptions {
  /** Directory that will become the POP909 root. */
  rootDir: string;
}

/**
 * Write a tiny POP909-shaped tree for CI (index.csv + one song + missing song).
 * Does not download the official archive.
 */
export function writeSyntheticPop909Fixture(
  options: WriteSyntheticPop909FixtureOptions
): { rootDir: string; songId: string; midiPath: string; indexPath: string } {
  const rootDir = options.rootDir;
  const songId = '001';
  const songDir = join(rootDir, songId);
  const missingDir = join(rootDir, '002');
  mkdirSync(songDir, { recursive: true });
  mkdirSync(missingDir, { recursive: true });

  const midi = new Midi();
  midi.header.tempos.push({ ticks: 0, bpm: 120 });
  midi.header.timeSignatures.push({
    ticks: 0,
    timeSignature: [4, 4],
  });
  midi.header.update();

  const melody = midi.addTrack();
  melody.name = 'MELODY';
  melody.channel = 0;
  melody.instrument.number = 0;
  melody.addNote({ midi: 72, ticks: 0, durationTicks: 480, velocity: 0.85 });
  melody.addNote({ midi: 74, ticks: 480, durationTicks: 480, velocity: 0.8 });

  const bridge = midi.addTrack();
  bridge.name = 'BRIDGE';
  bridge.channel = 1;
  bridge.instrument.number = 0;
  bridge.addNote({ midi: 67, ticks: 0, durationTicks: 960, velocity: 0.7 });

  const piano = midi.addTrack();
  piano.name = 'PIANO';
  piano.channel = 2;
  piano.instrument.number = 0;
  piano.addNote({ midi: 60, ticks: 0, durationTicks: 480, velocity: 0.75 });
  piano.addNote({ midi: 64, ticks: 0, durationTicks: 480, velocity: 0.7 });
  piano.addNote({ midi: 67, ticks: 0, durationTicks: 480, velocity: 0.7 });
  piano.addNote({ midi: 65, ticks: 480, durationTicks: 480, velocity: 0.72 });
  piano.addNote({ midi: 69, ticks: 480, durationTicks: 480, velocity: 0.72 });
  piano.addNote({ midi: 72, ticks: 480, durationTicks: 480, velocity: 0.72 });

  const midiPath = join(songDir, `${songId}.mid`);
  writeFileSync(midiPath, Buffer.from(midi.toArray()));

  // At 120 BPM, 480 ticks = 0.5s; 960 ticks = 1.0s
  writeFileSync(
    join(songDir, 'chord_midi.txt'),
    [
      '0.0\t0.5\tC:maj',
      '0.5\t1.0\tG:maj',
      '1.0\t1.5\tA:min',
      '1.5\t2.0\tF:maj',
      '',
    ].join('\n'),
    'utf8'
  );

  writeFileSync(
    join(songDir, 'beat_midi.txt'),
    [
      '0.0 1.0 1.0',
      '0.5 1.0 0.0',
      '1.0 1.0 1.0',
      '1.5 1.0 0.0',
      '',
    ].join('\n'),
    'utf8'
  );

  writeFileSync(
    join(songDir, 'key_audio.txt'),
    '0.0\t2.0\tC:maj\n',
    'utf8'
  );

  writeFileSync(
    join(songDir, 'phrase.txt'),
    ['0.0\t1.0\tverse', '1.0\t2.0\tchorus', ''].join('\n'),
    'utf8'
  );

  // Song 002 listed but MIDI missing → skipped
  writeFileSync(
    join(missingDir, 'chord_midi.txt'),
    '0.0\t1.0\tC:maj\n',
    'utf8'
  );

  const indexPath = join(rootDir, 'index.csv');
  const csv = [
    'song_id,name,artist,modify_times,num_beats_per_measure,num_quavers_per_beat',
    '001,Synthetic Pop Song,Melodex Test,1,4,2',
    '002,Missing MIDI Song,Melodex Test,0,4,2',
  ].join('\n');
  writeFileSync(indexPath, csv, 'utf8');

  return { rootDir, songId, midiPath, indexPath };
}
