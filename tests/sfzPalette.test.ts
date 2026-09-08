import { describe, expect, it } from 'vitest';

import { parseSfz } from '../src/audio/engine/sfzParser';
import { isPaletteInstrumentId, preferPaletteInstrumentId, PALETTE_INSTRUMENT_IDS } from '../src/audio/instruments/palette';
import { getInstrumentDefinition } from '../src/audio/instruments/instrumentRegistry';
import { getProductionPreset } from '../src/renderer/audio/productionPresets';
import { buildSectionPerformanceProfile } from '../src/core-music/performance-brain/SectionPerformanceProfile';
import { renderExpressiveNotes } from '../src/core-music/performance-brain/expressiveRenderer';
import type { GenNote } from '../src/core-music/types/note';
import type { SectionIntent } from '../src/core-music/types/song';

describe('SFZ palette parser', () => {
  it('parses velocity layers, choke groups, and keycenters', () => {
    const regions = parseSfz(`
<global>
amp_veltrack=100
ampeg_attack=0.001
<group>
group=1
off_by=1
<region>
sample=hat_v1.wav
key=42
lovel=0
hivel=63
<region>
sample=openhat_v3.wav
key=46
lovel=64
hivel=127
loop_mode=one_shot
`);
    expect(regions).toHaveLength(2);
    expect(regions[0]?.lokey).toBe(42);
    expect(regions[0]?.group).toBe(1);
    expect(regions[1]?.loopMode).toBe('one_shot');
    expect(regions[1]?.offBy).toBe(1);
  });
});

describe('palette registry', () => {
  it('registers all 15 curated instruments as SFZ', () => {
    expect(PALETTE_INSTRUMENT_IDS).toHaveLength(15);
    for (const id of PALETTE_INSTRUMENT_IDS) {
      expect(isPaletteInstrumentId(id)).toBe(true);
      const def = getInstrumentDefinition(id);
      expect(def?.renderPreferred).toBe('sfz');
      expect(def?.sfzId).toBe(id);
      expect(getProductionPreset(id)).toBeDefined();
    }
  });

  it('maps legacy GM-ish ids onto the palette', () => {
    expect(preferPaletteInstrumentId('drum_lofi')).toBe('kit_lofi');
    expect(preferPaletteInstrumentId('grandPiano')).toBe('piano_grand_studio');
    expect(preferPaletteInstrumentId('808Bass')).toBe('808_clean_sub');
  });
});

describe('expressive renderer', () => {
  it('keeps pitch identity while varying performance between occurrences', () => {
    const notes: GenNote[] = [
      { pitch: 60, startBeat: 0, duration: 1, velocity: 0.7 },
      { pitch: 64, startBeat: 1, duration: 1, velocity: 0.65 },
      { pitch: 67, startBeat: 2, duration: 1, velocity: 0.6 }
    ];
    const section: SectionIntent = {
      id: 'chorus-1',
      type: 'chorus',
      index: 0,
      startBar: 1,
      length: 8,
      energy: 0.8,
      density: 0.7,
      intensity: 0.8,
      harmonicTension: 0.4,
      dominantRole: 'climax',
      transitionIn: null,
      transitionOut: null
    };
    const first = buildSectionPerformanceProfile(section, { role: 'melody' }, { seed: 7, genre: 'lofi', sections: [section] }, { occurrence: 0 });
    const second = buildSectionPerformanceProfile(
      { ...section, id: 'chorus-2', index: 1 },
      { role: 'melody' },
      { seed: 7, genre: 'lofi', sections: [section, { ...section, id: 'chorus-2', index: 1 }] },
      { identityPreserving: true, occurrence: 1 }
    );
    const a = renderExpressiveNotes(notes, first, { genre: 'lofi', sectionLengthBeats: 32 });
    const b = renderExpressiveNotes(notes, second, { genre: 'lofi', sectionLengthBeats: 32 });
    expect(a.map((n) => n.pitch)).toEqual(notes.map((n) => n.pitch));
    expect(b.map((n) => n.pitch)).toEqual(notes.map((n) => n.pitch));
    expect(a.map((n) => n.velocity)).not.toEqual(b.map((n) => n.velocity));
  });
});
