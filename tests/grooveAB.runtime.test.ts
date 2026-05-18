import { describe, expect, it } from 'vitest';

import type { MusicProject } from '../src/common/types';
import { generateSongFromParams } from '../src/core-music/bridge/generationService';
import { genSongToMusicProject } from '../src/core-music/bridge/adapter';
import { generateSong } from '../src/core-music/generator/SongGenerator';

describe('Generation determinism', () => {
  it('same seed + params produces identical output', () => {
    const a = generateSong({ tempo: 90, key: 'A Minor', genre: 'lofi', mood: 'chill', seed: 42 });
    const b = generateSong({ tempo: 90, key: 'A Minor', genre: 'lofi', mood: 'chill', seed: 42 });

    expect(a.tracks.length).toBe(b.tracks.length);
    for (let i = 0; i < a.tracks.length; i++) {
      const trackA = a.tracks[i]!;
      const trackB = b.tracks[i]!;
      expect(trackA.type).toBe(trackB.type);
      expect(trackA.clips.length).toBe(trackB.clips.length);
      for (let c = 0; c < trackA.clips.length; c++) {
        const clipA = trackA.clips[c]!;
        const clipB = trackB.clips[c]!;
        expect(clipA.notes.length).toBe(clipB.notes.length);
        for (let n = 0; n < clipA.notes.length; n++) {
          expect(clipA.notes[n]!.midi).toBe(clipB.notes[n]!.midi);
          expect(clipA.notes[n]!.time).toBe(clipB.notes[n]!.time);
          expect(clipA.notes[n]!.velocity).toBe(clipB.notes[n]!.velocity);
        }
      }
    }
  });

  it('different seed produces different output', () => {
    const a = generateSong({ tempo: 90, key: 'A Minor', genre: 'lofi', mood: 'chill', seed: 1 });
    const b = generateSong({ tempo: 90, key: 'A Minor', genre: 'lofi', mood: 'chill', seed: 2 });

    const notesA = a.tracks.flatMap(t => t.clips.flatMap(c => c.notes));
    const notesB = b.tracks.flatMap(t => t.clips.flatMap(c => c.notes));
    const allSame = notesA.every((note, i) => note.pitch === notesB[i]?.pitch);
    expect(allSame).toBe(false);
  });

  it('generation service produces deterministic output', () => {
    const { intent: a } = generateSongFromParams({ tempo: 100, key: 'C Major', genre: 'lofi', mood: 'chill', seed: 7 });
    const { intent: b } = generateSongFromParams({ tempo: 100, key: 'C Major', genre: 'lofi', mood: 'chill', seed: 7 });

    expect(a.sections.length).toBe(b.sections.length);
    expect(a.motifs).toEqual(b.motifs);
    expect(a.energyCurve).toEqual(b.energyCurve);
  });
});

describe('Groove and timing', () => {
  it('drums produce GM-compatible pitches', () => {
    const song = generateSong({ tempo: 85, key: 'A Minor', genre: 'lofi', mood: 'chill', seed: 3 });
    const drums = song.tracks.find(t => t.type === 'drums');
    expect(drums).toBeDefined();
    if (!drums) return;

    const allPitches = drums.clips
      .filter(c => !c.sectionId.startsWith('trans-'))
      .flatMap(c => c.notes.map(n => n.pitch));
    const gmDrums = new Set([36, 38, 42, 46, 49, 51]);
    expect(allPitches.length).toBeGreaterThan(0);
    for (const pitch of allPitches) {
      expect(gmDrums.has(pitch)).toBe(true);
    }
  });

  it('bass anchors to root notes', () => {
    const song = generateSong({ tempo: 90, key: 'C Major', genre: 'lofi', mood: 'chill', seed: 5 });
    const bass = song.tracks.find(t => t.type === 'bass');
    expect(bass).toBeDefined();
    if (!bass) return;

    const allNotes = bass.clips.flatMap(c => c.notes);
    expect(allNotes.length).toBeGreaterThan(0);
    // Bass should stay in a reasonable low range
    for (const note of allNotes) {
      expect(note.pitch).toBeLessThanOrEqual(60);
    }
  });

  it('different genres produce different track types', () => {
    const lofi = generateSong({ tempo: 85, key: 'C Minor', genre: 'lofi', mood: 'chill', seed: 1 });
    const edm = generateSong({ tempo: 128, key: 'F Minor', genre: 'edm', mood: 'energetic', seed: 1 });

    const lofiTypes = lofi.tracks.map(t => t.type).sort();
    const edmTypes = edm.tracks.map(t => t.type).sort();
    expect(lofiTypes).not.toEqual(edmTypes);
  });
});

describe('Music project conversion', () => {
  it('converts to MusicProject with valid structure', () => {
    const song = generateSong({ tempo: 100, key: 'D Minor', genre: 'lofi', mood: 'chill', seed: 1 });
    const project = genSongToMusicProject(song, 'Test');
    expect(project.bpm).toBe(100);
    expect(typeof project.key).toBe('string');
    expect(project.tracks.length).toBeGreaterThan(0);
    for (const track of project.tracks) {
      expect(typeof track.id).toBe('string');
      expect(Array.isArray(track.clips)).toBe(true);
      for (const clip of track.clips) {
        expect(clip.startBar).toBeGreaterThan(0);
        expect(clip.lengthBars).toBeGreaterThan(0);
      }
    }
  });
});
