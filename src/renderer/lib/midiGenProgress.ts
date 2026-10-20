import type { MidiGenProgressEvent } from '../../services/midiGeneration/types';
import { getDesktopApi } from './ipc';

/** Label for the running generate_midi step. Only real sidecar state is shown; unknown -> no percentage. */
export function formatMidiGenProgress(event: MidiGenProgressEvent): string {
  switch (event.phase) {
    case 'starting':
      return 'Starting Text2MIDI…';
    case 'running':
      return event.total > 0
        ? `Generating MIDI · ${Math.min(event.done, event.total)} / ${event.total} tokens`
        : 'Generating MIDI…';
    case 'done':
      return 'MIDI generated · placing into project…';
    case 'failed':
      return 'MIDI generation failed';
  }
}

/** Subscribes to real progress events; returns an unsubscribe function (no-op without the Electron bridge). */
export function watchMidiGenProgress(onLabel: (label: string) => void): () => void {
  const sub = getDesktopApi().midiGen.onProgress;
  if (!sub) return () => {};
  return sub((event) => onLabel(formatMidiGenProgress(event)));
}
