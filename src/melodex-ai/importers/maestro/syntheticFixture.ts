import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { Midi } from '@tonejs/midi';

export interface WriteSyntheticMaestroFixtureOptions {
  /** Directory that will become the MAESTRO root. */
  rootDir: string;
  /** Dataset version stamped in CSV filename. Default `3.0.0`. */
  version?: string;
}

/**
 * Write a tiny MAESTRO-shaped tree (CSV + one MIDI) for CI tests.
 * Does not download Magenta data.
 */
export function writeSyntheticMaestroFixture(
  options: WriteSyntheticMaestroFixtureOptions
): { rootDir: string; midiRelativePath: string; csvPath: string } {
  const version = options.version ?? '3.0.0';
  const rootDir = options.rootDir;
  const yearDir = join(rootDir, '2018');
  mkdirSync(yearDir, { recursive: true });

  const midiRelativePath = '2018/synthetic-piano.midi';
  const midi = new Midi();
  // @tonejs/midi Header exposes tempos via array mutation + update
  midi.header.tempos.push({ ticks: 0, bpm: 120 });
  midi.header.timeSignatures.push({
    ticks: 0,
    timeSignature: [4, 4],
  });
  midi.header.update();

  const track = midi.addTrack();
  track.name = 'Piano';
  track.channel = 0;
  track.instrument.number = 0;
  track.addNote({ midi: 60, ticks: 0, durationTicks: 480, velocity: 0.8 });
  track.addNote({ midi: 64, ticks: 480, durationTicks: 480, velocity: 0.7 });
  track.addNote({ midi: 67, ticks: 960, durationTicks: 480, velocity: 0.75 });

  writeFileSync(join(rootDir, midiRelativePath), Buffer.from(midi.toArray()));

  const csvPath = join(rootDir, `maestro-v${version}.csv`);
  const csv = [
    'canonical_composer,canonical_title,split,year,midi_filename,audio_filename,duration',
    `Johann Sebastian Bach,"Prelude in C, BWV 846",train,2018,${midiRelativePath},2018/synthetic-piano.wav,2.0`,
    `Wolfgang Amadeus Mozart,Missing Piece,test,2017,2017/missing.midi,2017/missing.wav,1.0`,
  ].join('\n');
  writeFileSync(csvPath, csv, 'utf8');

  return { rootDir, midiRelativePath, csvPath };
}
