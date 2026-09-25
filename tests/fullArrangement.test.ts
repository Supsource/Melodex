import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  app: { getPath: () => '/tmp' }
}));

import {
  coerceGenerateInstrumentResponse,
  insertGeneratedInstrumentClips,
  isGenerateInstrumentPrompt,
  normalizeGenerateInstrumentAction,
  transcriptionNotesToMidiEvents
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
import { noteTimelineStartBars } from '../src/common/clips';
import { getTrackClips } from '../src/common/tracks';
import { PPQ, PROJECT_VERSION, type MidiNoteEvent, type MusicProject } from '../src/common/types';
import { CommandHistory, snapshotCommand } from '../src/services/projectHistory';
import {
  ChunkTranscriptionError,
  barsCoveringDuration,
  planTranscriptionChunks,
  stitchArrangementChunks,
  transcriptionCoverageSec,
  transcribeChunksWithRetry
} from '../src/common/transcriptionChunks';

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
    const prompt = buildFullArrangementLyriaPrompt(BARS_16, { bpm: 95, key: 'F minor' });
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
      expect(clip?.startBar).toBe(1);
      expect(clip?.length).toBeLessThan(16);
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

describe('full song transcription', () => {
  it('keeps an unspecified lofi beat on one Lyria request and the full source', () => {
    const project = emptyProject();
    const prompt = 'generate a chill lofi beat';
    const plan = planFullArrangement(prompt, project);
    expect(plan?.lyriaCalls).toBe(1);
    expect(plan?.useSourceDuration).toBe(true);
    expect(plan?.bars).toBeNull();
    expect(plan?.isolatedPrompt).not.toContain('16-bar');
    expect(plan?.isolatedPrompt).toContain('Instrumental only.');
    expect(plan?.isolatedPrompt).toContain('No vocals');
    expect(plan?.isolatedPrompt).toContain('no lyrics');
    expect(plan?.isolatedPrompt).toContain('no spoken words');
    expect(plan?.isolatedPrompt).toContain('no vocal chops');
    const sourceSec = 79;
    const chunks = planTranscriptionChunks(sourceSec);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks[0]).toMatchObject({ startSec: 0 });
    expect(chunks[chunks.length - 1]?.endSec).toBe(sourceSec);
    expect(transcriptionCoverageSec(chunks)).toBeGreaterThan(sourceSec);
    expect(transcriptionCoverageSec(chunks)).toBeLessThan(sourceSec + chunks.length);
    expect(barsCoveringDuration(sourceSec, 85)).toBeGreaterThan(16);
  });

  it('offsets a later chunk and drops the shorter boundary duplicate', () => {
    const shifted = stitchArrangementChunks([
      {
        startSec: 60,
        endSec: 80,
        parts: [{ instrument: 'electric_bass', notes: [{ pitch: 40, start: 1.2, end: 2.0, velocity: 90 }] }]
      }
    ]);
    expect(shifted.removedNotes).toBe(0);
    expect(shifted.parts[0]?.notes).toEqual([
      { pitch: 40, start: 61.2, end: 62, velocity: 90 }
    ]);
    const stitched = stitchArrangementChunks([
      {
        startSec: 0,
        endSec: 59,
        parts: [{ instrument: 'electric_bass', notes: [{ pitch: 40, start: 58.2, end: 59.1, velocity: 80 }] }]
      },
      {
        startSec: 58,
        endSec: 79,
        parts: [{ instrument: 'electric_bass', notes: [{ pitch: 40, start: 0.2, end: 3.0, velocity: 90 }] }]
      }
    ]);
    expect(stitched.parts).toHaveLength(1);
    expect(stitched.removedNotes).toBe(1);
    expect(stitched.parts[0]?.notes).toEqual([
      { pitch: 40, start: 58.2, end: 61, velocity: 90 }
    ]);
  });

  it('keeps close repeats that sit outside a chunk overlap', () => {
    const stitched = stitchArrangementChunks([
      {
        startSec: 0,
        endSec: 59,
        parts: [{
          instrument: 'drums',
          notes: [
            { pitch: 36, start: 10, end: 10.12, velocity: 110 },
            { pitch: 36, start: 10.08, end: 10.2, velocity: 90 }
          ]
        }]
      },
      {
        startSec: 58,
        endSec: 79,
        parts: [{ instrument: 'drums', notes: [{ pitch: 42, start: 2, end: 2.1, velocity: 80 }] }]
      }
    ]);
    const kicks = stitched.parts[0]?.notes.filter((note) => note.pitch === 36) ?? [];
    expect(kicks).toHaveLength(2);
    expect(stitched.removedNotes).toBe(0);
  });

  it('chunks a two-minute source and keeps both instruments on one track each', () => {
    const chunks = planTranscriptionChunks(120);
    expect(chunks.map((chunk) => [chunk.startSec, chunk.endSec])).toEqual([
      [0, 59],
      [58, 117],
      [116, 120]
    ]);
    const stitched = stitchArrangementChunks([
      {
        startSec: 0,
        endSec: 59,
        parts: [
          { instrument: 'electric_bass', notes: [{ pitch: 40, start: 1, end: 1.5, velocity: 80 }] },
          { instrument: 'acoustic_piano', notes: [{ pitch: 60, start: 2, end: 2.5, velocity: 70 }] }
        ]
      },
      {
        startSec: 58,
        endSec: 117,
        parts: [
          { instrument: 'electric_bass', notes: [{ pitch: 41, start: 2, end: 2.4, velocity: 80 }] }
        ]
      },
      {
        startSec: 116,
        endSec: 120,
        parts: [
          { instrument: 'acoustic_piano', notes: [{ pitch: 64, start: 1, end: 1.4, velocity: 70 }] }
        ]
      }
    ]);
    const bass = stitched.parts.find((part) => part.instrument === 'electric_bass');
    const piano = stitched.parts.find((part) => part.instrument === 'acoustic_piano');
    expect(bass?.notes.map((note) => note.start)).toEqual([1, 60]);
    expect(piano?.notes.map((note) => note.start)).toEqual([2, 117]);
    expect(stitched.parts.filter((part) => part.instrument.includes('bass'))).toHaveLength(1);
    expect(stitched.removedNotes).toBe(0);
  });

  it('retries a failed chunk once and then reports that section', async () => {
    const chunks = planTranscriptionChunks(79);
    const attempts: number[] = [];
    await expect(transcribeChunksWithRetry(chunks, async (chunk, attempt) => {
      attempts.push(attempt);
      if (chunk.index === 0) {
        return 'ok';
      }
      return null;
    })).rejects.toBeInstanceOf(ChunkTranscriptionError);
    expect(attempts.filter((attempt) => attempt === 1)).toHaveLength(2);
    expect(attempts.filter((attempt) => attempt === 2)).toHaveLength(1);
    try {
      await transcribeChunksWithRetry([chunks[1]!], async () => null);
    } catch (error) {
      expect(error).toBeInstanceOf(ChunkTranscriptionError);
      expect((error as Error).message).toContain('into editable MIDI');
      expect((error as Error).message).not.toContain('full song generated');
    }
  });

  it('treats an explicit two-minute track as a 120-second span', () => {
    const plan = planFullArrangement('make a 2 minute cinematic track', emptyProject());
    expect(plan?.lyriaCalls).toBe(1);
    expect(plan?.useSourceDuration).toBe(false);
    expect(plan?.requestedDurationSec).toBe(120);
    expect(plan?.bars).toBeNull();
    expect(plan?.isolatedPrompt).not.toContain('16-bar');
    expect(planTranscriptionChunks(plan!.requestedDurationSec!)).toHaveLength(3);
  });

  it('keeps a dark sitar melody on one instrument', () => {
    const project = emptyProject();
    const prompt = 'generate a dark sitar melody';
    expect(isExplicitSingleInstrumentPrompt(prompt)).toBe(true);
    expect(planFullArrangement(prompt, project)).toBeNull();
    const action = normalizeGenerateInstrumentAction({}, prompt, project, { playheadBars0: 0 });
    expect(action.instrument).toBe('sitar');
    expect(action.bars).toBe(8);
  });
});

describe('arrangement clip bounds', () => {
  it('starts and ends each clip on its own notes and skips empty parts', () => {
    const project = emptyProject();
    const ticksPerBar = 4 * PPQ;
    const note = (
      id: string,
      pitch: number,
      startBar: number,
      endBar: number,
      velocity: number
    ): MidiNoteEvent => ({
      id,
      pitch,
      startTick: (startBar - 1) * ticksPerBar,
      durationTicks: (endBar - startBar) * ticksPerBar,
      velocity,
      channel: 0
    });
    const drums = [
      note('d1', 36, 5, 8, 100),
      note('d2', 38, 13, 16, 90),
      note('d3', 42, 39, 40, 80)
    ];
    const bass = [note('b1', 40, 6, 45, 70)];
    const inserted = insertFullArrangementMidi(project, {
      parts: [
        {
          detectedInstrument: 'drums',
          trackType: 'drums',
          instrumentId: 'kit_lofi',
          displayName: 'Drums',
          notes: drums
        },
        {
          detectedInstrument: 'electric_bass',
          trackType: 'bass',
          instrumentId: 'bass_round',
          displayName: 'Electric Bass',
          notes: bass
        },
        {
          detectedInstrument: 'acoustic_piano',
          trackType: 'piano',
          instrumentId: 'grandPiano',
          displayName: 'Piano',
          notes: []
        }
      ],
      prompt: 'generate a chill lofi beat',
      bars: 46,
      bpm: 85,
      key: 'A Minor',
      startBar: 1,
      applyProjectBpmKey: false,
      generationGroupId: 'bounds-1',
      audioFilePath: '/tmp/hidden.wav',
      alignedDurationSec: 130
    });
    expect(inserted.committed).toBe(true);
    expect(inserted.project.tracks.map((track) => track.type)).toEqual(['drums', 'bass']);
    const drumClip = getTrackClips(inserted.project.tracks[0]!)[0]!;
    const bassClip = getTrackClips(inserted.project.tracks[1]!)[0]!;
    expect(drumClip.startBar).toBeCloseTo(5);
    expect(drumClip.startBar + drumClip.length).toBeCloseTo(40);
    expect(drumClip.startBar).not.toBe(1);
    expect(drumClip.startBar + drumClip.length).not.toBe(46);
    expect(bassClip.startBar).toBeCloseTo(6);
    expect(bassClip.startBar + bassClip.length).toBeCloseTo(45);
    expect(drumClip.notes).toHaveLength(3);
    expect(drumClip.notes.map((item) => noteTimelineStartBars(drumClip, item))).toEqual([4, 12, 38]);
    expect(drumClip.notes.map((item) => item.pitch)).toEqual([36, 38, 42]);
    expect(drumClip.notes.map((item) => item.velocity)).toEqual([100, 90, 80]);
    expect(drumClip.notes.map((item) => item.durationTicks)).toEqual([
      3 * ticksPerBar,
      3 * ticksPerBar,
      ticksPerBar
    ]);
    const gap = drumClip.notes[1]!.startTick - (drumClip.notes[0]!.startTick + drumClip.notes[0]!.durationTicks);
    expect(gap).toBe(5 * ticksPerBar);
  });
});

describe('duration and undo', () => {
  it('respects requested duration in both modes', () => {
    const project = emptyProject();
    expect(planFullArrangement(BARS_16, project)?.bars).toBe(16);
    expect(planFullArrangement(BARS_4, project)?.bars).toBe(4);
    expect(planFullArrangement(HIPHOP_PROMPT, project)?.useSourceDuration).toBe(true);
    expect(planFullArrangement(HIPHOP_PROMPT, project)?.bars).toBeNull();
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

  it('preserves overlapping arrangement notes and their velocities', () => {
    const converted = arrangementPartToMidi({
      detectedInstrument: 'electric_bass',
      notes: [
        { pitch: 40, start: 0, end: 0.5, velocity: 35, instrument: 'electric_bass' },
        { pitch: 40, start: 0.1, end: 0.45, velocity: 105, instrument: 'electric_bass' }
      ],
      bpm: 85,
      bars: 8
    });
    expect(converted?.notes).toHaveLength(2);
    expect(converted?.notes.map((note) => note.velocity).sort((left, right) => left - right)).toEqual([35, 105]);
    const collapsed = transcriptionNotesToMidiEvents(
      [
        { pitch: 40, time: 0, duration: 0.5, velocity: 35 },
        { pitch: 43, time: 0.1, duration: 0.4, velocity: 105 }
      ],
      85,
      8,
      { monophonic: true, pitchPick: 'lowest', bars: 8 }
    );
    expect(collapsed).toHaveLength(1);
    expect(collapsed[0]?.pitch).toBe(40);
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
    expect(getTrackClips(redone!.tracks[0]!)[0]?.length).toBeLessThan(4);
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
