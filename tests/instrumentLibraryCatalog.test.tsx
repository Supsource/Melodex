/** @vitest-environment jsdom */
import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

vi.mock('electron', () => ({
  app: {
    getPath: (name: string) => join(tmpdir(), `melodex-test-${name}`)
  }
}));

import { applyTrackInstrumentSelection, instrumentIdFromName, isAudioInstrumentId } from '../src/common/audio';
import { GM_LIBRARY_INSTRUMENTS, isGmLibraryProgram } from '../src/common/instruments';
import type { Track } from '../src/common/types';
import {
  getLibraryCatalog,
  searchLibraryCatalog,
  SPECIALIZED_LIBRARY_IDS
} from '../src/audio/instruments/instrumentBrowser';
import {
  getInstrumentDefinition,
  isInstrumentId
} from '../src/audio/instruments/instrumentRegistry';
import { InstrumentList } from '../src/renderer/components/LibraryPanel/InstrumentList';

describe('GM library allowlist', () => {
  it('includes 120 conventional programs and excludes sound effects 120–127', () => {
    expect(GM_LIBRARY_INSTRUMENTS).toHaveLength(120);
    expect(GM_LIBRARY_INSTRUMENTS.every((entry) => isGmLibraryProgram(entry.gmProgram))).toBe(true);
    expect(GM_LIBRARY_INSTRUMENTS.some((entry) => entry.gmProgram >= 120)).toBe(false);
  });
});

describe('instrument library catalog', () => {
  it('has 100+ unique playable catalog ids', () => {
    const catalog = getLibraryCatalog();
    const ids = catalog.map((entry) => entry.definition.id);
    expect(ids.length).toBeGreaterThanOrEqual(100);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('includes former Quick Add instruments in the catalog', () => {
    const labels = getLibraryCatalog().map((entry) => entry.label ?? entry.definition.name);
    expect(labels).toEqual(expect.arrayContaining([
      'Drum Kit',
      'Bass Synth',
      'Piano',
      'Pads',
      'Lead Synth',
      'Guitar',
      'Strings',
      'Ambient'
    ]));
  });

  it('maps every catalog GM instrument to a valid unique program', () => {
    const programs = new Set<number>();
    for (const entry of getLibraryCatalog()) {
      if (!entry.definition.id.startsWith('gm-')) {
        continue;
      }
      expect(entry.definition.programNumber).toBeGreaterThanOrEqual(0);
      expect(entry.definition.programNumber).toBeLessThanOrEqual(119);
      expect(programs.has(entry.definition.programNumber)).toBe(false);
      programs.add(entry.definition.programNumber);
      expect(getInstrumentDefinition(entry.definition.id)?.programNumber).toBe(entry.definition.programNumber);
    }
    expect(programs.size).toBe(120);
  });

  it('keeps specialized Melodex instruments', () => {
    for (const id of ['rhodes', '808Bass', 'sitar', 'tabla', 'dholak', 'tanpura', 'harmonium'] as const) {
      expect(isInstrumentId(id)).toBe(true);
      expect(getInstrumentDefinition(id)?.id).toBe(id);
      expect(SPECIALIZED_LIBRARY_IDS).toContain(id);
    }
  });

  it('keeps generated-grid ids valid without requiring them in the catalog', () => {
    expect(isInstrumentId('piano_grand')).toBe(true);
    expect(isInstrumentId('grandPiano')).toBe(true);
    expect(getLibraryCatalog().some((entry) => entry.definition.id === 'piano_grand')).toBe(false);
  });

  it('routes representative instruments to the correct GM programs', () => {
    expect(getInstrumentDefinition('gm-000')?.programNumber).toBe(0);
    expect(getInstrumentDefinition('gm-004')?.programNumber).toBe(4);
    expect(getInstrumentDefinition('gm-024')?.programNumber).toBe(24);
    expect(getInstrumentDefinition('gm-033')?.programNumber).toBe(33);
    expect(getInstrumentDefinition('gm-040')?.programNumber).toBe(40);
    expect(getInstrumentDefinition('gm-056')?.programNumber).toBe(56);
    expect(getInstrumentDefinition('gm-073')?.programNumber).toBe(73);
    expect(getInstrumentDefinition('gm-080')?.programNumber).toBe(80);
    expect(getInstrumentDefinition('gm-088')?.programNumber).toBe(88);
    expect(getInstrumentDefinition('gm-104')?.programNumber).toBe(104);
    expect(getInstrumentDefinition('sitar')?.id).toBe('sitar');
    expect(getInstrumentDefinition('gm-104')?.id).not.toBe('sitar');
  });

  it('searches names, aliases, and categories', () => {
    const by = (query: string) => searchLibraryCatalog(query).map((entry) => entry.definition.id);

    expect(by('violin')).toContain('gm-040');
    expect(by('grand').some((id) => id === 'gm-000' || id === 'gm-002')).toBe(true);
    expect(by('electric').length).toBeGreaterThan(0);
    expect(by('bass').length).toBeGreaterThan(0);
    expect(by('sax').length).toBeGreaterThan(0);
    expect(by('synth').length).toBeGreaterThan(0);
    expect(by('guitar').length).toBeGreaterThan(0);
    expect(by('piano').length).toBeGreaterThan(0);
    expect(by('EP')).toContain('gm-004');
    expect(by('808')).toContain('808Bass');
  });
});

describe('instrumentIdFromName', () => {
  it('resolves locked aliases deterministically', () => {
    expect(instrumentIdFromName('Rhodes')).toBe('rhodes');
    expect(instrumentIdFromName('electric piano')).toBe('gm-004');
    expect(instrumentIdFromName('grand piano')).toBe('gm-000');
    expect(instrumentIdFromName('acoustic grand piano')).toBe('gm-000');
    expect(instrumentIdFromName('upright bass')).toBe('gm-032');
    expect(instrumentIdFromName('muted trumpet')).toBe('gm-059');
    expect(instrumentIdFromName('808')).toBe('808Bass');
  });

  it('keeps exact existing ids', () => {
    expect(instrumentIdFromName('grandPiano')).toBe('grandPiano');
    expect(instrumentIdFromName('tabla')).toBe('tabla');
  });
});

describe('applyTrackInstrumentSelection', () => {
  const baseTrack = (): Track => ({
    id: 't1',
    name: 'Keys',
    type: 'piano',
    clips: [],
    color: '#ffd166',
    volume: -6,
    pan: 0,
    muted: false,
    solo: false,
    instrumentId: 'grandPiano',
    gmProgram: 0
  });

  it('writes instrumentId and overwrites stale gmProgram', () => {
    const next = applyTrackInstrumentSelection(baseTrack(), 'gm-056');
    expect(next.instrumentId).toBe('gm-056');
    expect(next.gmProgram).toBe(56);
  });
});

describe('Library InstrumentList UX', () => {
  it('lists former Quick Add instruments in the catalog and can search Violin', () => {
    const selections: Array<{ instrumentId?: string; name?: string }> = [];
    render(
      <InstrumentList
        onSelect={(request) => {
          selections.push(request);
        }}
      />
    );

    expect(screen.queryByText('Quick Add')).toBeNull();

    fireEvent.change(screen.getByPlaceholderText('Search instruments'), { target: { value: 'drum kit' } });
    expect(screen.getByRole('button', { name: 'Drum Kit' })).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText('Search instruments'), { target: { value: 'bass synth' } });
    expect(screen.getByRole('button', { name: 'Bass Synth' })).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText('Search instruments'), { target: { value: 'violin' } });
    fireEvent.click(screen.getByRole('button', { name: 'Violin' }));
    expect(selections.at(-1)?.instrumentId).toBe('gm-040');
  });
});

describe('project instrument persistence', () => {
  it('round-trips gm instrument ids and programs through .musicproj', async () => {
    const { createNewProject, saveProject, loadProject } = await import('../src/services/projectService');
    const dir = await mkdtemp(join(tmpdir(), 'melodex-inst-'));

    try {
      const base = await createNewProject('Instrument Persist');
      const track = applyTrackInstrumentSelection(
        {
          id: randomUUID(),
          name: 'Trumpet',
          type: 'lead',
          clips: [],
          color: '#ff9ecf',
          volume: -6,
          pan: 0,
          muted: false,
          solo: false,
          instrumentId: 'gm-000',
          gmProgram: 0,
          midiData: { clips: [], template: 'lofi' }
        },
        'gm-056'
      );

      const outPath = join(dir, 'test.musicproj');
      await saveProject({ ...base, tracks: [track] }, outPath, { appendHistorySnapshot: false });
      const loaded = await loadProject(outPath);

      expect(isAudioInstrumentId(loaded.tracks[0]?.instrumentId)).toBe(true);
      expect(loaded.tracks[0]?.instrumentId).toBe('gm-056');
      expect(loaded.tracks[0]?.gmProgram).toBe(56);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
