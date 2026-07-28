import { describe, it, expect } from 'vitest';
import { buildSongDNA } from '../src/core-music/song-dna/SongDNAPlanner';
import { generateSong } from '../src/core-music/generator/SongGenerator';
import { generateProjectMidi } from '../src/services/midiGenerator';
import type { MusicProject } from '../src/common/types';

describe('SongDNA Planning Stage', () => {
  it('creates a comprehensive SongDNA blueprint with all required properties', () => {
    const dna = buildSongDNA({
      theme: 'hope after heartbreak',
      mood: 'uplifting',
      genre: 'modern pop',
      tempo: 118,
      key: 'G Major',
      timeSignature: [4, 4],
      seed: 12345,
    });

    expect(dna).toBeDefined();
    expect(dna.theme).toBe('hope after heartbreak');
    expect(dna.mood).toBe('uplifting');
    expect(dna.genre).toBe('modern pop');
    expect(dna.tempo).toBe(118);
    expect(dna.key).toBe('G Major');
    expect(dna.timeSignature).toEqual([4, 4]);

    // Sections check
    expect(dna.sections.length).toBeGreaterThan(0);
    const sectionNames = dna.sections.map((s) => s.name);
    expect(sectionNames.some((name) => name.toLowerCase().includes('intro') || name.toLowerCase().includes('verse') || name.toLowerCase().includes('chorus'))).toBe(true);

    // Energy Curve check
    expect(dna.energyCurve.length).toEqual(dna.sections.length);
    expect(dna.energyCurve.every((val) => val >= 0 && val <= 100)).toBe(true);

    // Emotional Arc check
    expect(dna.emotionalArc).toBeDefined();

    // Instrument Palette check
    expect(dna.instrumentPalette.length).toBeGreaterThan(0);
    expect(dna.instrumentPalette.some((inst) => inst.name.length > 0)).toBe(true);

    // Main Hook and Motifs check
    expect(dna.mainHookId).toBeDefined();
    expect(dna.secondaryMotifIds.length).toBeGreaterThan(0);

    // Dynamics and Arrangement Density check
    expect(dna.dynamics.length).toEqual(dna.sections.length);
    expect(dna.dynamics.every((d) => ['Sparse', 'Medium', 'Dense'].includes(d))).toBe(true);
    expect(dna.arrangementDensity).toBeGreaterThanOrEqual(0);
    expect(dna.arrangementDensity).toBeLessThanOrEqual(1);
  });

  it('runs SongDNA planning stage prior to note generation in generateSong', () => {
    const song = generateSong({
      tempo: 120,
      key: 'C Major',
      genre: 'lofi',
      mood: 'chill',
      seed: 999,
    });

    expect(song.dna).toBeDefined();
    expect(song.dna?.genre).toBe('lofi');
    expect(song.dna?.mood).toBe('chill');
    expect(song.dna?.tempo).toBe(120);
    expect(song.dna?.key).toBe('C Major');
    expect(song.dna?.sections.length).toBeGreaterThan(0);
    expect(song.dna?.instrumentPalette.length).toBeGreaterThan(0);
  });

  it('attaches coreMusicDNA metadata when generateProjectMidi is called', () => {
    const baseProject: MusicProject = {
      id: 'proj-1',
      name: 'Test Project',
      bpm: 110,
      key: 'A minor',
      timeSignature: '4/4',
      arrangement: [{ id: 'intro', type: 'intro', startBar: 1, length: 4 }],
      tracks: [],
      metadata: {},
      durationBars: 8,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const projectWithMidi = generateProjectMidi(baseProject, { seed: 42 });
    expect(projectWithMidi.metadata?.coreMusicDNA).toBeDefined();
    const dna = projectWithMidi.metadata?.coreMusicDNA as any;
    expect(dna.key).toBe('A minor');
    expect(dna.tempo).toBe(110);
    expect(dna.sections).toBeDefined();
  });
});
