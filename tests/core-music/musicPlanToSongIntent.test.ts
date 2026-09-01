import { describe, expect, it } from 'vitest';

import { PROJECT_VERSION, type Clip, type MusicProject, type Track } from '../../src/common/types';
import { compileMusicPlanToSongIntent, type MusicPlanCompileInput } from '../../src/core-music/bridge/compileMusicPlan';
import { generateSongFromParams } from '../../src/core-music/bridge/generationService';
import { buildFullSongHarmonicPlan } from '../../src/core-music/harmony/HarmonicArchitect';
import { generateProjectMidi } from '../../src/services/midiGenerator';

const CYCLE_ROOTS = [2, 10, 5, 0] as const; // Dm, Bb, F, C
const TICKS_PER_BAR = 480 * 4;

const PLAN: MusicPlanCompileInput = {
  tempo: 90,
  key: 'C Major',
  genre: 'cinematic',
  mood: 'emotional',
  structure: [
    { section: 'intro', bars: 4 },
    { section: 'verse', bars: 8 },
    { section: 'chorus', bars: 16 },
  ],
  harmony: {
    progression: ['Dm', 'Bb', 'F', 'C'],
    rhythmPattern: 'on-the-beat',
  },
  tracks: [
    { type: 'drums' },
    { type: 'bass' },
    { type: 'chords', instrumentHint: 'feltPiano' },
    { type: 'pads' },
    { type: 'melody' },
  ],
};

function arrangementFromPlan(plan: MusicPlanCompileInput) {
  let startBar = 1;
  return plan.structure.map((entry, index) => {
    const length = Math.max(1, Math.round(entry.bars));
    const row = {
      id: `ai-${entry.section}-${index}`,
      type: entry.section as 'intro' | 'verse' | 'chorus',
      startBar,
      length,
    };
    startBar += length;
    return row;
  });
}

function midiTrack(partial: Partial<Track> & Pick<Track, 'id' | 'name' | 'type'>): Track {
  return {
    clips: [],
    color: '#4FC3F7',
    volume: 0,
    pan: 0,
    muted: false,
    solo: false,
    midiData: { clips: [] },
    ...partial,
  };
}

function fixtureProject(): MusicProject {
  const now = new Date().toISOString();
  const keepClip: Clip = {
    id: 'audio-clip-keep',
    trackId: 'daw-audio',
    sectionId: 'ai-verse-1',
    section: 'verse',
    startBar: 9,
    lengthBars: 2,
    pattern: 'keep-me',
    notes: [],
    kind: 'audio',
    audioSource: '/tmp/keep-me.wav',
    updatedAt: now,
  };

  return {
    version: PROJECT_VERSION,
    id: 'project-existing-id',
    name: 'Existing DAW Project',
    createdAt: now,
    updatedAt: now,
    bpm: 90,
    key: 'C Major',
    timeSignature: '4/4',
    durationBars: 28,
    arrangement: arrangementFromPlan(PLAN),
    metadata: {
      style: 'cinematic',
      mood: 'emotional',
      musicPlan: PLAN as unknown as MusicProject['metadata'][string],
    },
    tracks: [
      midiTrack({ id: 'daw-drums', name: 'Drums', type: 'drums' }),
      midiTrack({ id: 'daw-bass', name: 'Bass', type: 'bass' }),
      midiTrack({
        id: 'daw-harmony',
        name: 'Keys',
        type: 'piano',
        instrumentId: 'feltPiano',
        volume: -6,
        pan: -12,
        muted: false,
        solo: true,
        effects: { reverb: 0.42, compression: 0.2, eq: true },
      }),
      midiTrack({ id: 'daw-melody', name: 'Lead', type: 'lead' }),
      midiTrack({ id: 'daw-texture', name: 'Pads', type: 'pads' }),
      midiTrack({
        id: 'daw-audio',
        name: 'Reference',
        type: 'audio',
        clips: [keepClip],
        midiData: { clips: [keepClip] },
      }),
    ],
  };
}

function trackClips(track: Track | undefined): Clip[] {
  return track?.midiData?.clips ?? track?.clips ?? [];
}

function notePitch(note: Clip['notes'][number]): number {
  return typeof note.midi === 'number' ? note.midi : note.pitch;
}

function noteStartTick(note: Clip['notes'][number]): number {
  if (typeof note.startTick === 'number') return note.startTick;
  if (typeof note.time === 'number') return Math.round(note.time * TICKS_PER_BAR);
  return 0;
}

function serializeNotes(project: MusicProject): string {
  return project.tracks
    .filter((track) => track.type !== 'audio')
    .flatMap((track) =>
      trackClips(track).flatMap((clip) =>
        clip.notes.map((note) => `${track.id}:${clip.sectionId}:${notePitch(note)}:${noteStartTick(note)}`)
      )
    )
    .sort()
    .join('|');
}

describe('MusicPlan → SongIntent → MIDI', () => {
  it('1. harmony: Dm → Bb → F → C cycles in the harmonic plan and generated MIDI', () => {
    const existing = fixtureProject();
    const intent = compileMusicPlanToSongIntent(PLAN, 42, existing.tracks);
    const harmonic = buildFullSongHarmonicPlan(intent, String(intent.seed));

    expect(intent.explicitProgression).toEqual(['Dm', 'Bb', 'F', 'C']);
    expect(intent.harmonyFallbackReason).toBeUndefined();

    for (const sectionPlan of harmonic) {
      for (const step of sectionPlan.progression.chords) {
        expect(step.rootMidi % 12).toBe(CYCLE_ROOTS[step.bar % 4]);
      }
    }

    const generated = generateProjectMidi(existing, { seed: 42, musicPlan: PLAN });
    const bassTrack = generated.tracks.find((track) => track.id === 'daw-bass');
    const harmonyTrack = generated.tracks.find((track) => track.id === 'daw-harmony');
    expect(bassTrack).toBeDefined();
    expect(harmonyTrack).toBeDefined();

    const midiCycle: Array<{ source: string; sectionId?: string; localBar: number; expected: string; pitch: number; pc: number }> = [];
    const symbolAt = (bar: number) => (['Dm', 'Bb', 'F', 'C'] as const)[bar % 4]!;

    for (const track of [bassTrack, harmonyTrack]) {
      for (const clip of trackClips(track)) {
        for (const note of clip.notes) {
          const tick = noteStartTick(note);
          const localBar = Math.max(0, Math.round(tick / TICKS_PER_BAR));
          const tickInBar = tick - localBar * TICKS_PER_BAR;
          if (tickInBar < 0 || tickInBar > 480) continue;
          const pitch = notePitch(note);
          const pc = ((pitch % 12) + 12) % 12;
          const expectedRoot = CYCLE_ROOTS[localBar % 4]!;
          const fifth = (expectedRoot + 7) % 12;
          const third = (expectedRoot + (symbolAt(localBar) === 'Dm' ? 3 : 4)) % 12;
          expect([expectedRoot, third, fifth]).toContain(pc);
          midiCycle.push({
            source: track!.id,
            sectionId: clip.sectionId,
            localBar,
            expected: symbolAt(localBar),
            pitch,
            pc,
          });
        }
      }
    }

    expect(midiCycle.length).toBeGreaterThan(0);
    expect(['Dm', 'Bb', 'F', 'C'].every((chord) => midiCycle.some((row) => row.expected === chord))).toBe(true);
  });

  it('2. arrangement: intro 4 / verse 8 / chorus 16 survive compile and merge', () => {
    const existing = fixtureProject();
    const intent = compileMusicPlanToSongIntent(PLAN, 7, existing.tracks);
    expect(intent.sections.map((section) => section.length)).toEqual([4, 8, 16]);
    expect(intent.sections.map((section) => section.id)).toEqual(['ai-intro-0', 'ai-verse-1', 'ai-chorus-2']);

    const generated = generateProjectMidi(existing, { seed: 7, musicPlan: PLAN });
    expect(generated.arrangement.map((section) => section.length)).toEqual([4, 8, 16]);
    expect(generated.arrangement.map((section) => section.id)).toEqual(['ai-intro-0', 'ai-verse-1', 'ai-chorus-2']);
    expect(generated.durationBars).toBe(28);
  });

  it('3. instruments: existing feltPiano survives merge on the same track id', () => {
    const generated = generateProjectMidi(fixtureProject(), { seed: 11, musicPlan: PLAN });
    const keys = generated.tracks.find((track) => track.id === 'daw-harmony');
    expect(keys?.instrumentId).toBe('feltPiano');
  });

  it('4. merge: project id, track ids, mixer, effects, and unrelated clips survive', () => {
    const existing = fixtureProject();
    const generated = generateProjectMidi(existing, { seed: 13, musicPlan: PLAN });

    expect(generated.id).toBe('project-existing-id');
    expect(generated.tracks.map((track) => track.id)).toEqual(existing.tracks.map((track) => track.id));

    const keys = generated.tracks.find((track) => track.id === 'daw-harmony');
    expect(keys?.volume).toBe(-6);
    expect(keys?.pan).toBe(-12);
    expect(keys?.muted).toBe(false);
    expect(keys?.solo).toBe(true);
    expect(keys?.effects).toEqual({ reverb: 0.42, compression: 0.2, eq: true });
    expect(keys?.instrumentId).toBe('feltPiano');

    const audio = generated.tracks.find((track) => track.id === 'daw-audio');
    expect(trackClips(audio).map((clip) => clip.id)).toEqual(['audio-clip-keep']);
    expect(trackClips(audio)[0]?.audioSource).toBe('/tmp/keep-me.wav');

    const generatedMidi = generated.tracks
      .filter((track) => track.type !== 'audio')
      .flatMap((track) => trackClips(track));
    expect(generatedMidi.length).toBeGreaterThan(0);
    expect(generatedMidi.some((clip) => clip.notes.length > 0)).toBe(true);
  });

  it('5. determinism: same plan + seed yields the same pitch/start sequences', () => {
    const a = generateProjectMidi(fixtureProject(), { seed: 99, musicPlan: PLAN });
    const b = generateProjectMidi(fixtureProject(), { seed: 99, musicPlan: PLAN });
    expect(serializeNotes(a)).toBe(serializeNotes(b));
    expect(serializeNotes(a).length).toBeGreaterThan(0);
  });

  it('6. without a MusicPlan, genre templates are still used', () => {
    const { intent } = generateSongFromParams({
      tempo: 90,
      key: 'C Major',
      genre: 'cinematic',
      mood: 'emotional',
      seed: 42,
      durationBars: 64,
    });

    expect(intent.explicitProgression).toBeUndefined();
    expect(intent.sections.length).toBeGreaterThan(3);
    expect(intent.sections.map((section) => section.length)).not.toEqual([4, 8, 16]);

    const harmonic = buildFullSongHarmonicPlan(intent, String(intent.seed));
    const roots = harmonic.flatMap((section) => section.progression.chords.map((step) => step.rootMidi % 12));
    const forcedCycle = roots.slice(0, 8);
    expect(forcedCycle).not.toEqual([2, 10, 5, 0, 2, 10, 5, 0]);
  });

  it('invalid explicit progression falls back with an observable reason', () => {
    const invalidPlan: MusicPlanCompileInput = {
      ...PLAN,
      harmony: { progression: ['Dm', 'not-a-chord', 'F', 'C'], rhythmPattern: 'on-the-beat' },
    };
    const intent = compileMusicPlanToSongIntent(invalidPlan, 3, fixtureProject().tracks);
    expect(intent.explicitProgression).toEqual(['Dm', 'not-a-chord', 'F', 'C']);
    expect(intent.harmonyFallbackReason?.startsWith('INVALID_CHORD_PROGRESSION')).toBe(true);

    const generated = generateProjectMidi(fixtureProject(), { seed: 3, musicPlan: invalidPlan });
    expect(String(generated.metadata.harmonyFallbackReason).startsWith('INVALID_CHORD_PROGRESSION')).toBe(true);
    expect(generated.id).toBe('project-existing-id');
  });
});
