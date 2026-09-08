import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { PALETTE_INSTRUMENT_IDS } from '../src/audio/instruments/palette';
import { encodeWavPcm16, generatePaletteSample } from '../src/audio/engine/sfzSampleFactory';

const ROOT = join(process.cwd(), 'assets', 'instruments');
const SAMPLE_RATE = 22050;

const KIT_PIECES = [
  { name: 'kick', key: 36 },
  { name: 'snare', key: 38 },
  { name: 'clap', key: 39 },
  { name: 'rim', key: 37 },
  { name: 'tom', key: 45 },
  { name: 'hat', key: 42 },
  { name: 'openhat', key: 46 },
  { name: 'crash', key: 49 }
] as const;

const VELOCITIES = [
  { tag: 'v1', lovel: 0, hivel: 42, midiVel: 28 },
  { tag: 'v2', lovel: 43, hivel: 84, midiVel: 64 },
  { tag: 'v3', lovel: 85, hivel: 127, midiVel: 110 }
] as const;

const MELODIC_KEYS = [36, 48, 60, 72];

function writeFile(path: string, contents: string | Uint8Array): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, contents);
}

function kitSfz(sfzId: string): string {
  const lines = ['<control>', 'default_path=', '', '<global>', 'amp_veltrack=100', 'ampeg_attack=0.001', 'ampeg_release=0.06'];
  for (const piece of KIT_PIECES) {
    const oneShot = piece.name === 'openhat' || piece.name === 'crash' || piece.name === 'kick';
    for (const vel of VELOCITIES) {
      const sample = `samples/${piece.name}_${vel.tag}.wav`;
      lines.push('<region>');
      lines.push(`sample=${sample}`);
      lines.push(`key=${piece.key}`);
      lines.push(`lokey=${piece.key} hikey=${piece.key}`);
      lines.push(`lovel=${vel.lovel} hivel=${vel.hivel}`);
      lines.push(`pitch_keycenter=${piece.key}`);
      if (piece.name === 'hat' || piece.name === 'openhat') {
        lines.push('group=1');
        lines.push('off_by=1');
      }
      if (oneShot) {
        lines.push('loop_mode=one_shot');
      }
    }
  }
  return lines.join('\n') + `\n// ${sfzId}\n`;
}

function melodicSfz(sfzId: string, loop: boolean): string {
  const lines = [
    '<control>',
    'default_path=',
    '<global>',
    'amp_veltrack=100',
    loop ? 'loop_mode=loop_continuous' : 'loop_mode=no_loop',
    sfzId.includes('pad') ? 'ampeg_attack=0.18' : 'ampeg_attack=0.006',
    sfzId.includes('pad') ? 'ampeg_release=0.45' : 'ampeg_release=0.14'
  ];
  const keys = [...MELODIC_KEYS];
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i]!;
    const lokey = i === 0 ? 0 : Math.ceil((keys[i - 1]! + key) / 2);
    const hikey = i === keys.length - 1 ? 127 : Math.floor((key + keys[i + 1]!) / 2);
    for (const vel of VELOCITIES) {
      lines.push('<region>');
      lines.push(`sample=samples/key${key}_${vel.tag}.wav`);
      lines.push(`lokey=${lokey} hikey=${hikey}`);
      lines.push(`lovel=${vel.lovel} hivel=${vel.hivel}`);
      lines.push(`pitch_keycenter=${key}`);
      if (loop) {
        lines.push('loop_start=2048');
        lines.push('loop_end=12000');
      }
    }
  }
  return lines.join('\n') + `\n// ${sfzId}\n`;
}

function buildKit(sfzId: string): void {
  writeFile(join(ROOT, sfzId, 'instrument.sfz'), kitSfz(sfzId));
  for (const piece of KIT_PIECES) {
    for (const vel of VELOCITIES) {
      const pcm = generatePaletteSample({
        sfzId,
        sample: `${piece.name}.wav`,
        midi: piece.key,
        velocity: vel.midiVel,
        sampleRate: SAMPLE_RATE
      });
      writeFile(join(ROOT, sfzId, 'samples', `${piece.name}_${vel.tag}.wav`), encodeWavPcm16(pcm, SAMPLE_RATE));
    }
  }
}

function buildMelodic(sfzId: string): void {
  const loop = sfzId.includes('pad');
  writeFile(join(ROOT, sfzId, 'instrument.sfz'), melodicSfz(sfzId, loop));
  for (const key of MELODIC_KEYS) {
    for (const vel of VELOCITIES) {
      const pcm = generatePaletteSample({
        sfzId,
        sample: `key${key}.wav`,
        midi: key,
        velocity: vel.midiVel,
        sampleRate: SAMPLE_RATE
      });
      writeFile(join(ROOT, sfzId, 'samples', `key${key}_${vel.tag}.wav`), encodeWavPcm16(pcm, SAMPLE_RATE));
    }
  }
}

for (const id of PALETTE_INSTRUMENT_IDS) {
  if (id.startsWith('kit_')) {
    buildKit(id);
  } else {
    buildMelodic(id);
  }
  console.log(`Wrote ${id}`);
}

writeFile(
  join(ROOT, 'README.md'),
  '# Melodex curated SFZ palette\n\nGenerated multi-velocity instruments used by the SFZ renderer.\nRegenerate with `npm run instruments:build`.\n'
);
