import { describe, expect, it, beforeEach } from 'vitest';

import { PROJECT_VERSION, type MusicProject, type Track } from '../src/common/types';
import {
  extractBpmFromText,
  resolveGmProgramFromInstrumentName,
  routeUserCommand
} from '../src/services/aiCommandRouter';
import { projectHistory, snapshotCommand } from '../src/services/projectHistory';

function minimalProject(overrides: Partial<MusicProject> = {}): MusicProject {
  return {
    version: PROJECT_VERSION,
    id: 'p-test',
    name: 'Test',
    createdAt: '2020-01-01T00:00:00.000Z',
    updatedAt: '2020-01-01T00:00:00.000Z',
    key: 'C Major',
    timeSignature: '4/4',
    bpm: 90,
    durationBars: 8,
    tracks: [],
    arrangement: [{ id: 'a1', type: 'verse', startBar: 1, length: 4 }],
    metadata: {
      style: 'lofi',
      mood: 'chill',
      harmonicStyle: 'standard',
      intensity: 0.75,
      noteDensity: 0.55,
      drumComplexity: 0.5
    },
    ...overrides
  };
}

function drumTrack(): Track {
  return {
    id: 't-drums',
    name: 'Drums',
    type: 'drums',
    color: '#888',
    volume: 0,
    pan: 0,
    muted: false,
    solo: false,
    clips: [],
    midiData: { clips: [] }
  };
}

describe('extractBpmFromText', () => {
  it('extracts BPM from natural phrases', () => {
    expect(extractBpmFromText('create something at 85 BPM')).toBe(85);
    expect(extractBpmFromText('set BPM to 120')).toBe(120);
    expect(extractBpmFromText('set the tempo to 100')).toBe(100);
    expect(extractBpmFromText('hip hop track at 72 bpm')).toBe(72);
    expect(extractBpmFromText('no tempo here')).toBeNull();
    expect(extractBpmFromText('20 bpm')).toBeNull();
  });
});

describe('resolveGmProgramFromInstrumentName', () => {
  it('maps common instrument names to GM programs', () => {
    expect(resolveGmProgramFromInstrumentName('flute')?.gmProgram).toBe(73);
    expect(resolveGmProgramFromInstrumentName('acoustic grand piano')?.gmProgram).toBe(0);
    expect(resolveGmProgramFromInstrumentName('violin')?.gmProgram).toBe(40);
  });
});

describe('routeUserCommand classification', () => {
  const filled = minimalProject({
    tracks: [drumTrack()],
    arrangement: [
      { id: 'v1', type: 'verse', startBar: 1, length: 4 },
      { id: 'c1', type: 'chorus', startBar: 5, length: 4 }
    ]
  });

  const cases: Array<{ prompt: string; project: MusicProject | null; expectedKind: string }> = [
    { prompt: 'Create a lo-fi beat', project: minimalProject(), expectedKind: 'delegate_llm' },
    { prompt: 'generate a lo fi beat', project: minimalProject(), expectedKind: 'delegate_llm' },
    { prompt: 'set BPM to 120', project: filled, expectedKind: 'set_bpm' },
    { prompt: 'make it faster', project: filled, expectedKind: 'nudge_bpm' },
    { prompt: 'slow down', project: filled, expectedKind: 'nudge_bpm' },
    { prompt: 'make the chorus more intense', project: filled, expectedKind: 'boost_chorus_energy' },
    {
      prompt: 'A fun energetic Bollywood song with Hindi lyrics. Male and female vocals join in the chorus. Joyful and high-energy.',
      project: minimalProject(),
      expectedKind: 'delegate_llm'
    },
    { prompt: 'mute the drums', project: filled, expectedKind: 'mute_track' },
    { prompt: 'solo the drums', project: filled, expectedKind: 'solo_track' },
    { prompt: 'remove the guitar track', project: filled, expectedKind: 'remove_track' },
    { prompt: 'play the chorus', project: filled, expectedKind: 'play_section' },
    { prompt: 'stop', project: filled, expectedKind: 'stop_transport' },
    { prompt: 'play', project: filled, expectedKind: 'start_transport' },
    { prompt: 'regenerate the bass line', project: filled, expectedKind: 'regenerate_bass' },
    { prompt: 'add a flute melody', project: filled, expectedKind: 'delegate_llm' },
    { prompt: 'add guitar', project: filled, expectedKind: 'delegate_llm' },
    { prompt: 'add an acoustic guitar', project: filled, expectedKind: 'delegate_llm' },
    { prompt: 'add an acoustic guitar solo', project: filled, expectedKind: 'delegate_llm' },
    { prompt: 'write a guitar solo', project: filled, expectedKind: 'delegate_llm' },
    { prompt: 'Add a piano arpeggio in bars 13–16.', project: filled, expectedKind: 'delegate_llm' },
    { prompt: 'Add an arpeggio to the existing Piano in bars 17–20.', project: filled, expectedKind: 'delegate_llm' },
    { prompt: 'Make the Rhodes more arpeggiated in bars 13–16.', project: filled, expectedKind: 'delegate_llm' },
    { prompt: 'Add a guitar pattern in bars 21–24.', project: filled, expectedKind: 'delegate_llm' },
    {
      prompt: 'Keep the melody and bass exactly unchanged. Make the chorus darker. Add a counter melody only in bars 13–16.',
      project: filled,
      expectedKind: 'delegate_llm'
    },
    { prompt: 'add guitar in the intro with matching the strings', project: filled, expectedKind: 'delegate_llm' },
    { prompt: 'add a string in the intro similar to the fx', project: filled, expectedKind: 'delegate_llm' },
    { prompt: 'mute', project: filled, expectedKind: 'unknown' }
  ];

  it('covers at least ten phrasings with expected command kinds', () => {
    const nonDelegate = cases.filter((c) => c.expectedKind !== 'delegate_llm');
    expect(nonDelegate.length).toBeGreaterThanOrEqual(10);

    for (const c of cases) {
      const routed = routeUserCommand(c.prompt, c.project);
      expect(routed.kind, c.prompt).toBe(c.expectedKind);
    }
  });

  it('does not route filled-project musical adds through GM word matching', () => {
    const prompt = 'Add a melodic bassline to the chorus that follows the chord progression. Keep everything else unchanged.';
    expect(routeUserCommand(prompt, filled).kind).toBe('delegate_llm');
    expect(routeUserCommand('Add a walking bassline to the verse', filled).kind).toBe('delegate_llm');
    expect(routeUserCommand('Add a simple bassline that follows the piano chords', filled).kind).toBe('delegate_llm');
    expect(routeUserCommand('Replace the chorus bass', filled).kind).toBe('delegate_llm');
    expect(routeUserCommand('Make the bass more melodic and keep the chords', filled).kind).toBe('delegate_llm');
    expect(resolveGmProgramFromInstrumentName('melodic bassline to the chorus that follows the chord progression')?.name).toMatch(/melodic tom/i);
  });
});

describe('projectHistory command stack', () => {
  beforeEach(() => {
    projectHistory.clear();
  });

  it('restores project after execute + undo', () => {
    const a = minimalProject({ bpm: 90 });
    const b: MusicProject = {
      ...a,
      bpm: 110,
      updatedAt: '2021-01-01T00:00:00.000Z'
    };
    const after = projectHistory.execute(snapshotCommand('edited', a, b), a);
    expect(after.bpm).toBe(110);
    const undone = projectHistory.undo(after);
    expect(undone?.bpm).toBe(90);
  });

  it('discardLastUndoPointIfUnchanged removes a redundant undo frame', () => {
    const a = minimalProject();
    projectHistory.execute(snapshotCommand('noop', a, a), a);
    expect(projectHistory.getState().canUndo).toBe(true);
    projectHistory.discardLastUndoPointIfUnchanged();
    expect(projectHistory.getState().canUndo).toBe(false);
  });
});
