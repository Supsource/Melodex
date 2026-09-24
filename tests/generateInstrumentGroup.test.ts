import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  app: { getPath: () => '/tmp' }
}));

import { exactBarsDurationSec } from '../src/common/generateInstrument';
import {
  coerceGenerateInstrumentResponse,
  isGenerateInstrumentPrompt
} from '../src/common/generateInstrument';
import {
  describeInstrumentGroupResults,
  isGenerateInstrumentGroupPrompt,
  isolatedPromptForGroupChild,
  normalizeGroupChild,
  planGenerateInstrumentGroup,
  settleGeneratedInstrumentGroup,
  toGenerateInstrumentGroupAction,
  type InstrumentGroupAttempt
} from '../src/common/generateInstrumentGroup';
import { getProjectContentEndBar0 } from '../src/common/project';
import { getTrackClips } from '../src/common/tracks';
import { PROJECT_VERSION, type MidiNoteEvent, type MusicProject } from '../src/common/types';
import { CommandHistory, snapshotCommand } from '../src/services/projectHistory';

const SITAR_PROMPT = 'Generate a 16-bar solo sitar melody in F minor at 95 BPM. Dark, emotional, and hypnotic. Sitar only — no drums, no bass, no chords, no vocals, no other instruments.';
const BASS_PROMPT = 'Generate a 16-bar monophonic dark trap bassline in F minor at 95 BPM.';
const GROUP_PROMPT = 'Generate a 16-bar dark cinematic hip-hop arrangement at 95 BPM in F minor with exactly 4 instruments: a deep electric bassline, a melodic sitar lead, a warm analog synth pad, and a sparse piano motif. Give each instrument its own distinct musical part and make them work together rhythmically and harmonically. Keep the arrangement dark, emotional, and spacious with subtle variation across the 16 bars. No drums, no vocals, no other instruments.';

function emptyProject(): MusicProject {
  return {
    version: PROJECT_VERSION,
    id: 'p-empty',
    name: 'Untitled',
    createdAt: '2020-01-01T00:00:00.000Z',
    updatedAt: '2020-01-01T00:00:00.000Z',
    bpm: 85,
    key: 'A Minor',
    timeSignature: '4/4',
    durationBars: 32,
    tracks: [],
    arrangement: [
      { id: 's1', type: 'intro', startBar: 1, length: 4 },
      { id: 's2', type: 'verse', startBar: 5, length: 8 }
    ],
    metadata: { style: 'lofi', mood: 'chill' }
  };
}

function midiNote(pitch: number): MidiNoteEvent {
  return {
    id: `n-${pitch}`,
    pitch,
    startTick: 0,
    durationTicks: 480,
    velocity: 90,
    channel: 0
  };
}

describe('single instrument prompts stay on generate_instrument', () => {
  it('routes a solo sitar prompt to generate_instrument', () => {
    const project = emptyProject();
    expect(isGenerateInstrumentPrompt(SITAR_PROMPT)).toBe(true);
    expect(isGenerateInstrumentGroupPrompt(SITAR_PROMPT)).toBe(false);
    expect(planGenerateInstrumentGroup(SITAR_PROMPT, project)).toBeNull();
    const coerced = coerceGenerateInstrumentResponse(SITAR_PROMPT, project, {
      actions: [{ type: 'create_song', parameters: {} }],
      explanation: ''
    });
    expect(coerced.actions[0]?.type).toBe('generate_instrument');
    expect(coerced.actions[0]?.parameters.instrument).toBe('sitar');
  });

  it('routes a bassline prompt to generate_instrument', () => {
    const project = emptyProject();
    expect(isGenerateInstrumentPrompt(BASS_PROMPT)).toBe(true);
    expect(planGenerateInstrumentGroup(BASS_PROMPT, project)).toBeNull();
    const coerced = coerceGenerateInstrumentResponse(BASS_PROMPT, project, {
      actions: [{ type: 'add_instrument', parameters: { trackType: 'pad' } }],
      explanation: ''
    });
    expect(coerced.actions[0]?.type).toBe('generate_instrument');
    expect(coerced.actions[0]?.parameters.instrument).toBe('electric_bass');
    expect(coerced.actions[0]?.parameters.bars).toBe(16);
  });
});

describe('four-instrument arrangement', () => {
  it('plans a generate_instrument_group instead of generatePattern', () => {
    const project = emptyProject();
    expect(isGenerateInstrumentPrompt(GROUP_PROMPT)).toBe(false);
    const plan = planGenerateInstrumentGroup(GROUP_PROMPT, project);
    expect(plan).not.toBeNull();
    const action = toGenerateInstrumentGroupAction(plan!);
    expect(action.type).toBe('generate_instrument_group');
    expect(action.type).not.toBe('generatePattern');
    expect(action.parameters.bars).toBe(16);
    expect(action.parameters.bpm).toBe(95);
    expect(action.parameters.key).toBe('F minor');
    expect(action.parameters.instruments).toEqual([
      { instrument: 'electric_bass', prompt: 'deep electric bassline' },
      { instrument: 'sitar', prompt: 'melodic sitar lead' },
      { instrument: 'analog_synth_pad', prompt: 'warm analog synth pad' },
      { instrument: 'piano', prompt: 'sparse piano motif' }
    ]);
    expect(JSON.stringify(action.parameters)).not.toContain('drum');
    expect(JSON.stringify(action.parameters)).not.toContain('"pad"');
  });

  it('inserts four aligned editable MIDI tracks and one undo step', () => {
    const before = emptyProject();
    const plan = planGenerateInstrumentGroup(GROUP_PROMPT, before)!;
    const parentGroupId = 'group-1';
    const children = plan.instruments.map((part, index) => {
      const action = normalizeGroupChild(plan, part, before);
      const isolated = isolatedPromptForGroupChild(plan, part, before);
      expect(isolated).toContain(`Instrument: ${action.instrument === 'electric_bass' ? 'Electric Bass' : action.instrument === 'sitar' ? 'Sitar' : action.instrument === 'analog_synth_pad' ? 'Analog Synth Pad' : 'Piano'}.`);
      expect(action.bars).toBe(16);
      expect(action.bpm).toBe(95);
      expect(action.key).toBe('F minor');
      expect(action.trackId).toBeUndefined();
      expect(isolated.toLowerCase()).toContain('dark cinematic hip-hop');
      expect(isolated).toContain('95 BPM');
      expect(isolated).toContain('F minor');
      return {
        action,
        notes: [midiNote(40 + index)],
        audioFilePath: `/tmp/${part.instrument}.wav`,
        alignedDurationSec: exactBarsDurationSec(16, 95),
        sampleRate: 44100,
        generationGroupId: parentGroupId,
        generationChildId: `child-${part.instrument}`
      };
    });

    const settled = settleGeneratedInstrumentGroup(before, plan, children);
    const next = settled.project;
    expect(settled.committed).toBe(true);
    expect(next.bpm).toBe(95);
    expect(next.key).toBe('F minor');
    expect(next.tracks).toHaveLength(4);
    expect(next.tracks.map((track) => track.type)).toEqual(['bass', 'sitar', 'pads', 'piano']);
    expect(next.tracks.map((track) => track.instrumentId)).toEqual(['bass_round', 'sitar', 'analogPad', 'grandPiano']);
    expect(next.tracks.some((track) => track.type === 'drums' || track.type === 'audio')).toBe(false);
    for (const track of next.tracks) {
      const clip = getTrackClips(track)[0];
      expect(clip?.kind).toBe('midi');
      expect(clip?.muted).toBe(false);
      expect(clip?.startBar).toBe(1);
      expect(clip?.lengthBars).toBe(16);
      expect(clip?.generationGroupId).toBe(parentGroupId);
      expect(clip?.notes.length).toBeGreaterThan(0);
    }
    expect(getProjectContentEndBar0(next)).toBe(16);
    const records = next.metadata.instrumentGenerations as Array<Record<string, unknown>>;
    expect(records.map((record) => record.generationChildId)).toEqual([
      'child-electric_bass',
      'child-sitar',
      'child-analog_synth_pad',
      'child-piano'
    ]);

    const history = new CommandHistory();
    const committed = history.execute(snapshotCommand('Generate arrangement', before, next), before);
    expect(committed.tracks).toHaveLength(4);
    const undone = history.undo(committed);
    expect(undone?.tracks).toHaveLength(0);
    expect(undone?.bpm).toBe(85);
    expect(history.canUndo()).toBe(false);
  });
});

function childAttempt(
  plan: NonNullable<ReturnType<typeof planGenerateInstrumentGroup>>,
  project: MusicProject,
  instrument: string,
  notes: MidiNoteEvent[] | null,
  actionOverride?: ReturnType<typeof normalizeGroupChild>
): InstrumentGroupAttempt {
  const part = plan.instruments.find((item) => item.instrument === instrument)!;
  if (!notes) {
    return {
      instrument: part.instrument,
      failed: true,
      reason: 'mirelo_conversion_failed',
      notes: []
    };
  }
  return {
    instrument: part.instrument,
    action: actionOverride ?? normalizeGroupChild(plan, part, project),
    notes,
    audioFilePath: `/tmp/${part.instrument}.wav`,
    alignedDurationSec: exactBarsDurationSec(16, 95),
    sampleRate: 44100,
    generationGroupId: 'group-partial',
    generationChildId: `child-${part.instrument}`
  };
}

describe('partial instrument group results', () => {
  function settleFailures(failed: string[]) {
    const before = emptyProject();
    const plan = planGenerateInstrumentGroup(GROUP_PROMPT, before)!;
    const attempts = plan.instruments.map((part, index) => (
      childAttempt(plan, before, part.instrument, failed.includes(part.instrument) ? null : [midiNote(40 + index)])
    ));
    return { before, plan, ...settleGeneratedInstrumentGroup(before, plan, attempts) };
  }

  it('keeps the other three parts when bass conversion fails', () => {
    const settled = settleFailures(['electric_bass']);
    expect(settled.committed).toBe(true);
    expect(settled.project.tracks.map((track) => track.type)).toEqual(['sitar', 'pads', 'piano']);
    expect(settled.project.bpm).toBe(95);
    expect(settled.project.key).toBe('F minor');
    expect(settled.results.find((result) => result.instrument === 'electric_bass')).toEqual({
      instrument: 'electric_bass',
      status: 'failed',
      reason: 'mirelo_conversion_failed'
    });
    expect(describeInstrumentGroupResults(settled.results)).toContain('Electric Bass could not be converted');
    expect(describeInstrumentGroupResults(settled.results)).toContain('Added Sitar, Analog Synth Pad, and Piano.');
  });

  it('keeps the other parts when sitar conversion fails', () => {
    const settled = settleFailures(['sitar']);
    expect(settled.project.tracks.map((track) => track.type)).toEqual(['bass', 'pads', 'piano']);
    expect(settled.results.find((result) => result.instrument === 'sitar')?.status).toBe('failed');
  });

  it('adds exactly the two parts that succeeded', () => {
    const settled = settleFailures(['electric_bass', 'piano']);
    expect(settled.project.tracks.map((track) => track.type)).toEqual(['sitar', 'pads']);
    expect(settled.project.bpm).toBe(95);
    expect(settled.project.key).toBe('F minor');
  });

  it('leaves the project unchanged when every part fails', () => {
    const settled = settleFailures(['electric_bass', 'sitar', 'analog_synth_pad', 'piano']);
    expect(settled.committed).toBe(false);
    expect(settled.project).toBe(settled.before);
    expect(settled.project.bpm).toBe(85);
    expect(settled.project.key).toBe('A Minor');
    expect(settled.project.tracks).toHaveLength(0);
    expect(describeInstrumentGroupResults(settled.results)).toContain('could not be converted into editable MIDI');
  });

  it('does not replace a failed instrument with another instrument', () => {
    const before = emptyProject();
    const plan = planGenerateInstrumentGroup(GROUP_PROMPT, before)!;
    const sitar = plan.instruments.find((part) => part.instrument === 'sitar')!;
    const attempts = plan.instruments.map((part, index) => {
      if (part.instrument === 'electric_bass') {
        return childAttempt(
          plan,
          before,
          'electric_bass',
          [midiNote(40)],
          normalizeGroupChild(plan, sitar, before)
        );
      }
      return childAttempt(plan, before, part.instrument, part.instrument === 'sitar' ? null : [midiNote(50 + index)]);
    });
    const settled = settleGeneratedInstrumentGroup(before, plan, attempts);
    expect(settled.results.find((result) => result.instrument === 'electric_bass')).toMatchObject({
      status: 'failed',
      reason: 'instrument_mismatch'
    });
    expect(settled.project.tracks.filter((track) => track.type === 'bass')).toHaveLength(0);
    expect(settled.project.tracks.filter((track) => track.type === 'sitar')).toHaveLength(0);
    expect(settled.project.tracks.map((track) => track.type)).toEqual(['pads', 'piano']);
  });

  it('undoes and redoes a partial group as one transaction', () => {
    const settled = settleFailures(['electric_bass']);
    const history = new CommandHistory();
    const committed = history.execute(
      snapshotCommand('Generate arrangement', settled.before, settled.project),
      settled.before
    );
    expect(committed.tracks.map((track) => track.type)).toEqual(['sitar', 'pads', 'piano']);
    const undone = history.undo(committed);
    expect(undone?.tracks).toHaveLength(0);
    expect(undone?.bpm).toBe(85);
    expect(undone?.key).toBe('A Minor');
    const redone = history.redo(undone!);
    expect(redone?.tracks.map((track) => track.type)).toEqual(['sitar', 'pads', 'piano']);
    expect(redone?.bpm).toBe(95);
    expect(redone?.key).toBe('F minor');
    expect(history.canUndo()).toBe(true);
  });
});
