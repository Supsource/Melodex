import { SoundBankLoader, SpessaSynthProcessor, type MIDIController } from 'spessasynth_core';

import { DEFAULT_SOUNDBANK_ID, SOUND_BANKS, soundBankById } from './soundBanks';

/** Same CC numbers as the live worklet host in `soundfontEngine.ts`. */
const BANK_SELECT_MSB = 0;
const BANK_SELECT_LSB = 32;

type LoadBankBytes = (relativePath: string, required: boolean) => Promise<ArrayBuffer | null>;

export const EXPORT_SOUNDFONT_SAMPLE_RATE = 44_100;
export const SPESSA_PROCESS_BLOCK_FRAMES = 128;
export const IMMEDIATE_EVENT_EPSILON_SECONDS = 1 / 1024;
export const MIDI_CHANNEL_COUNT = 16;

export function isExportSynthFallbackAllowed(): boolean {
  return (
    (globalThis as { __MELODEX_EXPORT_ALLOW_SYNTH_FALLBACK?: boolean }).__MELODEX_EXPORT_ALLOW_SYNTH_FALLBACK === true
  );
}

export function formatExportErrorDetail(error: unknown): string {
  if (error instanceof Error) {
    return error.message || error.name || String(error);
  }
  return String(error);
}

export function soundfontExportError(detail: string): Error {
  const text = detail.trim() || 'unknown error';
  return new Error(`Export cannot reproduce playback instruments: ${text}`);
}

export async function awaitSoundfontProcessorReady(processor: {
  processorInitialized: Promise<unknown>;
}): Promise<void> {
  try {
    await processor.processorInitialized;
  } catch (error) {
    const message = formatExportErrorDetail(error);
    throw soundfontExportError(`SoundFont processor failed to initialize (${message}).`);
  }
}

/**
 * Same intra-block rounding as `spessasynth-worklet.js` `renderPendingEvents`.
 */
export function eventOffsetInBlock(
  eventTime: number,
  blockStartTime: number,
  sampleRate: number,
  blockLength: number,
  renderOffset: number
): number {
  const nextEventTime = Math.max(blockStartTime, eventTime);
  return Math.min(
    blockLength,
    Math.max(renderOffset, Math.round((nextEventTime - blockStartTime) * sampleRate))
  );
}

export interface OfflineHostEvent {
  time: number;
  order: number;
  action: () => void;
}

export interface ProcessSplitHost {
  processSplit: (
    outputs: Float32Array[][],
    effectsLeft: Float32Array,
    effectsRight: Float32Array,
    startIndex?: number,
    samples?: number
  ) => void;
}

export function sortOfflineHostEvents(events: OfflineHostEvent[]): OfflineHostEvent[] {
  return [...events].sort((left, right) => {
    if (left.time === right.time) {
      return left.order - right.order;
    }
    return left.time - right.time;
  });
}

/**
 * Copy of the live worklet `renderPendingEvents` loop, parameterized for sampleRate.
 * Mutates `scheduledEvents` by shifting dispatched items.
 */
export function renderPendingEvents(
  host: ProcessSplitHost,
  scheduledEvents: OfflineHostEvent[],
  blockStartTime: number,
  splitOutPairs: Float32Array[][],
  fxL: Float32Array,
  fxR: Float32Array,
  sampleRate: number
): void {
  const leftRef = splitOutPairs[0]?.[0];
  if (!leftRef) {
    return;
  }
  const blockDuration = leftRef.length / sampleRate;
  const blockEndTime = blockStartTime + blockDuration;
  let renderOffset = 0;

  while (scheduledEvents.length > 0 && scheduledEvents[0]!.time <= blockEndTime) {
    const nextOffset = eventOffsetInBlock(
      scheduledEvents[0]!.time,
      blockStartTime,
      sampleRate,
      leftRef.length,
      renderOffset
    );
    const renderCount = nextOffset - renderOffset;

    if (renderCount > 0) {
      host.processSplit(splitOutPairs, fxL, fxR, renderOffset, renderCount);
      renderOffset = nextOffset;
    }

    while (
      scheduledEvents.length > 0 &&
      scheduledEvents[0]!.time <=
        blockStartTime + renderOffset / sampleRate + IMMEDIATE_EVENT_EPSILON_SECONDS
    ) {
      scheduledEvents.shift()!.action();
    }
  }

  if (renderOffset < leftRef.length) {
    host.processSplit(splitOutPairs, fxL, fxR, renderOffset, leftRef.length - renderOffset);
  }
}

export function runOfflineProcessLoop(
  host: ProcessSplitHost,
  events: OfflineHostEvent[],
  totalFrames: number,
  sampleRate: number,
  blockFrames = SPESSA_PROCESS_BLOCK_FRAMES
): Float32Array[][] {
  const queued = sortOfflineHostEvents(events);
  const accumulators: Float32Array[][] = Array.from({ length: MIDI_CHANNEL_COUNT }, () => [
    new Float32Array(totalFrames),
    new Float32Array(totalFrames)
  ]);
  const scratch: Float32Array[][] = Array.from({ length: MIDI_CHANNEL_COUNT }, () => [
    new Float32Array(blockFrames),
    new Float32Array(blockFrames)
  ]);
  const fxL = new Float32Array(blockFrames);
  const fxR = new Float32Array(blockFrames);

  for (let blockStart = 0; blockStart < totalFrames; blockStart += blockFrames) {
    const n = Math.min(blockFrames, totalFrames - blockStart);
    const splitOutPairs: Float32Array[][] = [];
    for (let i = 0; i < MIDI_CHANNEL_COUNT; i++) {
      const pair = scratch[i]!;
      const subL = pair[0]!.subarray(0, n);
      const subR = pair[1]!.subarray(0, n);
      subL.fill(0);
      subR.fill(0);
      splitOutPairs.push([subL, subR]);
    }
    const blockFxL = fxL.subarray(0, n);
    const blockFxR = fxR.subarray(0, n);
    blockFxL.fill(0);
    blockFxR.fill(0);

    const blockStartTime = blockStart / sampleRate;
    renderPendingEvents(host, queued, blockStartTime, splitOutPairs, blockFxL, blockFxR, sampleRate);

    for (let i = 0; i < MIDI_CHANNEL_COUNT; i++) {
      accumulators[i]![0]!.set(splitOutPairs[i]![0]!, blockStart);
      accumulators[i]![1]!.set(splitOutPairs[i]![1]!, blockStart);
    }
  }

  return accumulators;
}

export interface OfflineSoundfontChannelConfig {
  channel: number;
  programNumber: number;
  isPercussion: boolean;
  bankOffset: number;
}

export interface OfflineSoundfontNote {
  channel: number;
  midiNote: number;
  velocity: number;
  attackSeconds: number;
  releaseSeconds: number;
}

export interface SpessaProcessorLike extends ProcessSplitHost {
  processorInitialized: Promise<unknown>;
  midiChannels: Array<{ setDrums: (isDrum: boolean) => void }>;
  soundBankManager: {
    addSoundBank: (font: unknown, id: string, bankOffset?: number) => void;
  };
  controllerChange: (channel: number, controller: MIDIController, value: number) => void;
  programChange: (channel: number, programNumber: number) => void;
  noteOn: (channel: number, midiNote: number, velocity: number) => void;
  noteOff: (channel: number, midiNote: number) => void;
  destroySynthProcessor?: () => void;
}

export interface RenderSoundfontChannelBuffersOptions {
  totalFrames: number;
  sampleRate?: number;
  channels: OfflineSoundfontChannelConfig[];
  notes: OfflineSoundfontNote[];
  createProcessor?: (sampleRate: number) => SpessaProcessorLike;
  loadBankBytes?: LoadBankBytes;
  skipBankLoad?: boolean;
}

function defaultCreateProcessor(sampleRate: number): SpessaProcessorLike {
  return new SpessaSynthProcessor(sampleRate, {
    enableEffects: false,
    enableEventSystem: false,
    initialTime: 0
  }) as unknown as SpessaProcessorLike;
}

function configureOfflineChannel(synth: SpessaProcessorLike, config: OfflineSoundfontChannelConfig): void {
  const midiChannel = synth.midiChannels[config.channel];
  if (!midiChannel) {
    throw soundfontExportError(`Missing MIDI channel ${config.channel}.`);
  }
  midiChannel.setDrums(Boolean(config.isPercussion));
  if (!config.isPercussion) {
    synth.controllerChange(config.channel, BANK_SELECT_MSB as MIDIController, config.bankOffset);
    synth.controllerChange(config.channel, BANK_SELECT_LSB as MIDIController, 0);
    synth.programChange(config.channel, config.programNumber);
  }
}

async function loadOfflineSoundBanks(
  synth: SpessaProcessorLike,
  loadBankBytes: LoadBankBytes
): Promise<Set<string>> {
  const loaded = new Set<string>();
  for (const bank of SOUND_BANKS) {
    const required = bank.id === DEFAULT_SOUNDBANK_ID;
    const soundBankBuffer = await loadBankBytes(bank.relativePath, required);
    if (!soundBankBuffer) {
      continue;
    }
    try {
      const soundBank = SoundBankLoader.fromArrayBuffer(soundBankBuffer);
      synth.soundBankManager.addSoundBank(soundBank, bank.id, bank.bankOffset);
      loaded.add(bank.id);
    } catch (error) {
      if (required) {
        const message = formatExportErrorDetail(error);
        throw soundfontExportError(`Failed to load SoundFont ${bank.id} (${message}).`);
      }
    }
  }
  if (!loaded.has(DEFAULT_SOUNDBANK_ID)) {
    throw soundfontExportError(`Required sound bank ${DEFAULT_SOUNDBANK_ID} failed to load.`);
  }
  return loaded;
}

export async function renderSoundfontChannelBuffers(
  options: RenderSoundfontChannelBuffersOptions
): Promise<Float32Array[][]> {
  const sampleRate = options.sampleRate ?? EXPORT_SOUNDFONT_SAMPLE_RATE;
  const createProcessor = options.createProcessor ?? defaultCreateProcessor;

  let synth: SpessaProcessorLike | undefined;
  try {
    synth = createProcessor(sampleRate);
    await awaitSoundfontProcessorReady(synth);

    if (!options.skipBankLoad) {
      if (!options.loadBankBytes) {
        throw soundfontExportError('SoundFont loader was not provided.');
      }
      await loadOfflineSoundBanks(synth, options.loadBankBytes);
    }

    for (const config of options.channels) {
      configureOfflineChannel(synth, config);
    }

    let order = 0;
    const events: OfflineHostEvent[] = [];
    for (const note of options.notes) {
      const captured = synth;
      events.push({
        time: note.attackSeconds,
        order: order++,
        action: () => captured.noteOn(note.channel, note.midiNote, note.velocity)
      });
      events.push({
        time: note.releaseSeconds,
        order: order++,
        action: () => captured.noteOff(note.channel, note.midiNote)
      });
    }

    return runOfflineProcessLoop(synth, events, options.totalFrames, sampleRate);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Export cannot reproduce playback instruments:')) {
      throw error;
    }
    throw soundfontExportError(formatExportErrorDetail(error));
  } finally {
    try {
      synth?.destroySynthProcessor?.();
    } catch {
      /* processor may already be torn down */
    }
  }
}

export function bankOffsetForId(soundBankId: string): number {
  return soundBankById(soundBankId)?.bankOffset ?? 0;
}
