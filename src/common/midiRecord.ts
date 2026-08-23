import { PPQ, type MidiNoteEvent } from './types';
import { blendQuantizeTimeTicks } from './midiQuantize';

export interface MidiCaptureEvent {
  type: 'on' | 'off';
  pitch: number;
  velocity: number;
  timeSeconds: number;
}

export function secondsToTicks(seconds: number, bpm: number, ppq = PPQ): number {
  const beats = (seconds * Math.max(1, bpm)) / 60;
  return Math.round(beats * ppq);
}

export function assembleRecordedNotes(
  events: MidiCaptureEvent[],
  bpm: number,
  options?: { quantizeStepTicks?: number; quantizeStrength?: number; defaultDurationTicks?: number }
): MidiNoteEvent[] {
  const step = options?.quantizeStepTicks ?? 0;
  const strength = options?.quantizeStrength ?? 1;
  const defaultDur = options?.defaultDurationTicks ?? Math.round(PPQ / 4);
  const stack = new Map<number, MidiCaptureEvent[]>();
  const notes: MidiNoteEvent[] = [];

  const ordered = [...events].sort((a, b) => a.timeSeconds - b.timeSeconds || (a.type === 'on' ? -1 : 1));
  for (const event of ordered) {
    if (event.type === 'on') {
      const bucket = stack.get(event.pitch) ?? [];
      bucket.push(event);
      stack.set(event.pitch, bucket);
      continue;
    }
    const bucket = stack.get(event.pitch) ?? [];
    const on = bucket.pop();
    if (!on) {
      continue;
    }
    stack.set(event.pitch, bucket);
    const startTick = secondsToTicks(on.timeSeconds, bpm);
    const endTick = Math.max(startTick + 1, secondsToTicks(event.timeSeconds, bpm));
    const quantized = step > 0 ? blendQuantizeTimeTicks(startTick, step, strength) : startTick;
    notes.push({
      id: `rec${quantized.toString(16)}${event.pitch.toString(16)}`.slice(0, 16),
      pitch: event.pitch,
      startTick: quantized,
      durationTicks: Math.max(1, endTick - startTick),
      velocity: Math.max(1, Math.min(127, Math.round(on.velocity))),
      channel: 0
    });
  }

  for (const [pitch, bucket] of stack) {
    for (const on of bucket) {
      const startTick = secondsToTicks(on.timeSeconds, bpm);
      const quantized = step > 0 ? blendQuantizeTimeTicks(startTick, step, strength) : startTick;
      notes.push({
        id: `rec${quantized.toString(16)}${pitch.toString(16)}`.slice(0, 16),
        pitch,
        startTick: quantized,
        durationTicks: defaultDur,
        velocity: Math.max(1, Math.min(127, Math.round(on.velocity))),
        channel: 0
      });
    }
  }

  return notes.sort((a, b) => a.startTick - b.startTick || a.pitch - b.pitch);
}

export function mergeRecordedNotes(existing: MidiNoteEvent[], incoming: MidiNoteEvent[]): MidiNoteEvent[] {
  return [...existing, ...incoming].sort((a, b) => a.startTick - b.startTick || a.pitch - b.pitch);
}

export function gridBarsToStepTicks(gridBars: number, beatsPerBar = 4, ppq = PPQ): number {
  return Math.max(1, Math.round(gridBars * beatsPerBar * ppq));
}
