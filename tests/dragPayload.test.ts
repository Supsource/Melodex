import { describe, expect, it } from 'vitest';

import { MELODEX_MUSICAL_MIME } from '../src/common/musicalContext';
import { readDragPayload, readMusicalDragPayload, setDragPayload } from '../src/renderer/lib/dragPayload';

function transferFromStore(store: Map<string, string>): DataTransfer {
  return {
    store,
    setData(type: string, value: string) {
      this.store.set(type, value);
    },
    getData(type: string) {
      return this.store.get(type) ?? '';
    },
    effectAllowed: 'none'
  } as DataTransfer;
}

describe('dragPayload', () => {
  it('round-trips legacy midiclip JSON as library midi_clip and writes custom MIME', () => {
    const transfer = transferFromStore(new Map());
    setDragPayload(transfer, { type: 'midiclip', id: 'tabla-groove-0' });
    expect(transfer.getData(MELODEX_MUSICAL_MIME).length).toBeGreaterThan(0);
    expect(readMusicalDragPayload(transfer)).toEqual({
      version: 1,
      kind: 'midi_clip',
      source: 'library',
      id: 'tabla-groove-0',
      name: 'tabla-groove-0'
    });
    expect(readDragPayload(transfer)).toMatchObject({
      kind: 'midi_clip',
      source: 'library',
      id: 'tabla-groove-0'
    });
  });

  it('round-trips versioned musical payloads', () => {
    const transfer = transferFromStore(new Map());
    setDragPayload(transfer, {
      version: 1,
      kind: 'midi_clip',
      source: 'timeline',
      id: 'clip-a',
      trackId: 'track-a',
      name: 'Simple Melody'
    });
    expect(readMusicalDragPayload(transfer)).toMatchObject({
      source: 'timeline',
      id: 'clip-a',
      trackId: 'track-a'
    });
  });

  it('reads plain text when application/json is empty', () => {
    const transfer = transferFromStore(
      new Map([['text/plain', JSON.stringify({ type: 'midiclip', id: 'clip-1' })]])
    );
    expect(readMusicalDragPayload(transfer)?.id).toBe('clip-1');
  });
});
