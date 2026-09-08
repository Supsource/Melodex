import { afterEach, describe, expect, it } from 'vitest';

import { midiCorePackDetail } from '../webapps/melodex-web/lib/content/midi-packs';

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe('midiCorePackDetail', () => {
  it('keeps CDN path version separate from manifest packVersion', () => {
    process.env.MELODEX_CONTENT_BASE_URL = 'https://cdn.example.com';
    process.env.MELODEX_MIDI_CORE_VERSION = '1';
    process.env.MELODEX_MIDI_CORE_PACK_VERSION = '3';
    process.env.MELODEX_MIDI_CORE_CLIP_COUNT = '1600';
    process.env.MELODEX_MIDI_CORE_SHA256 = '6c395e32ef75810cdd87d90ddec993317edc97e21162275becc4e4278eab84dc';
    process.env.MELODEX_MIDI_CORE_BYTE_SIZE = '484776';

    const detail = midiCorePackDetail();
    expect(detail.packVersion).toBe(3);
    expect(detail.clipCount).toBe(1600);
    expect(detail.packUrl).toBe('https://cdn.example.com/content/midi/midi-core/v1/pack.zip');
    expect(detail.manifestUrl).toBe('https://cdn.example.com/content/midi/midi-core/v1/manifest.json');
    expect(detail.sha256).toBe('6c395e32ef75810cdd87d90ddec993317edc97e21162275becc4e4278eab84dc');
    expect(detail.byteSize).toBe(484776);
  });
});
