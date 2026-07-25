import { describe, expect, it } from 'vitest';

import {
  CORE_STARTUP_CATALOG_PACKS,
  GM_BASIC_CATALOG,
  InstrumentFamily,
  InMemoryKnowledgeRegistry,
  MusicalRole,
  ROLES_CORE_CATALOG,
  asInstrumentId,
  asMoodId,
  asTechniqueId,
  asTimeSignatureId,
  createKnowledgeRuntime,
  loadCatalogs,
  mergeCatalogPacks,
  type KnowledgeCatalogPack,
} from '../../src/melodex-ai/knowledge';

describe('knowledge catalog merge/load', () => {
  it('merges composable packs without conflicts', () => {
    const merged = loadCatalogs([ROLES_CORE_CATALOG, GM_BASIC_CATALOG]);
    expect(merged.loadedPackIds).toEqual(['catalog.roles-core', 'catalog.gm-basic']);
    expect(merged.roles.size).toBeGreaterThan(0);
    expect(merged.instruments.has('instrument.piano.grand')).toBe(true);
  });

  it('throws on duplicate entity ids by default', () => {
    const dup: KnowledgeCatalogPack = {
      id: 'catalog.dup',
      instruments: GM_BASIC_CATALOG.instruments,
    };
    expect(() => mergeCatalogPacks([GM_BASIC_CATALOG, dup])).toThrow(/conflict/i);
  });

  it('allows override conflict policy', () => {
    const overridePack: KnowledgeCatalogPack = {
      id: 'catalog.override-piano',
      instruments: [
        {
          ...GM_BASIC_CATALOG.instruments![0]!,
          name: 'Override Grand',
        },
      ],
    };
    const merged = mergeCatalogPacks([GM_BASIC_CATALOG, overridePack], {
      onConflict: 'override',
    });
    expect(merged.instruments.get('instrument.piano.grand')?.name).toBe('Override Grand');
  });
});

describe('InMemoryKnowledgeRegistry / createKnowledgeRuntime', () => {
  it('resolves core startup knowledge ids', () => {
    const knowledge = createKnowledgeRuntime();

    expect(knowledge.loadedPackIds).toEqual(
      CORE_STARTUP_CATALOG_PACKS.map((p) => p.id)
    );

    const piano = knowledge.getInstrument(asInstrumentId('instrument.piano.grand'));
    expect(piano?.name).toBe('Acoustic Grand Piano');
    expect(piano?.midiProgram).toBe(0);
    expect(piano?.family).toBe(InstrumentFamily.Piano);

    expect(knowledge.getRole(MusicalRole.Lead)?.id).toBe(MusicalRole.Lead);
    expect(knowledge.getTimeSignature(asTimeSignatureId('time_signature.4_4'))?.label).toBe(
      '4/4'
    );
    expect(knowledge.getMood(asMoodId('mood.chill'))?.attributes.energy).toBeDefined();
    expect(
      knowledge.getTechnique(asTechniqueId('technique.articulation.staccato'))?.category
    ).toBe('articulation');

    const counts = knowledge.counts();
    expect(counts.instruments).toBeGreaterThan(10);
    expect(counts.roles).toBe(10);
    expect(counts.timeSignatures).toBeGreaterThan(0);
  });

  it('filters instruments by family and percussion', () => {
    const knowledge = createKnowledgeRuntime();
    const pianos = knowledge.listInstruments({ family: InstrumentFamily.Piano });
    expect(pianos.every((i) => i.family === InstrumentFamily.Piano)).toBe(true);
    expect(pianos.length).toBeGreaterThan(0);

    const kits = knowledge.listInstruments({ isPercussion: true });
    expect(kits.every((i) => i.isPercussion)).toBe(true);
    expect(kits.some((i) => i.id === asInstrumentId('instrument.percussion.kit'))).toBe(
      true
    );
  });

  it('composes additional packs onto a registry', () => {
    const extra: KnowledgeCatalogPack = {
      id: 'catalog.test-extra',
      instruments: [
        {
          id: asInstrumentId('instrument.test.extra'),
          name: 'Extra Test Instrument',
          family: InstrumentFamily.Other,
          playableRange: { min: 48, max: 72 },
          comfortableRange: { min: 48, max: 72 },
          midiProgram: null,
          polyphony: 1,
          isPercussion: false,
        },
      ],
    };

    const knowledge = createKnowledgeRuntime({ additionalPacks: [extra] });
    expect(knowledge.getInstrument(asInstrumentId('instrument.test.extra'))?.name).toBe(
      'Extra Test Instrument'
    );
    expect(knowledge.loadedPackIds).toContain('catalog.test-extra');
    expect(knowledge.loadedPackIds).toContain('catalog.gm-basic');
  });

  it('withCatalogs extends an existing registry', () => {
    const base = InMemoryKnowledgeRegistry.fromCatalogs([ROLES_CORE_CATALOG]);
    const extended = base.withCatalogs([GM_BASIC_CATALOG]);
    expect(extended.getRole(MusicalRole.Bass)).toBeDefined();
    expect(extended.getInstrument(asInstrumentId('instrument.bass.acoustic'))).toBeDefined();
    expect(extended.loadedPackIds).toEqual(['catalog.roles-core', 'catalog.gm-basic']);
  });

  it('returns undefined for unknown ids', () => {
    const knowledge = createKnowledgeRuntime();
    expect(knowledge.getInstrument(asInstrumentId('instrument.does.not.exist'))).toBeUndefined();
    expect(knowledge.hasInstrument(asInstrumentId('instrument.piano.grand'))).toBe(true);
  });
});
