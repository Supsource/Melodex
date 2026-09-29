/**
 * Test-only scaffolding. `FakeMidiProvider` returns EXPLICIT fixed notes (test data) through the same
 * provider boundary Text2MIDI uses, so tool/transaction tests never need the neural model.
 */
import { executeDawTool, type DawToolContext } from '../../src/renderer/services/dawToolExecutor';
import { createProject } from '../../src/services/aiPlan';
import type { MidiGenerationProvider, MidiGenerationRequest, MidiGenerationResult, GeneratedMidiPart } from '../../src/services/midiGeneration/types';
import { ticksPerBar } from '../../src/services/midiGeneration/midiValidate';
import type { MidiNoteEvent, MusicProject, Track } from '../../src/common/types';

function n(id: string, pitch: number, startTick: number, durationTicks: number, velocity: number, channel = 0): MidiNoteEvent {
  return { id, pitch, startTick, durationTicks, velocity, channel };
}

/** Three parts: drums (kick/snare/hat), bass (A1-ish), keys. Notes cover every bar of the request. */
export class FakeMidiProvider implements MidiGenerationProvider {
  readonly id = 'fake';
  readonly capabilities = { modes: ['create', 'continue', 'variation', 'replace'] as const, conditionsOnMidi: false, conditionsOnProject: false };
  calls: MidiGenerationRequest[] = [];
  constructor(private readonly failWith?: string) {}
  async generate(req: MidiGenerationRequest): Promise<MidiGenerationResult> {
    this.calls.push(req);
    if (this.failWith) {
      const { MidiGenerationUnavailableError } = await import('../../src/services/midiGeneration/types');
      throw new MidiGenerationUnavailableError(this.failWith);
    }
    const tpb = ticksPerBar(req.timeSignature);
    const drums: MidiNoteEvent[] = [];
    const bass: MidiNoteEvent[] = [];
    const keys: MidiNoteEvent[] = [];
    for (let b = 0; b < req.bars; b++) {
      const o = b * tpb;
      drums.push(n(`d${b}k`, 36, o, 240, 110, 9), n(`d${b}s`, 38, o + 480, 240, 100, 9), n(`d${b}h`, 42, o + 240, 120, 70, 9));
      bass.push(n(`b${b}a`, 33, o, 480, 96), n(`b${b}b`, 36, o + 960, 480, 90), n(`b${b}c`, 40, o + 1440, 240, 84));
      keys.push(n(`k${b}a`, 57, o, 960, 80), n(`k${b}b`, 60, o, 960, 76), n(`k${b}c`, 64, o, 960, 76));
    }
    const parts: GeneratedMidiPart[] = [
      { index: 0, name: 'Drums', instrument: 'Drum kit', bars: req.bars, program: 0, isDrum: true, notes: drums },
      { index: 1, name: 'Bass', instrument: 'Electric Bass (finger)', bars: req.bars, program: 33, isDrum: false, notes: bass },
      { index: 2, name: 'Keys', instrument: 'Electric Piano 1', bars: req.bars, program: 4, isDrum: false, notes: keys }
    ];
    return { notes: parts.flatMap((p) => p.notes), parts, tempo: req.tempo, timeSignature: req.timeSignature, source: 'text2midi', device: 'test', elapsedMs: 1, warnings: [], generation: { requestedBars: req.bars, actualBars: req.bars, generatedBars: req.bars, requestedTempo: req.tempo, requestedTimeSignature: req.timeSignature, tokenBudget: 0, caption: req.prompt } };
  }
}

export function harness(initial: MusicProject, extra: Record<string, unknown> = {}, provider: MidiGenerationProvider = new FakeMidiProvider()) {
  let project = initial;
  const ctx = {
    getProject: () => project,
    getTurnBaseline: () => initial,
    getStatusLine: () => '',
    midiGenerationProvider: provider,
    updateProject: async (fn: (p: MusicProject) => MusicProject) => {
      project = fn(project);
      return true;
    },
    addTrack: async (req: { type: Track['type']; name?: string; instrumentId?: string } | string) => {
      const r = typeof req === 'string' ? { type: req as Track['type'] } : req;
      const t = { id: `trk-${project.tracks.length + 1}`, name: r.name ?? 'Track', type: r.type, instrumentId: r.instrumentId, clips: [], midiData: { clips: [] }, volume: 0.8, pan: 0, muted: false, solo: false } as unknown as Track;
      project = { ...project, tracks: [...project.tracks, t] };
    },
    exportStems: async () => '',
    getSelectedClipIds: () => new Set<string>(),
    getSelectedTrackId: () => null,
    getFocusedSectionId: () => null,
    getPlayheadBar: () => 1,
    getLastAiOperation: () => null,
    undoLastOperation: async () => false,
    ...extra
  } as unknown as DawToolContext;
  return { ctx, get: () => project };
}

/** Empty project -> generate_midi -> place_generated_midi with three new tracks (drums, bass, keys), 16 bars. */
export async function fixtureBeat(bars = 16, provider: MidiGenerationProvider = new FakeMidiProvider()) {
  const h = harness({ ...createProject({ name: 't' }), bpm: 90 }, {}, provider);
  const gen = await executeDawTool('generate_midi', { prompt: 'fixture', bars, mode: 'create' }, h.ctx);
  const id = /candidate: (gen-\w+)/.exec(gen)![1]!;
  await executeDawTool('place_generated_midi', {
    candidateId: id,
    placements: [
      { part: 0, startBar: 1, newTrack: { name: 'Kit', type: 'drum' } },
      { part: 1, startBar: 1, newTrack: { name: 'Bass', type: 'bass' } },
      { part: 2, startBar: 1, newTrack: { name: 'Keys', type: 'piano' } }
    ]
  }, h.ctx);
  return h.get();
}
