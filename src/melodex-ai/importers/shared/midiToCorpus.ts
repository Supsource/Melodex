import { Midi } from '@tonejs/midi';

import {
  CORPUS_SCHEMA_VERSION,
  asClipId,
  asCorpusDocumentId,
  asControlEventId,
  asNoteEventId,
  asTrackId,
  type CorpusDocument,
  type CorpusTrack,
  type CorpusClip,
  type NoteEvent,
  type ControlEvent,
  type TempoSpan,
  type MeterSpan,
} from '../../corpus';
import { KNOWLEDGE_SCHEMA_VERSION, type KnowledgeRegistry } from '../../knowledge';
import type { DatasetProvenance } from '../../corpus/metadata/provenance';
import type { CorpusMetadata } from '../../corpus/metadata/types';
import {
  defaultRoleForInstrument,
  resolveInstrumentId,
  resolveTimeSignatureId,
  KNOWN_PIANO_GRAND_ID,
} from './knowledgeResolve';

export interface MidiToCorpusOptions {
  knowledge: KnowledgeRegistry;
  /** Stable document id (branded string value). */
  documentId: string;
  metadata: CorpusMetadata;
  provenance: DatasetProvenance;
  /** Prefer this instrument when GM program is missing from the catalog. */
  fallbackInstrumentId?: typeof KNOWN_PIANO_GRAND_ID;
  /** Skip MIDI tracks with zero notes (default true). */
  skipEmptyTracks?: boolean;
}

function velocityToMidi(normalized: number): number {
  const v = Math.round(Math.max(0, Math.min(1, normalized)) * 127);
  return v === 0 ? 1 : v;
}

function ticks(n: number): number {
  return Math.max(0, Math.round(n));
}

/**
 * Convert a Tone.js {@link Midi} instance into a Melodex {@link CorpusDocument}.
 *
 * Shared by all MIDI-file dataset importers (MAESTRO, Lakh, GiantMIDI, …).
 * Does not validate or normalize—callers run those runtimes next.
 */
export function midiToCorpusDocument(
  midi: Midi,
  options: MidiToCorpusOptions
): CorpusDocument {
  const skipEmpty = options.skipEmptyTracks !== false;
  const fallback =
    options.fallbackInstrumentId ?? KNOWN_PIANO_GRAND_ID;

  const tempoSpans: TempoSpan[] = midi.header.tempos.map((t) => {
    const span: TempoSpan = {
      startTick: ticks(t.ticks),
      bpm: t.bpm,
    };
    return span;
  });

  const meterSpans: MeterSpan[] = midi.header.timeSignatures.map((ts) => {
    const numerator = ts.timeSignature[0] ?? 4;
    const denominator = ts.timeSignature[1] ?? 4;
    const span: MeterSpan = {
      startTick: ticks(ts.ticks),
      timeSignatureId: resolveTimeSignatureId(
        options.knowledge,
        numerator,
        denominator
      ),
      numerator,
      denominator,
    };
    return span;
  });

  const defaultBpm =
    tempoSpans.find((s) => s.startTick === 0)?.bpm ??
    tempoSpans[0]?.bpm ??
    120;

  if (tempoSpans.length === 0 || !tempoSpans.some((s) => s.startTick === 0)) {
    tempoSpans.unshift({ startTick: 0, bpm: defaultBpm });
  }

  const tracks: CorpusTrack[] = [];
  const clips: CorpusClip[] = [];
  let trackOrder = 0;

  midi.tracks.forEach((midiTrack, trackIndex) => {
    if (skipEmpty && midiTrack.notes.length === 0) {
      return;
    }

    const isPercussion = midiTrack.instrument.percussion || midiTrack.channel === 9;
    const instrumentId = resolveInstrumentId(options.knowledge, {
      midiProgram: midiTrack.instrument.number,
      isPercussion,
      ...(!isPercussion ? { fallbackInstrumentId: fallback } : {}),
    });

    const trackId = asTrackId(`trk.${trackIndex}`);
    const role = defaultRoleForInstrument(options.knowledge, instrumentId);

    tracks.push({
      id: trackId,
      name: midiTrack.name || `Track ${trackIndex + 1}`,
      role,
      instrumentId,
      order: trackOrder,
    });
    trackOrder += 1;

    const noteEvents: NoteEvent[] = midiTrack.notes.map((n, ni) => ({
      id: asNoteEventId(`nte.${trackIndex}.${ni}`),
      startTick: ticks(n.ticks),
      durationTicks: Math.max(1, ticks(n.durationTicks)),
      pitch: n.midi,
      velocity: velocityToMidi(n.velocity),
      channel: midiTrack.channel,
    }));

    const controls: ControlEvent[] = [];
    let controlIndex = 0;
    for (const [ccKey, events] of Object.entries(midiTrack.controlChanges)) {
      if (!/^\d+$/.test(ccKey) || !Array.isArray(events)) continue;
      for (const ev of events) {
        const raw = typeof ev.value === 'number' ? ev.value : 0;
        const value = raw <= 1 ? raw * 127 : raw;
        controls.push({
          id: asControlEventId(`cc.${trackIndex}.${controlIndex}`),
          startTick: ticks(ev.ticks),
          controller: Number(ccKey),
          value,
          channel: midiTrack.channel,
        });
        controlIndex += 1;
      }
    }

    const lengthTicks = Math.max(
      ticks(midi.durationTicks),
      noteEvents.reduce((m, n) => Math.max(m, n.startTick + n.durationTicks), 0),
      1
    );

    const content =
      noteEvents.length === 0
        ? ({ kind: 'empty' as const })
        : {
            kind: 'midi' as const,
            notes: noteEvents,
            ...(controls.length > 0 ? { controls } : {}),
          };

    clips.push({
      id: asClipId(`clp.${trackIndex}`),
      trackId,
      startTick: 0,
      lengthTicks,
      kind: content.kind,
      content,
      ...(midiTrack.name ? { name: midiTrack.name } : {}),
    });
  });

  // Ensure at least one empty track if MIDI had no note tracks
  if (tracks.length === 0) {
    const instrumentId = resolveInstrumentId(options.knowledge, {
      midiProgram: 0,
      isPercussion: false,
      fallbackInstrumentId: fallback,
    });
    const trackId = asTrackId('trk.0');
    tracks.push({
      id: trackId,
      name: 'Empty',
      role: defaultRoleForInstrument(options.knowledge, instrumentId),
      instrumentId,
      order: 0,
    });
    clips.push({
      id: asClipId('clp.0'),
      trackId,
      startTick: 0,
      lengthTicks: Math.max(1, ticks(midi.durationTicks)),
      kind: 'empty',
      content: { kind: 'empty' },
    });
  }

  const lengthTicks = Math.max(
    ticks(midi.durationTicks),
    ...clips.map((c) => c.startTick + c.lengthTicks),
    1
  );

  return {
    schema: {
      corpusSchemaVersion: CORPUS_SCHEMA_VERSION,
      knowledgeSchemaVersion: KNOWLEDGE_SCHEMA_VERSION,
    },
    id: asCorpusDocumentId(options.documentId),
    metadata: options.metadata,
    provenance: options.provenance,
    timeline: {
      ppq: midi.header.ppq,
      defaultBpm,
      tempoSpans,
      meterSpans,
      regions: [],
      lengthTicks,
    },
    tracks,
    clips,
    harmony: { spans: [] },
    automation: [],
    relationships: [],
  };
}

/**
 * Parse MIDI bytes with @tonejs/midi and convert to a CorpusDocument.
 */
export function parseMidiBytesToCorpus(
  bytes: ArrayBuffer | Uint8Array,
  options: MidiToCorpusOptions
): CorpusDocument {
  const midi = new Midi(bytes);
  return midiToCorpusDocument(midi, options);
}
