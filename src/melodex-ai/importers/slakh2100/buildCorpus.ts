import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { Midi } from '@tonejs/midi';

import {
  CORPUS_SCHEMA_VERSION,
  asAssetId,
  asClipId,
  asCorpusDocumentId,
  asControlEventId,
  asNoteEventId,
  asTrackId,
  type ControlEvent,
  type CorpusClip,
  type CorpusDocument,
  type CorpusTrack,
  type MeterSpan,
  type NoteEvent,
  type TempoSpan,
} from '../../corpus';
import type { CorpusMetadata } from '../../corpus/metadata/types';
import type { DatasetProvenance } from '../../corpus/metadata/provenance';
import {
  KNOWLEDGE_SCHEMA_VERSION,
  type KnowledgeRegistry,
} from '../../knowledge';
import { resolveTimeSignatureId } from '../shared/knowledgeResolve';
import {
  resolveSlakhInstrumentId,
  roleForSlakhStem,
  slakhTrackDisplayName,
} from './instruments';
import type {
  SlakhProjectPaths,
  SlakhStemMeta,
  SlakhTrackMetadata,
} from './types';

function velocityToMidi(normalized: number): number {
  const v = Math.round(Math.max(0, Math.min(1, normalized)) * 127);
  return v === 0 ? 1 : v;
}

function ticks(n: number): number {
  return Math.max(0, Math.round(n));
}

function relativeUri(projectDir: string, absolutePath: string): string {
  const prefix = projectDir.replace(/\\/g, '/');
  const abs = absolutePath.replace(/\\/g, '/');
  if (abs.startsWith(prefix)) {
    return abs.slice(prefix.length).replace(/^\//, '');
  }
  return abs.split(/[/\\]/).slice(-2).join('/');
}

export interface BuildSlakhCorpusOptions {
  knowledge: KnowledgeRegistry;
  paths: SlakhProjectPaths;
  metadata: SlakhTrackMetadata;
  documentId: string;
  corpusMetadata: CorpusMetadata;
  provenance: DatasetProvenance;
}

/**
 * Build a multi-track CorpusDocument from Slakh per-stem MIDI + metadata.
 * Stem audio is referenced only (no decode / no generation).
 */
export function buildSlakhCorpusDocument(
  options: BuildSlakhCorpusOptions
): CorpusDocument {
  const { knowledge, paths, metadata } = options;

  // Timeline from all_src.mid when present (shared tempo/meter), else first stem MIDI
  const timelineMidi = loadTimelineMidi(paths, metadata);
  const ppq = timelineMidi.header.ppq;

  const tempoSpans: TempoSpan[] = timelineMidi.header.tempos.map((t) => ({
    startTick: ticks(t.ticks),
    bpm: t.bpm,
  }));
  const defaultBpm =
    tempoSpans.find((s) => s.startTick === 0)?.bpm ??
    tempoSpans[0]?.bpm ??
    120;
  if (tempoSpans.length === 0 || !tempoSpans.some((s) => s.startTick === 0)) {
    tempoSpans.unshift({ startTick: 0, bpm: defaultBpm });
  }

  const meterSpans: MeterSpan[] = timelineMidi.header.timeSignatures.map((ts) => {
    const numerator = ts.timeSignature[0] ?? 4;
    const denominator = ts.timeSignature[1] ?? 4;
    return {
      startTick: ticks(ts.ticks),
      timeSignatureId: resolveTimeSignatureId(knowledge, numerator, denominator),
      numerator,
      denominator,
    };
  });

  const tracks: CorpusTrack[] = [];
  const clips: CorpusClip[] = [];
  const stemRecords: Record<string, unknown>[] = [];
  let trackOrder = 0;
  let maxTick = ticks(timelineMidi.durationTicks);

  const importableStems = metadata.stems.filter((s) => s.midiSaved);

  for (const stem of importableStems) {
    const midiPath = join(paths.midiDir, `${stem.stemId}.mid`);
    if (!existsSync(midiPath)) {
      stemRecords.push({
        stemId: stem.stemId,
        skipped: true,
        reason: 'midi_file_missing',
        ...stemMetaRecord(stem, paths),
      });
      continue;
    }

    const stemMidi = new Midi(readFileSync(midiPath));
    const instrumentId = resolveSlakhInstrumentId(knowledge, {
      programNum: stem.programNum,
      isDrum: stem.isDrum,
    });
    const role = roleForSlakhStem(knowledge, {
      instClass: stem.instClass,
      midiProgramName: stem.midiProgramName,
      isDrum: stem.isDrum,
      instrumentId,
    });

    const trackId = asTrackId(`trk.${stem.stemId.toLowerCase()}`);
    const displayName = slakhTrackDisplayName(stem);

    tracks.push({
      id: trackId,
      name: displayName,
      role,
      instrumentId,
      order: trackOrder,
      description: `${stem.stemId} · ${stem.instClass} · program ${stem.programNum}`,
    });

    const { notes, controls, lengthTicks } = extractStemEvents(
      stemMidi,
      stem.stemId,
      trackOrder
    );
    maxTick = Math.max(maxTick, lengthTicks);

    const stemAudioPath = findStemAudioPath(paths.stemsDir, stem.stemId);
    const content =
      notes.length === 0
        ? ({ kind: 'empty' as const })
        : {
            kind: 'midi' as const,
            notes,
            ...(controls.length > 0 ? { controls } : {}),
          };

    clips.push({
      id: asClipId(`clp.${stem.stemId.toLowerCase()}`),
      trackId,
      startTick: 0,
      lengthTicks: Math.max(1, lengthTicks),
      kind: content.kind,
      content,
      name: displayName,
    });

    stemRecords.push({
      stemId: stem.stemId,
      trackId: String(trackId),
      skipped: false,
      ...stemMetaRecord(stem, paths),
      ...(stemAudioPath
        ? {
            audioUri: relativeUri(paths.projectDir, stemAudioPath),
            audioAsset: {
              id: asAssetId(`asset.slakh.${paths.trackId}.${stem.stemId}`),
              uri: relativeUri(paths.projectDir, stemAudioPath),
              mimeType: stemAudioPath.endsWith('.wav')
                ? 'audio/wav'
                : 'audio/flac',
            },
          }
        : {}),
      midiUri: relativeUri(paths.projectDir, midiPath),
    });

    trackOrder += 1;
  }

  // Stems without saved MIDI — metadata only
  for (const stem of metadata.stems.filter((s) => !s.midiSaved)) {
    stemRecords.push({
      stemId: stem.stemId,
      skipped: true,
      reason: 'midi_not_saved',
      ...stemMetaRecord(stem, paths),
    });
  }

  if (tracks.length === 0) {
    throw new Error(
      `Slakh project ${paths.trackId} has no importable MIDI stems`
    );
  }

  const lengthTicks = Math.max(1, maxTick);
  const barInfo = deriveBarInfo(meterSpans, lengthTicks, ppq);

  // Key from timeline MIDI when present (Slakh metadata has no key field)
  const keyHints = timelineMidi.header.keySignatures?.map((k) => ({
    ticks: ticks(k.ticks),
    key: k.key,
    scale: k.scale,
  }));

  return {
    schema: {
      corpusSchemaVersion: CORPUS_SCHEMA_VERSION,
      knowledgeSchemaVersion: KNOWLEDGE_SCHEMA_VERSION,
    },
    id: asCorpusDocumentId(options.documentId),
    metadata: options.corpusMetadata,
    provenance: options.provenance,
    timeline: {
      ppq,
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
    extensions: {
      slakh2100: {
        trackId: paths.trackId,
        uuid: metadata.uuid,
        split: paths.split,
        lmdMidiDir: metadata.lmdMidiDir,
        normalizationFactor: metadata.normalizationFactor,
        normalized: metadata.normalized,
        overallGain: metadata.overallGain,
        targetPeak: metadata.targetPeak,
        ...(paths.mixPath
          ? { mixUri: relativeUri(paths.projectDir, paths.mixPath) }
          : {}),
        bars: barInfo,
        ...(keyHints && keyHints.length > 0 ? { keySignatures: keyHints } : {}),
        stems: stemRecords,
        notes: [
          'Stem audio is metadata-only (uri references); audio bytes are not imported.',
          'Per-stem MIDI (MIDI/SXX.mid) is authoritative for notes; all_src.mid used for shared tempo/meter when present.',
        ],
        ...(metadata.extra ? { metadataExtra: metadata.extra } : {}),
      },
    },
  };
}

type SlakhPathsLike = Pick<
  SlakhProjectPaths,
  'allSrcMidiPath' | 'midiDir' | 'trackId'
>;

function loadTimelineMidi(
  paths: SlakhPathsLike,
  metadata: SlakhTrackMetadata
): Midi {
  if (paths.allSrcMidiPath && existsSync(paths.allSrcMidiPath)) {
    return new Midi(readFileSync(paths.allSrcMidiPath));
  }
  for (const stem of metadata.stems) {
    if (!stem.midiSaved) continue;
    const p = join(paths.midiDir, `${stem.stemId}.mid`);
    if (existsSync(p)) return new Midi(readFileSync(p));
  }
  throw new Error(`No MIDI available for timeline in ${paths.trackId}`);
}

function extractStemEvents(
  midi: Midi,
  stemId: string,
  trackOrder: number
): { notes: NoteEvent[]; controls: ControlEvent[]; lengthTicks: number } {
  const notes: NoteEvent[] = [];
  const controls: ControlEvent[] = [];
  let noteIndex = 0;
  let controlIndex = 0;
  let lengthTicks = ticks(midi.durationTicks);

  for (const midiTrack of midi.tracks) {
    const channel = midiTrack.channel;
    for (const n of midiTrack.notes) {
      notes.push({
        id: asNoteEventId(`nte.${stemId}.${noteIndex}`),
        startTick: ticks(n.ticks),
        durationTicks: Math.max(1, ticks(n.durationTicks)),
        pitch: n.midi,
        velocity: velocityToMidi(n.velocity),
        channel,
      });
      lengthTicks = Math.max(
        lengthTicks,
        ticks(n.ticks) + Math.max(1, ticks(n.durationTicks))
      );
      noteIndex += 1;
    }

    for (const [ccKey, events] of Object.entries(midiTrack.controlChanges)) {
      if (!/^\d+$/.test(ccKey) || !Array.isArray(events)) continue;
      for (const ev of events) {
        const raw = typeof ev.value === 'number' ? ev.value : 0;
        const value = raw <= 1 ? raw * 127 : raw;
        controls.push({
          id: asControlEventId(`cc.${stemId}.${controlIndex}`),
          startTick: ticks(ev.ticks),
          controller: Number(ccKey),
          value,
          channel,
        });
        controlIndex += 1;
      }
    }
  }

  void trackOrder;
  return { notes, controls, lengthTicks };
}

function findStemAudioPath(stemsDir: string, stemId: string): string | undefined {
  for (const ext of ['.flac', '.wav']) {
    const p = join(stemsDir, `${stemId}${ext}`);
    if (existsSync(p)) return p;
  }
  return undefined;
}

function stemMetaRecord(
  stem: SlakhStemMeta,
  paths: SlakhProjectPaths
): Record<string, unknown> {
  return {
    instClass: stem.instClass,
    midiProgramName: stem.midiProgramName,
    programNum: stem.programNum,
    isDrum: stem.isDrum,
    audioRendered: stem.audioRendered,
    midiSaved: stem.midiSaved,
    ...(stem.pluginName ? { pluginName: stem.pluginName } : {}),
    ...(stem.integratedLoudness !== undefined
      ? { integratedLoudness: stem.integratedLoudness }
      : {}),
    projectRelativeStemsDir: relativeUri(paths.projectDir, paths.stemsDir),
  };
}

/**
 * Derive bar count from meter + length (no first-class bar list in schema).
 */
function deriveBarInfo(
  meterSpans: readonly MeterSpan[],
  lengthTicks: number,
  ppq: number
): { estimatedBarCount: number; ppq: number; ticksPerBarAtStart: number } {
  const num = meterSpans[0]?.numerator ?? 4;
  const den = meterSpans[0]?.denominator ?? 4;
  const ticksPerBar = Math.round(ppq * (4 / den) * num);
  const estimatedBarCount =
    ticksPerBar > 0 ? Math.max(1, Math.ceil(lengthTicks / ticksPerBar)) : 1;
  return { estimatedBarCount, ppq, ticksPerBarAtStart: ticksPerBar };
}
