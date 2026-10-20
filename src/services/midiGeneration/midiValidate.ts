/**
 * Technical MIDI conversion and validation. No musical judgement lives here:
 * only "is this structurally valid MIDI, and does it fit the requested window".
 */
import type { MidiNoteEvent } from '@common/types';
import { getGmMelodicEntry } from '@common/instruments';
import { MidiValidationError, type GeneratedMidiPart, type SidecarMidi } from './types';

export const PPQ = 480;

export function ticksPerBar(timeSignature: string): number {
  const m = /^(\d+)\s*\/\s*(\d+)$/.exec(timeSignature.trim());
  const num = m ? Number(m[1]) : 4;
  const den = m ? Number(m[2]) : 4;
  return Math.round((num * 4 * PPQ) / den);
}

export function formatTimeSignature(sig?: { numerator: number; denominator: number }): string | null {
  return sig ? `${sig.numerator}/${sig.denominator}` : null;
}

/**
 * Convert sidecar tracks to project notes, keep only notes that START inside [0, windowTicks),
 * clip durations at the window end, and validate structure.
 * Throws MidiValidationError for parse-level problems (bad numbers, no tracks).
 */
export function sidecarTracksToParts(
  midi: SidecarMidi,
  windowTicks: number,
  barTicks: number
): { parts: GeneratedMidiPart[]; droppedOutside: number; generatedTicks: number } {
  if (!midi || !Array.isArray(midi.tracks) || midi.tracks.length === 0) {
    throw new MidiValidationError('Text2MIDI returned a MIDI file with no tracks.');
  }
  if (!Number.isFinite(midi.ppq) || midi.ppq <= 0) throw new MidiValidationError('Text2MIDI returned a MIDI file with an invalid tick resolution.');
  const scale = PPQ / midi.ppq;
  let droppedOutside = 0;
  let generatedTicks = 0;
  const parts: GeneratedMidiPart[] = [];
  for (const tr of midi.tracks) {
    const notes: MidiNoteEvent[] = [];
    for (const [i, n] of tr.notes.entries()) {
      const start = Math.round(n.startTick * scale);
      const dur = Math.round(n.durationTicks * scale);
      if (![n.pitch, start, dur, n.velocity].every(Number.isFinite) || n.pitch < 0 || n.pitch > 127 || start < 0 || dur <= 0) {
        throw new MidiValidationError(`Text2MIDI returned an invalid note in track ${tr.index} (index ${i}).`);
      }
      generatedTicks = Math.max(generatedTicks, start + dur);
      if (start >= windowTicks) {
        droppedOutside++;
        continue;
      }
      notes.push({
        id: `g${tr.index.toString(36)}${i.toString(36)}`.slice(0, 16),
        pitch: Math.round(n.pitch),
        startTick: start,
        durationTicks: Math.max(1, Math.min(dur, windowTicks - start)),
        velocity: Math.max(1, Math.min(127, Math.round(n.velocity))),
        channel: tr.isDrum ? 9 : 0
      });
    }
    if (notes.length === 0) continue;
    notes.sort((a, b) => a.startTick - b.startTick || a.pitch - b.pitch);
    const last = notes.reduce((m, x) => Math.max(m, x.startTick + x.durationTicks), 0);
    parts.push({
      index: parts.length,
      name: tr.name,
      instrument: tr.isDrum ? 'Drum kit' : (getGmMelodicEntry(tr.program)?.name ?? `GM program ${tr.program}`),
      bars: Math.max(1, Math.ceil(last / barTicks)),
      program: tr.program,
      isDrum: tr.isDrum,
      notes
    });
  }
  return { parts, droppedOutside, generatedTicks };
}
