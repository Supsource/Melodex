import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  app: {
    getPath: (name: string) => join(tmpdir(), `melodex-gen-persist-${name}`)
  }
}));

vi.mock('@/lib/ipc', () => ({
  hasElectronBridge: () => false,
  getDesktopApi: () => ({
    controlPlane: {
      beginGeneration: vi.fn(),
      completeGeneration: vi.fn(),
      failGeneration: vi.fn()
    }
  })
}));

import { barsToTicks } from '../src/common/clips';
import {
  buildIsolatedLyriaPrompt,
  coerceGenerateInstrumentResponse,
  collapseMonophonicNotes,
  DEFAULT_MAX_TRANSCRIPTION_SECONDS,
  exactBarsDurationSec,
  insertGeneratedInstrumentClips,
  isGenerateInstrumentPrompt,
  LYRIA_MIDI_FAIL_MESSAGE,
  midiExtractionFailMessage,
  normalizeGenerateInstrumentAction,
  resolveTranscriptionPlan,
  selectTranscriptionPart,
  TRANSCRIPTION_CAP_MESSAGE,
  transcriptionNotesToMidiEvents,
  transcriptionWindowSec
} from '../src/common/generateInstrument';
import { getProjectContentEndBar0 } from '../src/common/project';
import { getTrackClips } from '../src/common/tracks';
import { PROJECT_VERSION, type MidiNoteEvent, type MusicAction, type MusicProject, type Track } from '../src/common/types';
import { loadProject, saveProject } from '../src/services/projectService';
import { CommandHistory, snapshotCommand } from '../src/services/projectHistory';
import { validateActions } from '../src/musicEngine/actionValidator';
import {
  routeUserCommand,
  shouldRunEmptyProjectCopilotTools
} from '../src/services/aiCommandRouter';
import { shouldPreviewBeforeCommit } from '../src/services/conversationalEdit';
import { shouldRetryEmptyProjectCreateSongPlan } from '../src/services/generationOutput';
import { applyActionsToProject } from '../src/services/projectComposer';
import { shouldBillAiTurn } from '../src/renderer/lib/billableGeneration';

const BASSLINE_PROMPT = 'Generate an 8-bar dark syncopated bassline in F minor at 95 BPM';

function emptyProject(overrides: Partial<MusicProject> = {}): MusicProject {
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
    metadata: { style: 'lofi', mood: 'chill' },
    ...overrides
  };
}

function midiNote(pitch: number, startTick = 0, durationTicks = 480): MidiNoteEvent {
  return {
    id: `n-${pitch}-${startTick}`,
    pitch,
    startTick,
    durationTicks,
    velocity: 90,
    channel: 0
  };
}

function drumTrack(): Track {
  const clip = {
    id: 'c-drums',
    trackId: 't-drums',
    section: 'verse' as const,
    startBar: 1,
    lengthBars: 8,
    pattern: 'kit',
    notes: [midiNote(36)],
    updatedAt: '2020-01-01T00:00:00.000Z'
  };
  return {
    id: 't-drums',
    name: 'Drums',
    type: 'drums',
    color: '#888',
    volume: 0,
    pan: 0,
    muted: false,
    solo: false,
    clips: [clip],
    midiData: { clips: [clip] }
  };
}

describe('isGenerateInstrumentPrompt', () => {
  it('matches isolated bassline / lead / piano / pluck requests', () => {
    expect(isGenerateInstrumentPrompt(BASSLINE_PROMPT)).toBe(true);
    expect(isGenerateInstrumentPrompt('create a synth lead')).toBe(true);
    expect(isGenerateInstrumentPrompt('generate a piano part')).toBe(true);
    expect(isGenerateInstrumentPrompt('make a pluck melody')).toBe(true);
    expect(isGenerateInstrumentPrompt('lyria bass')).toBe(true);
  });

  it('does not steal native song or follow-layer prompts', () => {
    expect(isGenerateInstrumentPrompt('create a lofi beat')).toBe(false);
    expect(isGenerateInstrumentPrompt('generate a lofi beat')).toBe(false);
    expect(isGenerateInstrumentPrompt('add a bass following the piano')).toBe(false);
    expect(isGenerateInstrumentPrompt('add a bass line')).toBe(false);
  });
});

describe('generate_instrument routing guards', () => {
  it('stays on the interpreter path and skips empty Copilot tools', () => {
    const filled = emptyProject({ tracks: [drumTrack()] });
    expect(routeUserCommand(BASSLINE_PROMPT, emptyProject()).kind).toBe('delegate_llm');
    expect(routeUserCommand(BASSLINE_PROMPT, filled).kind).toBe('delegate_llm');
    expect(shouldRunEmptyProjectCopilotTools(0, BASSLINE_PROMPT)).toBe(false);
    expect(shouldRetryEmptyProjectCreateSongPlan(BASSLINE_PROMPT, 0, [])).toBe(false);
    expect(shouldBillAiTurn('delegate_llm', 0, BASSLINE_PROMPT)).toBe(true);
  });

  it('does not preview before commit and keeps bpm/key on a filled project', () => {
    const filled = emptyProject({ tracks: [drumTrack()], bpm: 120, key: 'C Major' });
    const action: MusicAction = {
      type: 'generate_instrument',
      parameters: { instrument: 'electric_bass', bpm: 95, key: 'F minor', bars: 8 }
    };
    expect(shouldPreviewBeforeCommit(filled, [action])).toBe(false);
    const validated = validateActions([action], filled, BASSLINE_PROMPT);
    expect(validated.actions).toHaveLength(1);
    expect(validated.actions[0]?.parameters.bpm).toBe(95);
    expect(validated.actions[0]?.parameters.key).toBe('F minor');
  });
});

describe('exact duration and MIDI alignment', () => {
  it('uses bars * 4 * 60 / bpm and clips notes to that window', () => {
    const durationSec = exactBarsDurationSec(8, 95);
    expect(durationSec).toBeCloseTo((8 * 4 * 60) / 95, 10);
    const maxTick = barsToTicks(8);
    const notes = transcriptionNotesToMidiEvents(
      [
        { midi: 40, time: 0, duration: 1, velocity: 0.8 },
        { midi: 41, time: durationSec + 0.2, duration: 0.5, velocity: 0.8 },
        { midi: 42, time: durationSec - 0.05, duration: 1, velocity: 100 }
      ],
      95,
      durationSec,
      { bars: 8 }
    );
    expect(notes.every((note) => note.startTick < maxTick)).toBe(true);
    expect(notes.every((note) => note.startTick + note.durationTicks <= maxTick)).toBe(true);
    expect(notes.some((note) => note.pitch === 40)).toBe(true);
    expect(notes.some((note) => note.pitch === 41)).toBe(false);
  });

  it('collapses overlapping notes to one pitch', () => {
    const overlap: MidiNoteEvent[] = [
      midiNote(40, 0, 960),
      midiNote(36, 240, 480),
      midiNote(52, 2000, 240)
    ];
    const lowest = collapseMonophonicNotes(overlap, 'lowest');
    expect(lowest).toHaveLength(2);
    expect(lowest[0]?.pitch).toBe(36);
    const highest = collapseMonophonicNotes(overlap, 'highest');
    expect(highest[0]?.pitch).toBe(40);
  });

  it('puts requested key/bpm into the Lyria prompt on a filled project without changing timeline tempo', () => {
    const filled = emptyProject({ tracks: [drumTrack()], bpm: 120, key: 'C Major' });
    const normalized = normalizeGenerateInstrumentAction({}, BASSLINE_PROMPT, filled);
    expect(normalized.bpm).toBe(120);
    expect(normalized.key).toBe('C Major');
    expect(normalized.requestedBpm).toBe(95);
    expect(normalized.requestedKey).toBe('F minor');
    const prompt = buildIsolatedLyriaPrompt({
      instrument: normalized.instrument,
      stylePrompt: normalized.prompt,
      key: normalized.key,
      bpm: normalized.bpm,
      bars: normalized.bars,
      monophonic: true,
      requestedBpm: normalized.requestedBpm,
      requestedKey: normalized.requestedKey
    });
    expect(prompt).toContain('Tempo: exactly 120 BPM');
    expect(prompt).toContain(`${exactBarsDurationSec(8, 120).toFixed(3).replace(/0+$/, '').replace(/\.$/, '')} seconds`);
    expect(prompt).toContain('User-requested key: F minor');
    expect(prompt).toContain('95 BPM');
  });
});

describe('insertGeneratedInstrumentClips', () => {
  it('inserts an unmuted editable MIDI track and keeps the Lyria file off the timeline', () => {
    const project = emptyProject({ bpm: 95, key: 'F minor' });
    const action = normalizeGenerateInstrumentAction({}, BASSLINE_PROMPT, project);
    expect(action.outputMode).toBe('midi');
    expect(action.bars).toBe(8);
    const durationSec = exactBarsDurationSec(action.bars, action.bpm);
    const notes = transcriptionNotesToMidiEvents(
      [{ midi: 40, time: 0, duration: 0.5, velocity: 0.9 }],
      action.bpm,
      durationSec,
      { bars: action.bars, monophonic: true, pitchPick: 'lowest' }
    );
    const inserted = insertGeneratedInstrumentClips(project, {
      generationGroupId: 'gen-1',
      audioFilePath: '/tmp/lyria-bass.wav',
      alignedDurationSec: durationSec,
      sampleRate: 44100,
      notes,
      midiFailed: false,
      action,
      originalDurationSec: durationSec + 12,
      transcriptionProvider: 'mirelo',
      transcriptionJobId: 'job-opaque'
    });
    expect(inserted.midiInserted).toBe(true);
    expect(inserted.midiTrackId).toBeTruthy();
    expect(inserted.project.tracks.some((track) => track.type === 'audio')).toBe(false);
    const midiTrack = inserted.project.tracks.find((track) => track.id === inserted.midiTrackId);
    expect(midiTrack?.type).toBe('bass');
    expect(midiTrack?.muted).toBe(false);
    const midiClip = getTrackClips(midiTrack!)[0];
    expect(midiClip?.kind).toBe('midi');
    expect(midiClip?.muted).toBe(false);
    expect(midiClip?.lengthBars).toBe(8);
    expect(midiClip?.generationGroupId).toBe('gen-1');
    expect(midiClip?.generatedFromAudio).toBe(true);
    expect(midiClip?.sourceAudioClipId).toBeUndefined();
    expect(midiClip?.transcriptionProvider).toBe('mirelo');
    expect(midiClip?.notes.length).toBeGreaterThan(0);
    const record = (inserted.project.metadata.instrumentGenerations as Array<Record<string, unknown>>)[0];
    expect(record?.audioAssetPath).toBe('/tmp/lyria-bass.wav');
    expect(record?.audioTrackId).toBeUndefined();
    expect(record?.transcriptionProvider).toBe('mirelo');
    expect(record?.transcriptionJobId).toBe('job-opaque');
    expect(record?.originalDurationSec).toBe(durationSec + 12);
    expect((midiClip?.notes[0]?.startTick ?? 0) + (midiClip?.notes[0]?.durationTicks ?? 0)).toBeLessThanOrEqual(barsToTicks(8));
  });

  it('inserts nothing when MIDI conversion fails', () => {
    const project = emptyProject();
    const action = normalizeGenerateInstrumentAction({}, BASSLINE_PROMPT, project);
    const inserted = insertGeneratedInstrumentClips(project, {
      generationGroupId: 'gen-fail',
      audioFilePath: '/tmp/lyria-bass.wav',
      alignedDurationSec: exactBarsDurationSec(action.bars, action.bpm),
      sampleRate: 44100,
      notes: [],
      midiFailed: true,
      action
    });
    expect(inserted.midiInserted).toBe(false);
    expect(inserted.midiTrackId).toBeUndefined();
    expect(inserted.project.tracks).toHaveLength(0);
    expect(inserted.project).toBe(project);
    expect(LYRIA_MIDI_FAIL_MESSAGE).toBe(
      "I generated the part, but couldn't convert it into editable MIDI. Try generating it again."
    );
  });

  it('matches the requested bar count for 4, 16, and 32 bar parts', () => {
    for (const bars of [4, 16, 32]) {
      const prompt = `Generate a ${bars}-bar monophonic dark trap bassline in F minor at 95 BPM.`;
      const project = emptyProject({ bpm: 85, durationBars: 32 });
      const action = normalizeGenerateInstrumentAction({}, prompt, project);
      expect(action.bars).toBe(bars);
      const inserted = insertGeneratedInstrumentClips(project, {
        generationGroupId: `gen-${bars}`,
        audioFilePath: '/tmp/lyria-bass.wav',
        alignedDurationSec: exactBarsDurationSec(bars, 95),
        originalDurationSec: 90,
        sampleRate: 44100,
        notes: [midiNote(40)],
        midiFailed: false,
        action
      });
      const clip = getTrackClips(inserted.project.tracks.find((track) => track.id === inserted.midiTrackId)!)[0];
      expect(clip?.lengthBars).toBe(bars);
      expect(getProjectContentEndBar0(inserted.project)).toBe(bars);
      expect(inserted.project.tracks.some((track) => track.type === 'audio')).toBe(false);
    }
  });

  it('stops playback at the generated section when that section is the whole project', () => {
    const bass = insertGeneratedInstrumentClips(
      emptyProject({
        bpm: 85,
        durationBars: 32,
        arrangement: [
          { id: 'section-1-intro', type: 'intro', startBar: 1, length: 4 },
          { id: 'section-2-verse', type: 'verse', startBar: 5, length: 8 },
          { id: 'section-3-chorus', type: 'chorus', startBar: 13, length: 8 },
          { id: 'section-4-outro', type: 'outro', startBar: 21, length: 4 }
        ]
      }),
      {
        generationGroupId: 'gen-bass-span',
        audioFilePath: '/tmp/lyria-bass.wav',
        alignedDurationSec: exactBarsDurationSec(8, 95),
        originalDurationSec: 90,
        sampleRate: 44100,
        notes: [midiNote(40)],
        midiFailed: false,
        action: normalizeGenerateInstrumentAction({}, BASSLINE_PROMPT, emptyProject())
      }
    );
    expect(bass.project.bpm).toBe(95);
    expect(getProjectContentEndBar0(bass.project)).toBe(8);
    expect(exactBarsDurationSec(getProjectContentEndBar0(bass.project), bass.project.bpm)).toBeCloseTo(20.210526315789473, 6);
    const bassMidi = getTrackClips(bass.project.tracks.find((track) => track.id === bass.midiTrackId)!)[0];
    expect(bassMidi?.lengthBars).toBe(8);
    expect(bassMidi?.kind).toBe('midi');
    expect(bass.project.tracks.some((track) => track.type === 'audio')).toBe(false);
    expect(bass.project.metadata.instrumentGenerations).toEqual(
      expect.arrayContaining([expect.objectContaining({ originalDurationSec: 90 })])
    );

    const pianoProject = emptyProject({ bpm: 85, durationBars: 32 });
    const piano = insertGeneratedInstrumentClips(pianoProject, {
      generationGroupId: 'gen-piano-span',
      audioFilePath: '/tmp/lyria-piano.wav',
      alignedDurationSec: exactBarsDurationSec(8, 80),
      originalDurationSec: 70,
      sampleRate: 44100,
      notes: [midiNote(60)],
      midiFailed: false,
      action: normalizeGenerateInstrumentAction(
        {},
        'Generate an 8-bar melancholic solo piano progression in A minor at 80 BPM',
        pianoProject
      )
    });
    expect(piano.project.bpm).toBe(80);
    expect(getProjectContentEndBar0(piano.project)).toBe(8);
    expect(exactBarsDurationSec(getProjectContentEndBar0(piano.project), piano.project.bpm)).toBe(24);

    const longer = emptyProject({ tracks: [drumTrack()] });
    const beforeEnd = getProjectContentEndBar0(longer);
    const kept = insertGeneratedInstrumentClips(longer, {
      generationGroupId: 'gen-kept-span',
      audioFilePath: '/tmp/lyria-bass.wav',
      alignedDurationSec: exactBarsDurationSec(8, 95),
      sampleRate: 44100,
      notes: [midiNote(40)],
      midiFailed: false,
      action: normalizeGenerateInstrumentAction({}, BASSLINE_PROMPT, longer)
    });
    expect(beforeEnd).toBeGreaterThan(8);
    expect(getProjectContentEndBar0(kept.project)).toBeGreaterThanOrEqual(beforeEnd);
    expect(getTrackClips(kept.project.tracks.find((track) => track.id === kept.midiTrackId)!)[0]?.lengthBars).toBe(8);
  });

  it('keeps the generated MIDI track audible across generation, undo, redo, and reload', async () => {
    const before = emptyProject({ bpm: 95, key: 'F minor' });
    const action = normalizeGenerateInstrumentAction({}, BASSLINE_PROMPT, before);
    const inserted = insertGeneratedInstrumentClips(before, {
      generationGroupId: 'gen-mute',
      audioFilePath: join(tmpdir(), 'lyria-mute-missing.wav'),
      alignedDurationSec: exactBarsDurationSec(action.bars, action.bpm),
      sampleRate: 44100,
      notes: [midiNote(40)],
      midiFailed: false,
      action,
      transcriptionProvider: 'mirelo'
    });

    const midiAudible = (project: MusicProject) => {
      const track = project.tracks.find((item) => item.id === inserted.midiTrackId);
      const clip = track ? getTrackClips(track)[0] : undefined;
      return {
        trackMuted: track?.muted,
        clipMuted: clip?.muted,
        present: Boolean(track),
        audioTracks: project.tracks.filter((item) => item.type === 'audio').length
      };
    };

    expect(midiAudible(inserted.project)).toEqual({
      trackMuted: false,
      clipMuted: false,
      present: true,
      audioTracks: 0
    });

    const reused = emptyProject({
      tracks: [{
        id: 't-piano',
        name: 'Piano',
        type: 'piano',
        color: '#888',
        volume: 0,
        pan: 0,
        muted: false,
        solo: false,
        clips: [],
        midiData: { clips: [] }
      }]
    });
    const reusedInsert = insertGeneratedInstrumentClips(reused, {
      generationGroupId: 'gen-reuse',
      audioFilePath: '/tmp/lyria-piano.wav',
      alignedDurationSec: 24,
      sampleRate: 44100,
      notes: [midiNote(60)],
      midiFailed: false,
      action: normalizeGenerateInstrumentAction(
        { trackId: 't-piano' },
        'Generate an 8-bar piano progression in A minor at 80 BPM',
        reused
      )
    });
    const reusedMidi = reusedInsert.project.tracks.find((track) => track.id === reusedInsert.midiTrackId);
    expect(reusedInsert.midiTrackId).toBe('t-piano');
    expect(reusedMidi?.muted).toBe(false);
    expect(getTrackClips(reusedMidi!)[0]?.muted).toBe(false);
    expect(reusedInsert.project.tracks.filter((track) => track.type === 'audio')).toHaveLength(0);

    const history = new CommandHistory();
    const generated = history.execute(
      snapshotCommand('Generate instrument', before, inserted.project),
      before
    );
    expect(midiAudible(generated)).toEqual({
      trackMuted: false,
      clipMuted: false,
      present: true,
      audioTracks: 0
    });

    const undone = history.undo(generated);
    expect(undone?.tracks.some((track) => track.id === inserted.midiTrackId)).toBe(false);

    const redone = history.redo(undone!);
    expect(midiAudible(redone!)).toEqual({
      trackMuted: false,
      clipMuted: false,
      present: true,
      audioTracks: 0
    });

    const dir = await mkdtemp(join(tmpdir(), 'melodex-gen-mute-'));
    try {
      const outPath = join(dir, 'Generated.musicproj');
      await saveProject(redone!, outPath, { appendHistorySnapshot: false });
      const loaded = await loadProject(outPath);
      const loadedMidi = loaded.tracks.find((track) => track.id === inserted.midiTrackId);
      expect(loaded.tracks.some((track) => track.type === 'audio')).toBe(false);
      expect(loadedMidi?.muted).toBe(false);
      expect(getTrackClips(loadedMidi!)[0]?.muted).toBe(false);
      expect(getTrackClips(loadedMidi!)[0]?.notes.length).toBeGreaterThan(0);
      expect(getProjectContentEndBar0(loaded)).toBe(8);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('duration and cost guard', () => {
  it('windows transcription to expectedSeconds plus padding, capped at 60', () => {
    const expected = exactBarsDurationSec(8, 95);
    expect(transcriptionWindowSec({ bars: 8, bpm: 95 })).toBeCloseTo(expected + 0.5, 10);
    expect(transcriptionWindowSec({ bars: 128, bpm: 60 })).toBe(DEFAULT_MAX_TRANSCRIPTION_SECONDS);
  });

  it('slices the requested window when the full file exceeds the transcription cap', () => {
    const expected = exactBarsDurationSec(8, 120);
    const plan = resolveTranscriptionPlan({
      measuredSec: 90,
      bars: 8,
      bpm: 120
    });
    expect(plan.skip).toBe(false);
    expect(plan.needsSlice).toBe(true);
    expect(plan.windowSec).toBeCloseTo(expected + 0.5, 10);
    expect(plan.windowSec).toBeLessThanOrEqual(DEFAULT_MAX_TRANSCRIPTION_SECONDS);
    expect(plan.windowSec).toBeLessThan(90);
    expect(midiExtractionFailMessage('cap')).toBe(TRANSCRIPTION_CAP_MESSAGE);
  });

  it('slices a bounded window when audio is long but under the cap', () => {
    const expected = exactBarsDurationSec(8, 120);
    const plan = resolveTranscriptionPlan({
      measuredSec: 45,
      bars: 8,
      bpm: 120
    });
    expect(plan.skip).toBe(false);
    expect(plan.needsSlice).toBe(true);
    expect(plan.windowSec).toBeCloseTo(expected + 0.5, 10);
    expect(plan.windowSec).toBeLessThan(45);
  });
});

describe('MIDI part selection', () => {
  it('prefers the requested instrument and never imports drums or vocals', () => {
    const selected = selectTranscriptionPart([
      { pitch: 36, start: 0, end: 0.2, velocity: 90, instrument: 'drums' },
      { pitch: 40, start: 0, end: 0.4, velocity: 80, instrument: 'electric_bass' },
      { pitch: 42, start: 0.4, end: 0.8, velocity: 70, instrument: 'electric_bass' },
      { pitch: 60, start: 0, end: 0.3, velocity: 60, instrument: 'voice' },
      { pitch: 64, start: 0, end: 0.5, velocity: 100, instrument: 'synth_lead' }
    ], 'electric_bass');
    expect(selected.every((note) => note.instrument === 'electric_bass')).toBe(true);
    expect(selected).toHaveLength(2);
  });

  it('falls back to the only non-drum part, then the densest remaining part', () => {
    const single = selectTranscriptionPart([
      { pitch: 36, start: 0, end: 0.2, velocity: 90, instrument: 'drums' },
      { pitch: 72, start: 0, end: 0.5, velocity: 80, instrument: 'synth_lead' }
    ], 'piano');
    expect(single).toHaveLength(1);
    expect(single[0]?.instrument).toBe('synth_lead');

    const densest = selectTranscriptionPart([
      { pitch: 40, start: 0, end: 0.2, velocity: 80, instrument: 'electric_bass' },
      { pitch: 64, start: 0, end: 0.5, velocity: 80, instrument: 'synth_lead' },
      { pitch: 67, start: 0.5, end: 1, velocity: 80, instrument: 'synth_lead' },
      { pitch: 60, start: 0, end: 0.4, velocity: 80, instrument: 'voice' }
    ], '');
    expect(densest.every((note) => note.instrument === 'synth_lead')).toBe(true);
    expect(densest).toHaveLength(2);
  });
});

describe('native generation path stays intact', () => {
  it('applyActionsToProject is a no-op for generate_instrument', () => {
    const project = emptyProject({ tracks: [drumTrack()] });
    const next = applyActionsToProject(project, [{
      type: 'generate_instrument',
      parameters: { instrument: 'electric_bass', bars: 8 }
    }], { userPrompt: BASSLINE_PROMPT, recordHistory: false });
    expect(next.tracks).toHaveLength(1);
    expect(getTrackClips(next.tracks[0]!).some((clip) => clip.kind === 'audio')).toBe(false);
  });

  it('interpreter coercion emits a single generate_instrument action', () => {
    const coerced = coerceGenerateInstrumentResponse(BASSLINE_PROMPT, emptyProject(), {
      actions: [{ type: 'create_song', parameters: { genre: 'lofi' } }],
      explanation: 'Starting a song.'
    });
    expect(coerced.actions).toHaveLength(1);
    expect(coerced.actions[0]?.type).toBe('generate_instrument');
    expect(coerced.actions[0]?.parameters.instrument).toBe('electric_bass');
    expect(coerced.actions[0]?.parameters.bars).toBe(8);
    expect(coerced.actions[0]?.parameters.bpm).toBe(95);
  });
});

const SITAR_PROMPT = 'Generate a 16-bar solo sitar melody in F minor at 95 BPM. Dark, emotional, and hypnotic, blending traditional Indian sitar phrasing with modern hip-hop. Use expressive bends, slides, ornamentation, and natural rhythmic variation. Make it melodic and memorable, not repetitive. Sitar only — no drums, no bass, no chords, no vocals, no other instruments.';

describe('sitar generate_instrument', () => {
  it('keeps an explicitly named sitar instead of the previous bass track', () => {
    const bassTrack: Track = {
      id: 't-bass',
      name: 'Electric Bass',
      type: 'bass',
      color: '#888',
      volume: 0,
      pan: 0,
      muted: false,
      solo: false,
      instrumentId: 'bass_round',
      gmProgram: 38,
      clips: [],
      midiData: { clips: [] }
    };
    const project = emptyProject({ tracks: [bassTrack], bpm: 95, key: 'D minor' });
    expect(isGenerateInstrumentPrompt(SITAR_PROMPT)).toBe(true);

    const coerced = coerceGenerateInstrumentResponse(SITAR_PROMPT, project, {
      actions: [{
        type: 'generate_instrument',
        parameters: { instrument: 'electric_bass', trackId: 't-bass', bars: 8 }
      }],
      explanation: 'Continuing the bass part.'
    });
    const action = coerced.actions[0];
    expect(action?.type).toBe('generate_instrument');
    expect(action?.parameters.instrument).toBe('sitar');
    expect(action?.parameters.bars).toBe(16);
    expect(action?.parameters.trackId).toBeUndefined();

    const normalized = normalizeGenerateInstrumentAction(
      { instrument: 'electric_bass', trackId: 't-bass' },
      SITAR_PROMPT,
      project
    );
    expect(normalized.instrument).toBe('sitar');
    expect(normalized.bars).toBe(16);
    expect(normalized.bpm).toBe(95);
    expect(normalized.key).toBe('D minor');
    expect(normalized.requestedKey).toBe('F minor');
    expect(normalized.trackId).toBeUndefined();
    const lyriaPrompt = buildIsolatedLyriaPrompt({
      instrument: normalized.instrument,
      stylePrompt: normalized.prompt,
      key: normalized.key,
      bpm: normalized.bpm,
      bars: normalized.bars,
      monophonic: normalized.monophonic,
      ...(normalized.requestedKey ? { requestedKey: normalized.requestedKey } : {})
    });
    expect(lyriaPrompt.toLowerCase()).toContain('sitar');
    expect(lyriaPrompt).toContain('Instrument: Sitar.');
    expect(lyriaPrompt).toContain('User-requested key: F minor.');
    expect(lyriaPrompt).not.toContain('Instrument: Electric Bass.');

    const inserted = insertGeneratedInstrumentClips(project, {
      generationGroupId: 'gen-sitar',
      audioFilePath: '/tmp/lyria-sitar.wav',
      alignedDurationSec: exactBarsDurationSec(16, 95),
      sampleRate: 44100,
      notes: [midiNote(67)],
      midiFailed: false,
      action: normalized
    });
    const created = inserted.project.tracks.find((track) => track.id === inserted.midiTrackId);
    expect(created?.type).toBe('sitar');
    expect(created?.name).toBe('Sitar');
    expect(created?.instrumentId).toBe('sitar');
    expect(created?.gmProgram).toBe(104);
    expect(getTrackClips(created!)[0]?.lengthBars).toBe(16);
    expect(inserted.project.tracks.filter((track) => track.type === 'bass')).toHaveLength(1);
    expect(getTrackClips(inserted.project.tracks.find((track) => track.id === 't-bass')!)).toHaveLength(0);
  });
});
