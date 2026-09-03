import { describe, expect, it } from 'vitest';

import { readDragPayload, setDragPayload } from '../src/renderer/lib/dragPayload';

describe('dragPayload', () => {
  it('round-trips midi clip payloads through json and plain text', () => {
    const transfer = {
      store: new Map<string, string>(),
      setData(type: string, value: string) {
        this.store.set(type, value);
      },
      getData(type: string) {
        return this.store.get(type) ?? '';
      },
      effectAllowed: 'none'
    } as DataTransfer;

    setDragPayload(transfer, { type: 'midiclip', id: 'tabla-groove-0' });
    expect(readDragPayload(transfer)).toEqual({ type: 'midiclip', id: 'tabla-groove-0' });
  });

  it('reads plain text when application/json is empty', () => {
    const transfer = {
      store: new Map<string, string>([
        ['text/plain', JSON.stringify({ type: 'midiclip', id: 'clip-1' })]
      ]),
      setData() {},
      getData(type: string) {
        return this.store.get(type) ?? '';
      },
      effectAllowed: 'none'
    } as DataTransfer;

    expect(readDragPayload(transfer)).toEqual({ type: 'midiclip', id: 'clip-1' });
  });
});
