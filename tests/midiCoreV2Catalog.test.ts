import { describe, expect, it } from 'vitest';

import { normalizedMidiSignature } from '../src/common/midiSignatures';
import { generateMidiCoreV2Catalog } from '../scripts/lib/midiCoreV2/generate';
import { midiPatterns } from '../src/music/midiPatterns';

describe('midi-core v2 catalog', () => {
  it('builds a fixture catalog without filler ids', () => {
    const { drafts, stats } = generateMidiCoreV2Catalog({ fixture: true, requestedCount: 12 });
    expect(drafts.length).toBe(12);
    expect(drafts.every((draft) => !draft.meta.id.startsWith('fill-'))).toBe(true);
    expect(stats.quality.fillCount).toBe(0);
    expect(stats.uniqueNormalizedSignatures).toBe(drafts.length);
  });

  it('rejects duplicate normalized signatures during selection', () => {
    const { drafts } = generateMidiCoreV2Catalog({ fixture: true, requestedCount: 12 });
    const signatures = drafts.map((draft) => normalizedMidiSignature(draft.notes));
    expect(new Set(signatures).size).toBe(signatures.length);
  });

  it('includes authored hero patterns in full candidate pool selection', () => {
    const { drafts } = generateMidiCoreV2Catalog({ requestedCount: 1600 });
    const ids = new Set(drafts.map((draft) => draft.meta.id));
    for (const pattern of midiPatterns) {
      expect(ids.has(pattern.id)).toBe(true);
    }
  });

  it('uses only allowed bar lengths', () => {
    const { drafts } = generateMidiCoreV2Catalog({ requestedCount: 1600 });
    expect(drafts.every((draft) => [2, 4, 8].includes(draft.meta.bars))).toBe(true);
  });

  it('exposes extended quality report fields', () => {
    const { stats } = generateMidiCoreV2Catalog({ requestedCount: 1600 });
    expect(stats.quality.uniqueRatio).toBeGreaterThanOrEqual(0.95);
    expect(stats.quality.duplicateClusters).toEqual([]);
    expect(stats.byCategoryUnique).toBeTruthy();
    expect(Object.keys(stats.bySourceFamily).length).toBeGreaterThan(0);
  });
});
