import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  app: { getPath: () => '/tmp' }
}));

import {
  coerceGenerateInstrumentResponse,
  exactBarsDurationSec,
  insertGeneratedInstrumentClips,
  isGenerateInstrumentPrompt,
  normalizeGenerateInstrumentAction,
  resolveTranscriptionPlan
} from '../src/common/generateInstrument';
import {
  arrangementPartToMidi,
  buildFullArrangementLyriaPrompt,
  isExplicitSingleInstrumentPrompt,
  isFullArrangementPrompt,
  mapDetectedArrangementInstrument,
  planFullArrangement,
  toFullArrangementRequest
} from '../src/common/fullArrangement';
import { insertFullArrangementMidi } from '../src/common/generateInstrument';
import { getTrackClips } from '../src/common/tracks';
import { PROJECT_VERSION, type MidiNoteEvent, type MusicProject } from '../src/common/types';
import { CommandHistory, snapshotCommand } from '../src/services/projectHistory';

const SITAR_PROMPT = 'Generate a solo sitar melody in F minor at 95 BPM. Sitar only — no drums, no bass, no vocals.';
const BASS_PROMPT = 'Generate a bassline in F minor at 90 BPM.';
const HIPHOP_PROMPT = 'Make me a dark hip-hop instrumental in F minor at 95 BPM.';
const BARS_16 = 'Create a 16-bar dark cinematic hip-hop arrangement at 95 BPM in F minor. Make it emotional, spacious and modern with an Indian touch.';
const BARS_4 = 'Create a 4-bar instrumental idea at 100 BPM in C minor.';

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
      { id: 's1', type: 'intro', startBar: 1, length: 8 },
      { id: 's2', type: 'verse', startBar: 9, length: 8 }
    ],
    metadata: { style: 'lofi', mood: 'chill' }
  };
}

function timed(pitch: number, instrument: string) {
  return { pitch, start: 0, end: 0.5, velocity: 90, instrument };
}

describe('generation mode', () => {
  it('routes a solo sitar melody to single-instrument mode', () => {
    const project = emptyProject();
    expect(isExplicitSingleInstrumentPrompt(SITAR_PROMPT)).toBe(true);
    expect(isGenerateInstrumentPrompt(SITAR_PROMPT)).toBe(true);
    expect(isFullArrangementPrompt(SITAR_PROMPT)).toBe(false);
    expect(planFullArrangement(SITAR_PROMPT, project)).toBeNull();
    const coerced = coerceGenerateInstrumentResponse(SITAR_PROMPT, project, {
      actions: [{ type: 'create_song', parameters: {} }],
      explanation: ''
    });
    expect(coerced.actions).toHaveLength(1);
    expect(coerced.actions[0]?.type).toBe('generate_instrument');
    expect(coerced.actions[0]?.parameters.instrument).toBe('sitar');
  });

  it('routes a bassline to single-instrument mode', () => {
    const project = emptyProject();
    expect(isExplicitSingleInstrumentPrompt(BASS_PROMPT)).toBe(true);
    expect(isFullArrangementPrompt(BASS_PROMPT)).toBe(false);
    const coerced = coerceGenerateInstrumentResponse(BASS_PROMPT, project, {
      actions: [{ type: 'add_instrument', parameters: { trackType: 'pad' } }],
      explanation: ''
    });
    expect(coerced.actions[0]?.type).toBe('generate_instrument');
    expect(coerced.actions[0]?.parameters.instrument).toBe('electric_bass');
  });

  it('routes a hip-hop instrumental to full-arrangement mode', () => {
    const project = emptyProject();
    expect(isFullArrangementPrompt(HIPHOP_PROMPT)).toBe(true);
    expect(isExplicitSingleInstrumentPrompt(HIPHOP_PROMPT)).toBe(false);
    const plan = planFullArrangement(HIPHOP_PROMPT, project);
    expect(plan?.mode).toBe('full_arrangement');
    expect(plan?.lyriaCalls).toBe(1);
  });
});

describe('full arrangement Lyria request', () => {
  it('describes one instrumental Lyria request', () => {
    const project = emptyProject();
    const plan = planFullArrangement(BARS_16, project)!;
    expect(plan.lyriaCalls).toBe(1);
    const request = toFullArrangementRequest(plan, 'group-1');
    expect(request.mode).toBe('arrangement');
    expect(request.bars).toBe(16);
    expect(request.bpm).toBe(95);
    expect(request.key).toBe('F minor');
    const prompt = buildFullArrangementLyriaPrompt(BARS_16, { bars: 16, bpm: 95, key: 'F minor' });
    expect(request.isolatedPrompt).toBe(prompt);
    expect(prompt).toContain('16-bar dark cinematic hip-hop');
    expect(prompt).toContain('Instrumental only.');
    expect(prompt).toContain('No vocals');
    expect(prompt).toContain('no lyrics');
    expect(prompt).toContain('no spoken words');
    expect(prompt).toContain('no vocal chops');
    expect(prompt).not.toContain('Isolated single-instrument');
  });
});

describe('arrangement MIDI tracks', () => {
  it('creates one MIDI track per identified instrument and skips uncertain labels', () => {
    const project = emptyProject();
    const plan = planFullArrangement(BARS_16, project)!;
    const detected = [
      timed(40, 'electric_bass'),
      timed(62, 'acoustic_piano'),
      timed(36, 'drums'),
      timed(72, 'sitar'),
      timed(70, 'trumpet'),
      timed(58, 'unknown')
    ];
    const parts = detected.flatMap((note) => {
      const converted = arrangementPartToMidi({
        detectedInstrument: note.instrument ?? '',
        notes: [note],
        bpm: plan.bpm,
        bars: plan.bars
      });
      if (!converted) {
        return [];
      }
      return [{
        detectedInstrument: converted.mapped.detectedInstrument,
        trackType: converted.mapped.trackType,
        instrumentId: converted.mapped.instrumentId,
        displayName: converted.mapped.displayName,
        notes: converted.notes
      }];
    });
    expect(mapDetectedArrangementInstrument('trumpet')).toBeNull();
    expect(mapDetectedArrangementInstrument('unknown')).toBeNull();
    expect(mapDetectedArrangementInstrument('')).toBeNull();
    expect(parts.map((part) => part.detectedInstrument).sort()).toEqual([
      'acoustic_piano',
      'drums',
      'electric_bass',
      'sitar'
    ]);
    const inserted = insertFullArrangementMidi(project, {
      parts,
      prompt: plan.prompt,
      bars: plan.bars,
      bpm: plan.bpm,
      key: plan.key,
      startBar: 1,
      applyProjectBpmKey: plan.applyProjectBpmKey,
      generationGroupId: 'arr-1',
      audioFilePath: '/tmp/lyria-hidden.wav',
      alignedDurationSec: 40
    });
    expect(inserted.committed).toBe(true);
    expect(inserted.project.tracks).toHaveLength(4);
    expect(inserted.project.tracks.every((track) => track.type !== 'audio' && track.muted === false)).toBe(true);
    expect(inserted.project.tracks.map((track) => track.type).sort()).toEqual([
      'bass',
      'drums',
      'piano',
      'sitar'
    ]);
    for (const track of inserted.project.tracks) {
      const clip = getTrackClips(track)[0];
      expect(clip?.kind).toBe('midi');
      expect(clip?.length).toBe(16);
      expect(clip?.muted).toBe(false);
      expect(clip?.notes?.length).toBeGreaterThan(0);
    }
    expect(inserted.project.bpm).toBe(95);
    expect(inserted.project.key).toBe('F minor');
    const meta = inserted.project.metadata.instrumentGenerations as Array<Record<string, unknown>>;
    expect(meta).toHaveLength(1);
    expect(meta[0]?.audioAssetPath).toBe('/tmp/lyria-hidden.wav');
    expect(meta[0]?.mode).toBe('full_arrangement');
    const recorded = meta[0]?.parts as Array<{ detectedInstrument: string }>;
    expect(recorded.map((part) => part.detectedInstrument)).toEqual([
      'electric_bass',
      'acoustic_piano',
      'drums',
      'sitar'
    ]);
  });

  it('does not invent a piano or bass track for an uncertain mix', () => {
    const project = emptyProject();
    const converted = arrangementPartToMidi({
      detectedInstrument: 'mystery_synth',
      notes: [timed(60, 'mystery_synth')],
      bpm: 95,
      bars: 8
    });
    expect(converted).toBeNull();
    const inserted = insertFullArrangementMidi(project, {
      parts: [],
      prompt: HIPHOP_PROMPT,
      bars: 8,
      bpm: 95,
      key: 'F minor',
      startBar: 1,
      applyProjectBpmKey: true,
      generationGroupId: 'arr-empty',
      audioFilePath: '/tmp/hidden.wav',
      alignedDurationSec: 20
    });
    expect(inserted.committed).toBe(false);
    expect(inserted.project).toBe(project);
    expect(project.tracks).toHaveLength(0);
    expect(project.bpm).toBe(85);
    expect(project.key).toBe('A Minor');
  });
});

describe('unspecified full arrangement duration', () => {
  it('plans one 16-bar instrumental Lyria request for a chill lofi beat', () => {
    const project = emptyProject();
    const prompt = 'generate a chill lofi beat';
    expect(isFullArrangementPrompt(prompt)).toBe(true);
    expect(isExplicitSingleInstrumentPrompt(prompt)).toBe(false);
    const plan = planFullArrangement(prompt, project);
    expect(plan?.lyriaCalls).toBe(1);
    expect(plan?.bars).toBe(16);
    expect(plan?.bpm).toBe(85);
    expect(plan?.isolatedPrompt).toContain('16-bar arrangement.');
    expect(plan?.isolatedPrompt).toContain('85 BPM.');
    expect(plan?.isolatedPrompt).toContain('Instrumental only.');
    expect(plan?.isolatedPrompt).toContain('No vocals');
    const window = resolveTranscriptionPlan({
      measuredSec: 79,
      bars: plan!.bars,
      bpm: plan!.bpm
    });
    expect(window.skip).toBe(false);
    expect(window.needsSlice).toBe(true);
    expect(window.windowSec).toBeLessThanOrEqual(60);
    expect(window.windowSec).toBeCloseTo(exactBarsDurationSec(16, 85) + 0.5, 5);
  });

  it('keeps a long Lyria source and transcribes only the editable window', () => {
    const sixteen = resolveTranscriptionPlan({ measuredSec: 79, bars: 16, bpm: 85 });
    expect(sixteen.skip).toBe(false);
    expect(sixteen.skipReason).toBeUndefined();
    expect(sixteen.needsSlice).toBe(true);
    expect(sixteen.windowSec).toBeCloseTo(45.6764705882353, 4);
    const capped = resolveTranscriptionPlan({ measuredSec: 120, bars: 32, bpm: 85 });
    expect(capped.skip).toBe(false);
    expect(capped.windowSec).toBe(60);
    expect(capped.needsSlice).toBe(true);
  });

  it('keeps a dark sitar melody on one instrument and one requested length', () => {
    const project = emptyProject();
    const prompt = 'generate a dark sitar melody';
    expect(isExplicitSingleInstrumentPrompt(prompt)).toBe(true);
    expect(planFullArrangement(prompt, project)).toBeNull();
    const action = normalizeGenerateInstrumentAction({}, prompt, project, { playheadBars0: 0 });
    expect(action.instrument).toBe('sitar');
    expect(action.bars).toBe(8);
  });
});

describe('duration and undo', () => {
  it('respects requested duration in both modes', () => {
    const project = emptyProject();
    expect(planFullArrangement(BARS_16, project)?.bars).toBe(16);
    expect(planFullArrangement(BARS_4, project)?.bars).toBe(4);
    expect(planFullArrangement(HIPHOP_PROMPT, project)?.bars).toBe(16);
    const single = normalizeGenerateInstrumentAction({}, BARS_16.replace('arrangement', 'sitar melody').replace('hip-hop arrangement', 'sitar melody'), project, {
      playheadBars0: 0
    });
    const sitar = normalizeGenerateInstrumentAction(
      { instrument: 'sitar' },
      'Generate a 32-bar solo sitar melody in F minor at 95 BPM.',
      project,
      { playheadBars0: 0 }
    );
    expect(sitar.bars).toBe(32);
    const bass = normalizeGenerateInstrumentAction({}, 'Generate a 4-bar bassline in F minor at 95 BPM.', project, {
      playheadBars0: 0
    });
    expect(bass.bars).toBe(4);
    expect(single.instrument).toBe('sitar');
  });

  it('commits a full arrangement as one undo transaction', () => {
    const before = emptyProject();
    const plan = planFullArrangement(BARS_4, before)!;
    const bass = arrangementPartToMidi({
      detectedInstrument: 'electric_bass',
      notes: [timed(40, 'electric_bass')],
      bpm: plan.bpm,
      bars: plan.bars
    })!;
    const piano = arrangementPartToMidi({
      detectedInstrument: 'acoustic_piano',
      notes: [timed(60, 'acoustic_piano')],
      bpm: plan.bpm,
      bars: plan.bars
    })!;
    const inserted = insertFullArrangementMidi(before, {
      parts: [
        { ...bass.mapped, notes: bass.notes },
        { ...piano.mapped, notes: piano.notes }
      ],
      prompt: plan.prompt,
      bars: plan.bars,
      bpm: plan.bpm,
      key: plan.key,
      startBar: 1,
      applyProjectBpmKey: true,
      generationGroupId: 'arr-undo',
      audioFilePath: '/tmp/hidden.wav',
      alignedDurationSec: 10
    });
    const history = new CommandHistory();
    history.execute(snapshotCommand('arrangement', before, inserted.project), before);
    expect(history.canUndo()).toBe(true);
    const undone = history.undo();
    expect(undone?.tracks).toHaveLength(0);
    expect(undone?.bpm).toBe(85);
    expect(undone?.key).toBe('A Minor');
    const redone = history.redo();
    expect(redone?.tracks).toHaveLength(2);
    expect(redone?.bpm).toBe(100);
    expect(getTrackClips(redone!.tracks[0]!)[0]?.length).toBe(4);
  });

  it('still produces exactly one MIDI track in single-instrument mode', () => {
    const project = emptyProject();
    const action = normalizeGenerateInstrumentAction(
      { instrument: 'sitar' },
      SITAR_PROMPT,
      project,
      { playheadBars0: 0 }
    );
    const note: MidiNoteEvent = {
      id: 'n1',
      pitch: 67,
      startTick: 0,
      durationTicks: 480,
      velocity: 90,
      channel: 0
    };
    const inserted = insertGeneratedInstrumentClips(project, {
      generationGroupId: 'single-1',
      audioFilePath: '/tmp/sitar.wav',
      alignedDurationSec: 20,
      notes: [note],
      midiFailed: false,
      action
    });
    expect(inserted.midiInserted).toBe(true);
    expect(inserted.project.tracks).toHaveLength(1);
    expect(inserted.project.tracks[0]?.type).toBe('sitar');
    expect(inserted.project.tracks[0]?.type).not.toBe('audio');
  });
});
