import {
  MidiGenerationCapabilityError,
  MidiGenerationUnavailableError,
  MidiValidationError
} from '../types';
import type {
  MidiGenerationCapabilities,
  MidiGenerationProvider,
  MidiGenerationRequest,
  MidiGenerationResult,
  SidecarTransport
} from '../types';
import { formatTimeSignature, sidecarTracksToParts, ticksPerBar } from '../midiValidate';

/**
 * REMI tokens budgeted per requested bar. A compute bound, not a musical rule. Measured on real output the cost
 * varies ~4x: a dense multi-instrument bar is ~330 tokens, a slow sparse one ~90 (the model's positional limit is
 * ~2000). The budget is always spent in full and notes are then trimmed to the bar window; if that leaves fewer
 * bars than requested the result says so and the agent can retry with a larger `maxTokens`.
 */
const TOKENS_PER_BAR = 200;
const MIN_TOKENS = 256;
const MAX_TOKENS = 2000;

/**
 * Text2MIDI (AMAAI-Lab) behind the provider boundary: text -> MIDI.
 * The published checkpoint is conditioned on the caption text ONLY. It does not read existing MIDI,
 * so only `create` is supported; other modes are refused rather than faked.
 */
export class Text2MidiProvider implements MidiGenerationProvider {
  readonly id = 'text2midi';
  readonly capabilities: MidiGenerationCapabilities = {
    modes: ['create'],
    conditionsOnMidi: false,
    conditionsOnProject: false
  };

  constructor(private readonly transport: SidecarTransport) {}

  /**
   * Caption = the agent's own words, joined verbatim, plus the project's structured facts and the names of
   * the tracks that already exist. Nothing here interprets or maps musical words.
   */
  buildCaption(request: MidiGenerationRequest): string {
    const d = request.details ?? {};
    const sentences: string[] = [request.prompt.trim()];
    const parts = (d.parts ?? []).filter((p) => p.name.trim());
    if (parts.length > 0) {
      sentences.push(
        `The piece has ${parts.length === 1 ? 'one part' : `${parts.length} parts played together as one musical idea`}: ` +
          parts.map((p) => (p.role?.trim() ? `${p.name.trim()} (${p.role.trim()})` : p.name.trim())).join(', ') + '.'
      );
    }
    if (d.style?.trim()) sentences.push(`Style: ${d.style.trim()}.`);
    if (d.mood?.trim()) sentences.push(`Mood: ${d.mood.trim()}.`);
    if (d.rhythm?.trim()) sentences.push(`Rhythm: ${d.rhythm.trim()}.`);
    if (d.harmony?.trim()) sentences.push(`Harmony: ${d.harmony.trim()}.`);
    if (d.section?.trim()) sentences.push(`This is ${d.section.trim()}.`);
    if (d.relationships?.trim()) sentences.push(d.relationships.trim());
    const others = request.context?.referenceTracks?.map((t) => t.name).filter(Boolean) ?? [];
    if (others.length > 0) sentences.push(`It sits alongside existing tracks: ${others.join(', ')}.`);
    const facts: string[] = [];
    if (request.key) facts.push(`Key: ${request.key}.`);
    facts.push(`Time signature: ${request.timeSignature}.`);
    facts.push(`Tempo: ${Math.round(request.tempo)} BPM.`);
    facts.push(`Length: ${request.bars} bars.`);
    return [...sentences, ...facts].join(' ');
  }

  async generate(request: MidiGenerationRequest): Promise<MidiGenerationResult> {
    if (!this.capabilities.modes.includes(request.mode)) {
      throw new MidiGenerationCapabilityError(
        `Text2MIDI cannot do mode "${request.mode}": it only reads a text caption and never sees existing MIDI, so it cannot ${request.mode} existing notes. ` +
          `Use mode "create" to generate a fresh phrase from a caption, or edit existing notes with transform_midi / write_midi.`
      );
    }
    if (!request.prompt.trim()) throw new MidiValidationError('generate_midi needs a non-empty prompt.');
    if (!Number.isFinite(request.bars) || request.bars < 1) throw new MidiValidationError('bars must be >= 1.');
    const tokenBudget = Math.max(MIN_TOKENS, Math.min(MAX_TOKENS, Math.round(request.maxTokens ?? request.bars * TOKENS_PER_BAR)));
    const caption = this.buildCaption(request);
    let res;
    try {
      res = await this.transport({ caption, maxLen: tokenBudget, temperature: request.temperature ?? 1, seed: request.seed ?? null });
    } catch (err) {
      throw new MidiGenerationUnavailableError(err instanceof Error ? err.message : String(err));
    }
    if (!res.ok) throw new MidiGenerationUnavailableError(res.error);

    const barTicks = ticksPerBar(request.timeSignature);
    const windowTicks = request.bars * barTicks;
    const { parts, droppedOutside, generatedTicks } = sidecarTracksToParts(res.midi, windowTicks, barTicks);
    if (parts.length === 0) {
      throw new MidiValidationError(
        `Text2MIDI produced no notes inside the requested ${request.bars} bar(s) (${droppedOutside} note(s) fell outside). Try again or ask for a different length.`
      );
    }
    const notes = parts.flatMap((p) => p.notes);
    const lastTick = Math.max(...notes.map((n) => n.startTick + n.durationTicks));
    const actualBars = Math.min(request.bars, Math.max(1, Math.ceil(lastTick / barTicks)));
    const generatedBars = Math.max(1, Math.ceil(generatedTicks / barTicks));
    const generatedTempo = res.midi.tempos[0]?.bpm;
    const generatedSig = formatTimeSignature(res.midi.timeSignatures[0]) ?? undefined;

    const warnings: string[] = [];
    if (generatedSig && generatedSig !== request.timeSignature) {
      warnings.push(`Model wrote ${generatedSig}; project is ${request.timeSignature}. Bar lines follow the project, so phrasing may not line up.`);
    }
    if (generatedTempo !== undefined && Math.abs(generatedTempo - request.tempo) > 1) {
      warnings.push(`Model wrote ${Math.round(generatedTempo)} BPM; requested ${Math.round(request.tempo)}. The project tempo controls playback and note positions are kept in beats, so the feel may be faster/slower than the model intended.`);
    }
    if (actualBars < request.bars) {
      warnings.push(`Notes cover ${actualBars} of the requested ${request.bars} bars.`);
    }
    if (droppedOutside > 0) warnings.push(`${droppedOutside} note(s) started after bar ${request.bars} and were dropped.`);

    return {
      notes,
      parts,
      tempo: request.tempo,
      timeSignature: request.timeSignature,
      source: 'text2midi',
      device: res.device,
      elapsedMs: res.elapsedMs,
      midiBase64: res.midi.midiBase64,
      warnings,
      generation: {
        requestedBars: request.bars,
        actualBars,
        generatedBars,
        requestedTempo: request.tempo,
        generatedTempo,
        requestedTimeSignature: request.timeSignature,
        generatedTimeSignature: generatedSig,
        tokenBudget,
        seed: request.seed,
        caption
      }
    };
  }
}
