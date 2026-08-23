export interface MidiInputDevice {
  id: string;
  name: string;
}

type NoteHandler = (event: { type: 'on' | 'off'; pitch: number; velocity: number; timeSeconds: number }) => void;

let midiAccess: MIDIAccess | null = null;
let selectedId: string | null = null;
const handlers = new Set<NoteHandler>();

function onMidiMessage(event: MIDIMessageEvent): void {
  const data = event.data;
  if (!data || data.length < 2) return;
  const status = data[0]! & 0xf0;
  const pitch = data[1]!;
  const velocity = data[2] ?? 0;
  const timeSeconds = (typeof event.timeStamp === 'number' ? event.timeStamp : performance.now()) / 1000;
  if (status === 0x90 && velocity > 0) {
    for (const handler of handlers) handler({ type: 'on', pitch, velocity, timeSeconds });
  } else if (status === 0x80 || (status === 0x90 && velocity === 0)) {
    for (const handler of handlers) handler({ type: 'off', pitch, velocity: 0, timeSeconds });
  }
}

function bindInputs(access: MIDIAccess): void {
  for (const input of access.inputs.values()) {
    input.onmidimessage = null;
    if (!selectedId || input.id === selectedId) {
      input.onmidimessage = onMidiMessage;
    }
  }
}

export async function requestMidiAccess(): Promise<MidiInputDevice[]> {
  if (typeof navigator === 'undefined' || typeof navigator.requestMIDIAccess !== 'function') {
    throw new Error('Web MIDI is not available in this environment.');
  }
  midiAccess = await navigator.requestMIDIAccess({ sysex: false });
  midiAccess.onstatechange = () => {
    if (midiAccess) bindInputs(midiAccess);
  };
  bindInputs(midiAccess);
  return listMidiInputs();
}

export function listMidiInputs(): MidiInputDevice[] {
  if (!midiAccess) return [];
  return [...midiAccess.inputs.values()].map((input) => ({ id: input.id, name: input.name || input.id }));
}

export function setMidiInputDevice(id: string | null): void {
  selectedId = id;
  if (midiAccess) bindInputs(midiAccess);
}

export function subscribeMidiNotes(handler: NoteHandler): () => void {
  handlers.add(handler);
  return () => {
    handlers.delete(handler);
  };
}
