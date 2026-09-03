import { Midi } from '@tonejs/midi';

import { PPQ, type MidiNoteEvent } from './types';

function toArrayBuffer(bytes: Uint8Array | ArrayBuffer): ArrayBuffer {
  if (bytes instanceof ArrayBuffer) {
    return bytes;
  }
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function shortNoteId(index: number): string {
  return `n${index.toString(36)}${Math.abs(index * 2654435761).toString(36).slice(0, 6)}`.slice(0, 12);
}

export function midiFileToNoteEvents(bytes: Uint8Array | ArrayBuffer, defaultChannel = 0): MidiNoteEvent[] {
  const midi = new Midi(toArrayBuffer(bytes));
  const notes: MidiNoteEvent[] = [];
  let index = 0;

  for (const track of midi.tracks) {
    const channel = Number.isInteger(track.channel) ? track.channel : defaultChannel;
    for (const note of track.notes) {
      const pitch = Math.round(note.midi);
      const durationTicks = Math.max(1, Math.round(note.durationTicks || (note.duration * PPQ)));
      const startTick = Math.max(0, Math.round(note.ticks));
      const velocity = Math.max(1, Math.min(127, Math.round((note.velocity ?? 0.8) * 127)));
      if (pitch < 0 || pitch > 127 || durationTicks <= 0) {
        continue;
      }
      notes.push({
        id: shortNoteId(index),
        pitch,
        startTick,
        durationTicks,
        velocity,
        channel: channel === 9 ? 9 : defaultChannel
      });
      index += 1;
    }
  }

  return notes.sort((left, right) => left.startTick - right.startTick || left.pitch - right.pitch);
}

export function noteEventsToMidiBytes(notes: MidiNoteEvent[], bpm = 85, name = 'clip'): Uint8Array {
  const midi = new Midi();
  midi.header.setTempo(bpm);
  const track = midi.addTrack();
  track.name = name;
  const secondsPerBeat = 60 / Math.max(1, bpm);

  for (const note of notes) {
    if (note.channel === 9) {
      track.channel = 9;
    }
    track.addNote({
      midi: note.pitch,
      time: (note.startTick / PPQ) * secondsPerBeat,
      duration: (Math.max(1, note.durationTicks) / PPQ) * secondsPerBeat,
      velocity: Math.min(1, Math.max(0, note.velocity / 127))
    });
  }

  return midi.toArray();
}
