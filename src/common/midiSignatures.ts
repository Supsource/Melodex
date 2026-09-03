import type { MidiNoteEvent } from './types';

const SIGNATURE_QUANTIZE_TICKS = 60;

export function isDrumChannel(channel: number): boolean {
  return channel === 9;
}

export function normalizedMidiSignature(notes: readonly MidiNoteEvent[]): string {
  if (notes.length === 0) {
    return '';
  }

  const drums = notes.every((note) => isDrumChannel(note.channel));
  const tuples = notes
    .map((note) => ({
      start: Math.round(note.startTick / SIGNATURE_QUANTIZE_TICKS) * SIGNATURE_QUANTIZE_TICKS,
      duration: Math.round(note.durationTicks / SIGNATURE_QUANTIZE_TICKS) * SIGNATURE_QUANTIZE_TICKS,
      pitch: note.pitch,
      channel: note.channel
    }))
    .sort((left, right) => left.start - right.start || left.pitch - right.pitch || left.duration - right.duration);

  const minStart = tuples[0]!.start;
  const pitchOffset = drums ? 0 : Math.min(...tuples.map((tuple) => tuple.pitch));

  return tuples
    .map((tuple) => {
      const pitch = drums ? tuple.pitch : tuple.pitch - pitchOffset;
      return `${tuple.start - minStart}:${pitch}:${tuple.duration}`;
    })
    .join('|');
}

export function findDuplicateSignatureClusters(
  entries: ReadonlyArray<{ id: string; signature: string }>
): Array<{ signature: string; ids: string[] }> {
  const bySignature = new Map<string, string[]>();
  for (const entry of entries) {
    const bucket = bySignature.get(entry.signature) ?? [];
    bucket.push(entry.id);
    bySignature.set(entry.signature, bucket);
  }
  return [...bySignature.entries()]
    .filter(([, ids]) => ids.length > 1)
    .map(([signature, ids]) => ({ signature, ids }))
    .sort((left, right) => right.ids.length - left.ids.length);
}
