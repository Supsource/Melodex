import { describe, expect, it } from 'vitest';

import { buildSongIntent } from '../src/core-music/song-brain/SongBrain';
import { generateSong } from '../src/core-music/generator/SongGenerator';
import { generateSongFromParams, generateTrackRange, regenerateFromIntent, generateClipsForProjectTrack } from '../src/core-music/bridge/generationService';
import { genSongToMusicProject } from '../src/core-music/bridge/adapter';
import { buildFullSongHarmonicPlan } from '../src/core-music/harmony/HarmonicArchitect';
import { generateSectionPhrases, buildMotifSignature, phrasesToNotes } from '../src/core-music/melody/MelodyArchitect';
import { generateBassLine } from '../src/core-music/generator/BassLine';
import { generateMidiPatch, applyMidiPatchWithStats, generateAddedInstrumentClips } from '../src/services/midiGenerator';
import type { MidiNoteEvent, MusicProject, Track } from '../src/common/types';
import { getTrackClips } from '../src/common/tracks';

describe('SongBrain', () => {
  it('builds a SongIntent with sections', () => {
    const intent = buildSongIntent({
      tempo: 85,
      key: 'C Minor',
      genre: 'lofi',
      mood: 'chill',
      seed: 42,
    });

    expect(intent.tempo).toBe(85);
    expect(intent.key).toBe('C Minor');
    expect(intent.sections.length).toBeGreaterThan(0);
    expect(intent.sections[0]?.type).toBe('intro');
    expect(intent.totalBars).toBeGreaterThan(0);
    expect(intent.scale.length).toBeGreaterThan(0);
  });

  it('produces deterministic output for same seed', () => {
    const a = buildSongIntent({ tempo: 100, key: 'C Major', genre: 'lofi', mood: 'chill', seed: 42 });
    const b = buildSongIntent({ tempo: 100, key: 'C Major', genre: 'lofi', mood: 'chill', seed: 42 });
    expect(a.sections).toEqual(b.sections);
    expect(a.motifs).toEqual(b.motifs);
  });

  it('produces different output for different seeds', () => {
    const a = buildSongIntent({ tempo: 100, key: 'C Major', genre: 'lofi', mood: 'chill', seed: 42 });
    const b = buildSongIntent({ tempo: 100, key: 'C Major', genre: 'lofi', mood: 'chill', seed: 99 });
    expect(a.motifs).not.toEqual(b.motifs);
  });

  it('builds energy curve matching total bars', () => {
    const intent = buildSongIntent({ tempo: 120, key: 'D Minor', genre: 'edm', mood: 'energetic', seed: 1 });
    expect(intent.energyCurve.length).toBeGreaterThanOrEqual(intent.totalBars - 1);
    expect(intent.energyCurve.every(p => p.energy >= 0 && p.energy <= 1)).toBe(true);
  });
});

describe('SongGenerator', () => {
  it('generates a complete song with all tracks', () => {
    const song = generateSong({
      tempo: 85,
      key: 'C Minor',
      genre: 'lofi',
      mood: 'chill',
      seed: 42,
    });

    expect(song.tempo).toBe(85);
    expect(song.key).toBe('C Minor');
    expect(song.tracks.length).toBeGreaterThan(0);
    expect(song.totalBars).toBeGreaterThan(0);
  });

  it('generates drums with notes', () => {
    const song = generateSong({ tempo: 90, key: 'A Minor', genre: 'lofi', mood: 'chill', seed: 7 });
    const drums = song.tracks.find(t => t.type === 'drums');
    expect(drums).toBeDefined();
    expect(drums!.clips.length).toBeGreaterThan(0);
    const allNotes = drums!.clips.flatMap(c => c.notes);
    expect(allNotes.length).toBeGreaterThan(0);
  });

  it('generates melody with notes', () => {
    const song = generateSong({ tempo: 100, key: 'C Major', genre: 'jazz', mood: 'focused', seed: 3 });
    const melody = song.tracks.find(t => t.type === 'melody');
    expect(melody).toBeDefined();
    const allNotes = melody!.clips.flatMap(c => c.notes);
    expect(allNotes.length).toBeGreaterThan(0);
  });

  it('generates bass with notes', () => {
    const song = generateSong({ tempo: 90, key: 'G Major', genre: 'lofi', mood: 'chill', seed: 5 });
    const bass = song.tracks.find(t => t.type === 'bass');
    expect(bass).toBeDefined();
    const allNotes = bass!.clips.flatMap(c => c.notes);
    expect(allNotes.length).toBeGreaterThan(0);
  });

  it('keeps generated bass monophonic with safer deep-sub velocities', () => {
    const intent = buildSongIntent({ tempo: 85, key: 'A Minor', genre: 'lofi', mood: 'chill', seed: 501 });
    const plan = buildFullSongHarmonicPlan(intent, 'bass-crackle-guard')[0]!;
    const notes = generateBassLine(8, 0.92, plan, { genre: 'lofi' }, 'bass-crackle-guard', { pitchShift: -12 });

    expect(notes.length).toBeGreaterThan(0);
    for (let i = 1; i < notes.length; i += 1) {
      const prev = notes[i - 1]!;
      const cur = notes[i]!;
      expect(prev.startBeat + prev.duration).toBeLessThanOrEqual(cur.startBeat + 1e-6);
    }
    for (const note of notes) {
      if (note.pitch <= 32) {
        expect(note.velocity).toBeLessThanOrEqual(0.72);
      }
    }
  });

  it('respects genre-specific instrument roles', () => {
    const lofi = generateSong({ tempo: 85, key: 'C Minor', genre: 'lofi', mood: 'chill', seed: 1 });
    const bollywood = generateSong({ tempo: 100, key: 'C Minor', genre: 'bollywood', mood: 'emotional', seed: 1 });
    const edm = generateSong({ tempo: 128, key: 'F Minor', genre: 'edm', mood: 'energetic', seed: 1 });
    expect(lofi.tracks.some(t => t.type === 'drums')).toBe(true);
    expect(bollywood.tracks.some(t => t.type === 'strings')).toBe(true);
    expect(edm.tracks.some(t => t.type === 'fx')).toBe(true);
  });
});

describe('GenerationService', () => {
  it('generates a project from params', () => {
    const { project, intent } = generateSongFromParams({
      tempo: 90,
      key: 'A Minor',
      genre: 'lofi',
      mood: 'chill',
      seed: 10,
    });

    expect(project).toBeDefined();
    expect(project.bpm).toBe(90);
    expect(project.key).toBe('A Minor');
    expect(project.tracks.length).toBeGreaterThan(0);
    expect(intent.sections.length).toBeGreaterThan(0);
  });

  it('generated project tracks have clips with notes', () => {
    const { project } = generateSongFromParams({
      tempo: 120,
      key: 'C Major',
      genre: 'edm',
      mood: 'energetic',
      seed: 20,
    });

    for (const track of project.tracks) {
      expect(track.clips).toBeDefined();
      for (const clip of track.clips) {
        expect(clip.notes.length).toBeGreaterThanOrEqual(0);
        expect(clip.startBar).toBeGreaterThan(0);
        expect(clip.lengthBars).toBeGreaterThan(0);
      }
    }
  });
});

describe('Bounded generation', () => {
  it('generateTrackRange returns clips for overlapping sections only', () => {
    const intent = buildSongIntent({ tempo: 90, key: 'A Minor', genre: 'lofi', mood: 'chill', seed: 42 });
    const drumsRole = intent.instrumentRoles.find(r => r.role === 'rhythm');
    if (!drumsRole) return;

    // Pick a verse/chorus section where drums are guaranteed active
    const verseSection = intent.sections.find(s => s.type === 'verse' || s.type === 'chorus');
    if (!verseSection) return;

    const clips = generateTrackRange({
      intent,
      trackId: drumsRole.trackId,
      startBar: verseSection.startBar,
      lengthBars: verseSection.length,
    });
    expect(clips.length).toBeGreaterThan(0);
    expect(clips.every(c => c.sectionId === verseSection.id)).toBe(true);
  });

  it('regenerateFromIntent scoped to a section preserves others', () => {
    const intent = buildSongIntent({ tempo: 100, key: 'C Major', genre: 'lofi', mood: 'chill', seed: 10 });
    const targetSectionId = intent.sections[0]!.id;
    const { song } = regenerateFromIntent({
      intent,
      targetSectionIds: [targetSectionId],
    });
    for (const track of song.tracks) {
      expect(track.clips.every(c => c.sectionId === targetSectionId)).toBe(true);
    }
  });
});

describe('MIDI patch system', () => {
  function makeNote(id: string, pitch: number, time: number, duration: number, velocity: number): MidiNoteEvent {
    return { id, pitch, midi: pitch, startTick: 0, durationTicks: 1, velocity, channel: 0, time, duration };
  }

  it('velocity patch changes note velocities', () => {
    const notes = [makeNote('a', 60, 0, 0.5, 80), makeNote('b', 64, 0.5, 0.5, 70)];
    const patch = generateMidiPatch({
      track: { id: 't1', name: 'Drums', type: 'drums', clips: [], color: '#fff', volume: 0, pan: 0, muted: false, solo: false },
      section: { id: 's1', section: 'verse', barStart: 1, barLength: 4 },
      existingNotes: notes,
      changes: { velocityDelta: 10 },
    });
    expect(patch.operations.length).toBeGreaterThan(0);
    expect(patch.operations.some(op => op.type === 'change_velocity')).toBe(true);

    const result = applyMidiPatchWithStats(notes, patch.operations, { startBar: 1, lengthBars: 4 });
    expect(result.stats.velocityChanges).toBe(2);
    expect(result.notes.every(n => n.velocity > 70)).toBe(true);
  });

  it('density decrease removes notes', () => {
    const notes = Array.from({ length: 10 }, (_, i) => makeNote(`n${i}`, 36 + i, i * 0.25, 0.2, 80));
    const result = applyMidiPatchWithStats(notes, [{ type: 'change_density', percent: -0.5 }], { startBar: 1, lengthBars: 4 });
    expect(result.stats.notesRemoved).toBeGreaterThan(0);
    expect(result.notes.length).toBeLessThan(notes.length);
  });

  it('punchier on drums produces both velocity and density ops', () => {
    const notes = [makeNote('k1', 36, 0, 0.2, 80), makeNote('s1', 38, 0.5, 0.2, 70)];
    const track: Track = { id: 't1', name: 'Drums', type: 'drums', clips: [], color: '#fff', volume: 0, pan: 0, muted: false, solo: false };
    const patch = generateMidiPatch({
      track,
      section: { id: 's1', section: 'chorus', barStart: 1, barLength: 4 },
      existingNotes: notes,
      changes: { punchier: true },
    });
    expect(patch.operations.some(op => op.type === 'change_velocity')).toBe(true);
    expect(patch.operations.some(op => op.type === 'change_density')).toBe(true);
  });

  it('uses patchBaselineIntensity so persist cannot zero an intensity delta', () => {
    const notes = [makeNote('k1', 36, 0, 0.2, 80)];
    const track: Track = {
      id: 't1',
      name: 'Drums',
      type: 'drums',
      clips: [],
      color: '#fff',
      volume: 0,
      pan: 0,
      muted: false,
      solo: false,
      midiData: { clips: [], intensity: 0.9, noteDensity: 0.58 },
    };
    const withoutBaseline = generateMidiPatch({
      track,
      section: { id: 's1', section: 'chorus', barStart: 9, barLength: 8 },
      existingNotes: notes,
      changes: { intensity: 0.9 },
    });
    expect(withoutBaseline.operations.some((op) => op.type === 'change_velocity')).toBe(false);

    const withBaseline = generateMidiPatch({
      track,
      section: { id: 's1', section: 'chorus', barStart: 9, barLength: 8 },
      existingNotes: notes,
      changes: { intensity: 0.9, patchBaselineIntensity: 0.4 },
    });
    expect(withBaseline.operations.some((op) => op.type === 'change_velocity')).toBe(true);
  });

  it('does not invent notes from an unused drumPattern object', () => {
    const notes = [makeNote('k1', 36, 0, 0.2, 80)];
    const track: Track = { id: 't1', name: 'Drums', type: 'drums', clips: [], color: '#fff', volume: 0, pan: 0, muted: false, solo: false };
    const patch = generateMidiPatch({
      track,
      section: { id: 's1', section: 'chorus', barStart: 9, barLength: 8 },
      existingNotes: notes,
      changes: { drumPattern: { kick: [0, 1.5, 2.75], snare: [1, 3] } },
    });
    expect(patch.operations.some((op) => op.type === 'change_density' || op.type === 'add_notes')).toBe(false);
  });

  it('generateClipsForProjectTrack creates bass notes for a verse section', () => {
    const intent = buildSongIntent({ tempo: 85, key: 'A Minor', genre: 'lofi', mood: 'chill', seed: 42 });
    const track: Track = {
      id: 'bass-1',
      name: 'Bass',
      type: 'bass',
      clips: [],
      color: '#58d5ff',
      volume: -4,
      pan: 0,
      muted: false,
      solo: false,
    };
    const clips = generateClipsForProjectTrack({
      intent,
      track,
      section: { id: 'verse-1', type: 'verse', startBar: 5, length: 8 },
      seed: 'test-bass-verse',
    });
    expect(clips.length).toBeGreaterThan(0);
    expect(clips[0]?.notes.length).toBeGreaterThan(0);
  });

  it('generateAddedInstrumentClips merges generated clips into a project track', () => {
    const project: MusicProject = {
      id: 'proj-1',
      name: 'Test',
      bpm: 85,
      key: 'A Minor',
      timeSignature: '4/4',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      durationBars: 32,
      arrangement: [
        { id: 'section-1-intro', type: 'intro', startBar: 1, length: 4 },
        { id: 'section-2-verse', type: 'verse', startBar: 5, length: 8 },
      ],
      tracks: [{
        id: 'bass-1',
        name: 'Lofi Sub Bass',
        type: 'bass',
        clips: [],
        color: '#58d5ff',
        volume: -4,
        pan: 0,
        muted: false,
        solo: false,
      }],
      metadata: { style: 'lofi', mood: 'chill' },
    };

    const result = generateAddedInstrumentClips(
      project,
      project.tracks[0]!,
      [project.arrangement[1]!],
      { generationToken: 'add-bass-verse' }
    );

    const bass = result.tracks.find((entry) => entry.id === 'bass-1');
    const clips = bass ? getTrackClips(bass) : [];
    expect(clips.length).toBeGreaterThan(0);
    expect(clips.reduce((total, clip) => total + clip.notes.length, 0)).toBeGreaterThan(0);
    expect(result.metadata.coreMusicIntent).toBeTruthy();
  });
});

describe('Adapter', () => {
  it('converts GenSong to MusicProject format', () => {
    const song = generateSong({ tempo: 100, key: 'D Minor', genre: 'lofi', mood: 'chill', seed: 1 });
    const project = genSongToMusicProject(song, 'Test Song');
    expect(project.bpm).toBe(100);
    expect(project.tracks.length).toBe(song.tracks.length);
    expect(project.arrangement.length).toBeGreaterThan(0);
  });

  it('project tracks have required fields', () => {
    const song = generateSong({ tempo: 90, key: 'C Major', genre: 'lofi', mood: 'chill', seed: 2 });
    const project = genSongToMusicProject(song);
    for (const track of project.tracks) {
      expect(track.id).toBeTruthy();
      expect(track.name).toBeTruthy();
      expect(track.type).toBeTruthy();
      expect(Array.isArray(track.clips)).toBe(true);
    }
  });

  it('preserves gmProgram and resolves instrumentId (not generic synth for jazz sax)', () => {
    const song = generateSong({ tempo: 120, key: 'C Major', genre: 'jazz', mood: 'chill', seed: 7 });
    const project = genSongToMusicProject(song);
    const sax = project.tracks.find((t) => t.name.toLowerCase().includes('sax') || t.gmProgram === 66);
    expect(sax).toBeDefined();
    expect(typeof sax!.gmProgram).toBe('number');
    expect(sax!.instrumentId).toBeTruthy();
    expect(sax!.instrumentId).not.toBe('synth_poly');
    expect(sax!.type).not.toBe('melody');
  });

  it('maps pad tracks to pads type with a pad instrument', () => {
    const song = generateSong({ tempo: 85, key: 'C Minor', genre: 'lofi', mood: 'chill', seed: 3 });
    const project = genSongToMusicProject(song);
    const pad = project.tracks.find((t) => t.name.toLowerCase().includes('pad'));
    expect(pad).toBeDefined();
    expect(pad!.type).toBe('pads');
    expect(typeof pad!.gmProgram).toBe('number');
    expect(pad!.instrumentId).toBeTruthy();
  });
});

describe('Transition clips', () => {
  it('places transition note onsets inside the audible clip window', () => {
    const song = generateSong({ tempo: 100, key: 'C Major', genre: 'lofi', mood: 'chill', seed: 11 });
    const drums = song.tracks.find((t) => t.type === 'drums');
    expect(drums).toBeDefined();
    const transClips = drums!.clips.filter((c) => c.sectionId?.startsWith('trans-'));
    expect(transClips.length).toBeGreaterThan(0);

    let crashCount = 0;
    for (const clip of transClips) {
      const clipStartBeat = (clip.startBar - 1) * 4;
      const clipEndBeat = clipStartBeat + clip.length * 4;
      for (const note of clip.notes) {
        expect(note.startBeat).toBeGreaterThanOrEqual(clipStartBeat - 1e-6);
        expect(note.startBeat).toBeLessThan(clipEndBeat - 1e-4);
        if (note.pitch === 49) crashCount += 1;
      }
    }
    // At least one transition type emits a crash that must remain audible
    expect(crashCount).toBeGreaterThan(0);
  });
});

describe('Chord-aware melody', () => {
  it('lands strong-beat melody pitches on chord tones', () => {
    const intent = buildSongIntent({ tempo: 90, key: 'C Major', genre: 'lofi', mood: 'chill', seed: 42 });
    const harmonicPlans = buildFullSongHarmonicPlan(intent, 'test-token');
    const section = intent.sections.find((s) => s.type === 'verse' || s.type === 'chorus') ?? intent.sections[0]!;
    const plan = harmonicPlans.find((p) => p.sectionId === section.id)!;
    expect(plan).toBeDefined();

    const motif = buildMotifSignature(`melody-${section.id}-42`, 6);
    const phrases = generateSectionPhrases(
      section.type,
      section.length,
      motif,
      60,
      4,
      intent.scale,
      1,
      'test-melody',
      plan,
    );
    const notes = phrasesToNotes(phrases);
    const strong = notes.filter((n) => {
      const beatInBar = ((n.startBeat % 4) + 4) % 4;
      return beatInBar < 0.05 || Math.abs(beatInBar - 2) < 0.05;
    });
    expect(strong.length).toBeGreaterThan(0);

    let chordToneHits = 0;
    for (const n of strong) {
      const bar = Math.floor(n.startBeat / 4);
      const chord = plan.progression.chords[bar] ?? plan.progression.chords[0];
      if (!chord) continue;
      const pcs = new Set(chord.chordNotes.map((p) => ((p % 12) + 12) % 12));
      if (pcs.has(((n.pitch % 12) + 12) % 12)) chordToneHits += 1;
    }
    expect(chordToneHits / strong.length).toBeGreaterThanOrEqual(0.85);
  });
});

describe('Full generate arrangement', () => {
  it('uses generated arrangement matching clip section layout', () => {
    const { project } = generateSongFromParams({
      tempo: 100,
      key: 'C Major',
      genre: 'lofi',
      mood: 'chill',
      seed: 15,
    });
    expect(project.arrangement.length).toBeGreaterThan(0);
    for (const section of project.arrangement) {
      expect(section.startBar).toBeGreaterThan(0);
      expect(section.length).toBeGreaterThan(0);
      const hasClip = project.tracks.some((t) =>
        (t.clips ?? []).some((c) => c.sectionId === section.id || c.startBar === section.startBar)
      );
      expect(hasClip).toBe(true);
    }
  });
});
