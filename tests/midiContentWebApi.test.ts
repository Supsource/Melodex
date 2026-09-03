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
    process.env.MELODEX_MIDI_CORE_PACK_VERSION = '2';
    process.env.MELODEX_MIDI_CORE_CLIP_COUNT = '520';
    process.env.MELODEX_MIDI_CORE_SHA256 = 'fa800006431baba7c577fb7c12580392e622c977c0cd577b0a5b2459d5b5c2f9';
    process.env.MELODEX_MIDI_CORE_BYTE_SIZE = '163790';

    const detail = midiCorePackDetail();
    expect(detail.packVersion).toBe(2);
    expect(detail.clipCount).toBe(520);
    expect(detail.packUrl).toBe('https://cdn.example.com/content/midi/midi-core/v1/pack.zip');
    expect(detail.manifestUrl).toBe('https://cdn.example.com/content/midi/midi-core/v1/manifest.json');
    expect(detail.sha256).toBe('fa800006431baba7c577fb7c12580392e622c977c0cd577b0a5b2459d5b5c2f9');
    expect(detail.byteSize).toBe(163790);
  });
});
