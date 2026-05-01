import { describe, expect, it } from 'vitest';

import { PROJECT_VERSION } from '../src/common/types';
import type { ArrangementSection, MidiNoteEvent, MusicProject, Track } from '../src/common/types';
import {
  applyDrop,
  applyMusicalBrain,
  buildSongIntent,
  generateBassTransition,
  getLastMelodyNotes,
  pickPrimaryTransition
} from '../src/musicEngine/musicalBrain';
import { mergeNotesDedup } from '../src/musicEngine/sectionTransitions';

function mkClip(
  overrides: Partial<{ startBar: number; lengthBars: number; section: ArrangementSection; notes: MidiNoteEvent[] }> = {}
): Track['clips'][number] {
  const startBar = overrides.startBar ?? 1;
  const lengthBars = overrides.lengthBars ?? 8;
  return {
    id: 'c1',
    trackId: 't1',
    section: overrides.section ?? 'verse',
    startBar,
    lengthBars,
    pattern: 'test',
    notes: overrides.notes ?? [],
    updatedAt: new Date().toISOString()
  };
}

describe('musicalBrain', () => {
  it('buildSongIntent returns primary moment, buildup/cooldown indices, and energy curve', () => {
    const arr = [
      { id: 'i', section: 'intro' as const, barStart: 1, barLength: 4 },
      { id: 'v', section: 'verse' as const, barStart: 5, barLength: 8 },
      { id: 'c1', section: 'chorus' as const, barStart: 13, barLength: 8 },
      { id: 'b', section: 'bridge' as const, barStart: 21, barLength: 4 },
      { id: 'c2', section: 'chorus' as const, barStart: 25, barLength: 8 }
    ];
    const intent = buildSongIntent(arr, 'intent-seed');
    expect(intent).not.toBeNull();
    expect(intent!.primaryMomentIndex).toBe(1);
    expect(intent!.buildupSectionIndices).toContain(0);
    expect(intent!.buildupSectionIndices).toContain(1);
    expect(intent!.energyCurve.length).toBe(arr.length);
    expect(intent!.energyCurve[2]!).toBeGreaterThan(intent!.energyCurve[1]!);
    expect(intent!.harmonicIntent).toBeNull();
    expect(intent!.identity.melodicComplexity).toHaveLength(arr.length);
    expect(intent!.identity.rhythmDensityBias[2]!).toBeGreaterThan(intent!.identity.rhythmDensityBias[1]!);
  });

  it('buildSongIntent harmonicIntent derives target chord from progression at chorus bar', () => {
    const arr = [
      { id: 'i', section: 'intro' as const, barStart: 1, barLength: 4 },
      { id: 'v', section: 'verse' as const, barStart: 5, barLength: 8 },
      { id: 'c1', section: 'chorus' as const, barStart: 13, barLength: 8 },
      { id: 'b', section: 'bridge' as const, barStart: 21, barLength: 4 },
      { id: 'c2', section: 'chorus' as const, barStart: 25, barLength: 8 }
    ];
    const progression = ['Am9', 'Fmaj7', 'G', 'C'];
    const intent = buildSongIntent(arr, 'harmonic-intent-seed', progression);
    expect(intent).not.toBeNull();
    expect(intent!.harmonicIntent).not.toBeNull();
    expect(intent!.harmonicIntent!.targetChord).toBe('Am9');
    expect(['strong', 'soft']).toContain(intent!.harmonicIntent!.resolutionType);
  });

  it('pickPrimaryTransition selects one highlight (verse→chorus beats later chorus when stronger)', () => {
    const arr = [
      { id: 'i', section: 'intro' as const, barStart: 1, barLength: 4 },
      { id: 'v', section: 'verse' as const, barStart: 5, barLength: 8 },
      { id: 'c1', section: 'chorus' as const, barStart: 13, barLength: 8 },
      { id: 'b', section: 'bridge' as const, barStart: 21, barLength: 4 },
      { id: 'c2', section: 'chorus' as const, barStart: 25, barLength: 8 }
    ];
    const p = pickPrimaryTransition(arr, 'primary-test-seed');
    expect(p).not.toBeNull();
    expect(p!.pairIndex).toBe(1);
    expect(p!.bar).toBe(12);
  });

  it('generateBassTransition creates 4 notes root→passing→passing→target with ascending velocity', () => {
    const bar = 6;
    const baseTime = bar - 1;
    const notes = generateBassTransition(40, 47, baseTime, 4, 'seed-bass', 0.85);
    expect(notes).toHaveLength(4);
    expect(notes[0]!.time).toBeCloseTo(baseTime + 2.5 / 4, 5);
    expect(notes[1]!.time).toBeCloseTo(baseTime + 3 / 4, 5);
    expect(notes[2]!.time).toBeCloseTo(baseTime + 3.5 / 4, 5);
    expect(notes[3]!.time).toBeCloseTo(baseTime + 1, 5);
    expect(notes[0]!.velocity).toBeLessThan(notes[1]!.velocity);
    expect(notes[1]!.velocity).toBeLessThan(notes[2]!.velocity);
    expect(notes[2]!.velocity).toBeLessThanOrEqual(notes[3]!.velocity);
    expect(notes.every((n) => n.duration >= 0.18)).toBe(true);
  });

  it('applyDrop removes kick and bass in last beat window but keeps non-kick drums', () => {
    const t0 = 7.75;
    const kickClip = mkClip({
      startBar: 1,
      lengthBars: 16,
      section: 'verse',
      notes: [
        { id: 'k1', midi: 36, pitch: 'C2', time: t0, duration: 0.1, velocity: 0.9 },
        { id: 'k2', midi: 38, pitch: 'D2', time: t0 + 0.02, duration: 0.08, velocity: 0.7 }
      ]
    });
    const bassClip = mkClip({
      startBar: 1,
      lengthBars: 16,
      section: 'verse',
      notes: [{ id: 'b1', midi: 40, pitch: 'E2', time: t0 + 0.01, duration: 0.2, velocity: 0.8 }]
    });
    const kick: Track = {
      id: 'kick',
      name: 'Kick',
      type: 'kick',
      color: '#000',
      volume: 0,
      pan: 0,
      muted: false,
      solo: false,
      clips: [kickClip],
      midiData: { clips: [kickClip] }
    };
    const bass: Track = {
      id: 'bass',
      name: 'Bass',
      type: 'bass',
      color: '#000',
      volume: 0,
      pan: 0,
      muted: false,
      solo: false,
      clips: [bassClip],
      midiData: { clips: [bassClip] }
    };
    const drumsClip = mkClip({
      startBar: 1,
      lengthBars: 16,
      section: 'verse',
      notes: [
        { id: 'd1', midi: 36, pitch: 'C2', time: t0, duration: 0.1, velocity: 0.85 },
        { id: 'd2', midi: 42, pitch: 'F#2', time: t0 + 0.02, duration: 0.05, velocity: 0.5 }
      ]
    });
    const drums: Track = {
      id: 'drums',
      name: 'Drums',
      type: 'drums',
      color: '#000',
      volume: 0,
      pan: 0,
      muted: false,
      solo: false,
      clips: [drumsClip],
      midiData: { clips: [drumsClip] }
    };
    const next = applyDrop([kick, bass, drums], 8, 4, 'test-drop-seed', 'normal');
    const kickNotes = next[0]!.midiData!.clips![0]!.notes;
    const bassNotes = next[1]!.midiData!.clips![0]!.notes;
    const drumNotes = next[2]!.midiData!.clips![0]!.notes;
    expect(kickNotes.length).toBe(0);
    expect(bassNotes.length).toBe(0);
    expect(drumNotes.some((n) => n.midi === 42)).toBe(true);
    expect(drumNotes.some((n) => n.midi === 36)).toBe(false);
  });

  it('applyDrop thins roughly half of hi-hat hits in last beat', () => {
    const t0 = 7.75;
    const hatNotes: MidiNoteEvent[] = [42, 44, 42, 46].map((midi, i) => ({
      id: `h${i}`,
      midi,
      pitch: 'F#2',
      time: t0 + i * 0.01,
      duration: 0.04,
      velocity: 0.6
    }));
    const hatClip = mkClip({ startBar: 1, lengthBars: 16, section: 'verse', notes: hatNotes });
    const hat: Track = {
      id: 'hh',
      name: 'Hat',
      type: 'hihat',
      color: '#000',
      volume: 0,
      pan: 0,
      muted: false,
      solo: false,
      clips: [hatClip],
      midiData: { clips: [hatClip] }
    };
    const out = applyDrop([hat], 8, 4, 'hat-thin-seed-fixed', 'normal');
    const kept = out[0]!.midiData!.clips![0]!.notes.length;
    expect(kept).toBeGreaterThanOrEqual(1);
    expect(kept).toBeLessThan(4);
  });

  it('melodic carryover injects notes into chorus first bar', () => {
    const lastBarTimes = [7.1, 7.45] as const;
    const leadClip = mkClip({
      startBar: 1,
      lengthBars: 8,
      section: 'verse',
      notes: [
        { id: 'm0', midi: 60, pitch: 'C4', time: lastBarTimes[0], duration: 0.15, velocity: 0.7 },
        { id: 'm1', midi: 64, pitch: 'E4', time: lastBarTimes[1], duration: 0.12, velocity: 0.72 }
      ]
    });
    const bassClip = mkClip({
      startBar: 1,
      lengthBars: 16,
      section: 'verse',
      notes: [{ id: 'bx', midi: 36, pitch: 'C2', time: 7.9, duration: 0.2, velocity: 0.6 }]
    });
    const lead: Track = {
      id: 'lead',
      name: 'Lead',
      type: 'lead',
      color: '#000',
      volume: 0,
      pan: 0,
      muted: false,
      solo: false,
      clips: [leadClip],
      midiData: { clips: [leadClip], chordProgression: ['C', 'G', 'Am', 'F'] }
    };
    const bass: Track = {
      id: 'bass',
      name: 'Bass',
      type: 'bass',
      color: '#000',
      volume: 0,
      pan: 0,
      muted: false,
      solo: false,
      clips: [bassClip],
      midiData: { clips: [bassClip], chordProgression: ['C', 'G', 'Am', 'F'] }
    };
    const chorusLeadClip = mkClip({
      startBar: 9,
      lengthBars: 8,
      section: 'chorus',
      notes: [{ id: 'c0', midi: 67, pitch: 'G4', time: 8.1, duration: 0.2, velocity: 0.65 }]
    });
    lead.midiData!.clips = [leadClip, chorusLeadClip];
    lead.clips = lead.midiData!.clips;

    const project: MusicProject = {
      version: PROJECT_VERSION,
      id: 'p1',
      name: 'Test',
      createdAt: '2020-01-01T00:00:00.000Z',
      updatedAt: '2020-01-01T00:00:00.000Z',
      key: 'C Major',
      timeSignature: '4/4',
      bpm: 120,
      durationBars: 16,
      tracks: [lead, bass],
      arrangement: [
        { id: 'v1', type: 'verse', startBar: 1, length: 8 },
        { id: 'c1', type: 'chorus', startBar: 9, length: 8 }
      ],
      metadata: {
        chordProgression: ['C', 'G', 'Am', 'F'],
        style: 'lofi',
        mood: 'chill',
        harmonicStyle: 'standard',
        intensity: 0.8,
        noteDensity: 0.6,
        drumComplexity: 0.5
      }
    };

    const arrangement = [
      { id: 'v1', section: 'verse' as const, barStart: 1, barLength: 8 },
      { id: 'c1', section: 'chorus' as const, barStart: 9, barLength: 8 }
    ];

    applyMusicalBrain({
      project,
      arrangement,
      genToken: 'tok-melody-carry-test',
      beatsPerBar: 4,
      intensity: 0.85,
      skip: false
    });

    const clips = project.tracks[0]!.midiData!.clips!;
    const chorusClip = clips.find((c) => c.section === 'chorus')!;
    const mids = chorusClip.notes.map((n) => n.midi).sort((a, b) => a - b);
    expect(mids.includes(60)).toBe(true);
    expect(mids.includes(64)).toBe(true);
    expect(chorusClip.notes.filter((n) => n.id !== 'c0' && (n.midi === 60 || n.midi === 64)).length).toBeGreaterThanOrEqual(2);
  });

  it('getLastMelodyNotes returns last N notes in final section bar', () => {
    const section = { id: 'v', section: 'verse' as const, barStart: 1, barLength: 4 };
    const clip = mkClip({
      startBar: 1,
      lengthBars: 4,
      notes: [
        { id: 'a', midi: 60, pitch: 'C4', time: 2.1, duration: 0.1, velocity: 0.5 },
        { id: 'b', midi: 61, pitch: 'C#4', time: 3.7, duration: 0.1, velocity: 0.6 },
        { id: 'c', midi: 62, pitch: 'D4', time: 3.85, duration: 0.1, velocity: 0.7 }
      ]
    });
    const track: Track = {
      id: 'lead',
      name: 'L',
      type: 'lead',
      color: '#000',
      volume: 0,
      pan: 0,
      muted: false,
      solo: false,
      clips: [clip],
      midiData: { clips: [clip] }
    };
    const last = getLastMelodyNotes(track, section, 2);
    expect(last.map((n) => n.id).sort()).toEqual(['b', 'c']);
  });

  it('deterministic output for same seed', () => {
    const fixedNow = '2020-01-01T00:00:00.000Z';
    const build = (): MusicProject => {
      const bassClip = mkClip({
        startBar: 1,
        lengthBars: 16,
        notes: [{ id: 'b0', midi: 36, pitch: 'C2', time: 7.85, duration: 0.15, velocity: 0.7 }]
      });
      const kickClip = mkClip({
        startBar: 1,
        lengthBars: 16,
        notes: [{ id: 'k0', midi: 36, pitch: 'C2', time: 7.8, duration: 0.1, velocity: 0.9 }]
      });
      const leadClip = mkClip({
        startBar: 1,
        lengthBars: 8,
        section: 'verse',
        notes: [{ id: 'm0', midi: 60, pitch: 'C4', time: 6.9, duration: 0.1, velocity: 0.7 }]
      });
      const chorusClip = mkClip({ startBar: 9, lengthBars: 8, section: 'chorus', notes: [] });
      const lead: Track = {
        id: 'lead',
        name: 'Lead',
        type: 'lead',
        color: '#000',
        volume: 0,
        pan: 0,
        muted: false,
        solo: false,
        clips: [leadClip, chorusClip],
        midiData: { clips: [leadClip, chorusClip], chordProgression: ['C', 'F'] }
      };
      const bass: Track = {
        id: 'bass',
        name: 'Bass',
        type: 'bass',
        color: '#000',
        volume: 0,
        pan: 0,
        muted: false,
        solo: false,
        clips: [bassClip],
        midiData: { clips: [bassClip] }
      };
      const kick: Track = {
        id: 'kick',
        name: 'Kick',
        type: 'kick',
        color: '#000',
        volume: 0,
        pan: 0,
        muted: false,
        solo: false,
        clips: [kickClip],
        midiData: { clips: [kickClip] }
      };
      return {
        version: PROJECT_VERSION,
        id: 'p1',
        name: 'T',
        createdAt: fixedNow,
        updatedAt: fixedNow,
        key: 'C Major',
        timeSignature: '4/4',
        bpm: 120,
        durationBars: 16,
        tracks: [lead, bass, kick],
        arrangement: [
          { id: 'v1', type: 'verse', startBar: 1, length: 8 },
          { id: 'c1', type: 'chorus', startBar: 9, length: 8 }
        ],
        metadata: {
          chordProgression: ['C', 'F'],
          style: 'lofi',
          mood: 'chill',
          harmonicStyle: 'standard',
          intensity: 0.8,
          noteDensity: 0.6,
          drumComplexity: 0.5
        }
      };
    };

    const arrangement = [
      { id: 'v1', section: 'verse' as const, barStart: 1, barLength: 8 },
      { id: 'c1', section: 'chorus' as const, barStart: 9, barLength: 8 }
    ];

    const a = build();
    const b = build();
    applyMusicalBrain({
      project: a,
      arrangement,
      genToken: 'det-seed-xyz',
      beatsPerBar: 4,
      intensity: 0.8,
      skip: false
    });
    applyMusicalBrain({
      project: b,
      arrangement,
      genToken: 'det-seed-xyz',
      beatsPerBar: 4,
      intensity: 0.8,
      skip: false
    });

    expect(JSON.stringify(a.tracks.map((t) => t.midiData?.clips))).toBe(JSON.stringify(b.tracks.map((t) => t.midiData?.clips)));
  });

  it('mergeNotesDedup avoids duplicate pitch at same time after merge', () => {
    const existing: MidiNoteEvent[] = [
      { id: 'a', midi: 50, pitch: 'D3', time: 10.05, duration: 0.1, velocity: 0.7 }
    ];
    const incoming: MidiNoteEvent[] = [
      { id: 'b', midi: 50, pitch: 'D3', time: 10.052, duration: 0.1, velocity: 0.8 },
      { id: 'c', midi: 51, pitch: 'D#3', time: 10.05, duration: 0.1, velocity: 0.75 }
    ];
    const merged = mergeNotesDedup(existing, incoming);
    expect(merged.filter((n) => n.midi === 50).length).toBe(1);
    expect(merged.some((n) => n.midi === 51)).toBe(true);
  });
});
