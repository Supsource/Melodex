import type { Midi } from '@tonejs/midi';

import type { CorpusDocument } from '../../corpus/document/types';
import type { ArrangementRegion } from '../../corpus/timeline/types';
import type { HarmonySpan } from '../../corpus/harmony/types';
import {
  asHarmonySpanId,
  asRegionId,
} from '../../corpus/primitives/ids';
import type { ArrangementRegionKind } from '../../corpus/timeline/types';
import { MusicalRole } from '../../knowledge/roles/types';
import type { KnowledgeRegistry } from '../../knowledge/relationships/graph';
import {
  parsePop909BeatFile,
  parsePop909ChordFile,
  parsePop909KeyFile,
  parsePop909PhraseFile,
} from './annotations';
import { mapPop909ChordSymbol, mapPop909KeySymbol } from './chordMap';
import type { Pop909IndexRow, Pop909SongPaths } from './types';
import { readFileSync, existsSync } from 'node:fs';

function secondsToTicks(midi: Midi, seconds: number): number {
  // @tonejs/midi Header.secondsToTicks is deterministic for a given tempo map
  return Math.max(0, Math.round(midi.header.secondsToTicks(seconds)));
}

function roleForTrackName(name: string): MusicalRole | null {
  const n = name.trim().toUpperCase();
  if (n === 'MELODY' || n.includes('MELODY')) return MusicalRole.Lead;
  if (n === 'BRIDGE' || n.includes('BRIDGE')) return MusicalRole.CounterMelody;
  if (n === 'PIANO' || n.includes('PIANO')) return MusicalRole.Harmony;
  return null;
}

const PHRASE_KIND_MAP: Readonly<Record<string, ArrangementRegionKind>> = {
  intro: 'intro',
  i: 'intro',
  verse: 'verse',
  v: 'verse',
  pre_chorus: 'pre_chorus',
  prechorus: 'pre_chorus',
  chorus: 'chorus',
  c: 'chorus',
  bridge: 'bridge',
  b: 'bridge',
  outro: 'outro',
  o: 'outro',
  breakdown: 'breakdown',
  drop: 'drop',
  fill: 'fill',
  // Research labels often use A/B melodic markers
  melodic: 'other',
  'non-melodic': 'other',
  nonmelodic: 'other',
};

function mapPhraseKind(label: string): ArrangementRegionKind {
  const key = label.trim().toLowerCase().replace(/\s+/g, '_');
  return PHRASE_KIND_MAP[key] ?? 'other';
}

export interface EnrichPop909Options {
  knowledge: KnowledgeRegistry;
  midi: Midi;
  paths: Pop909SongPaths;
  indexRow: Pop909IndexRow;
  /** Prefer MIDI-aligned annotations (default true). */
  preferMidiAnnotations?: boolean;
}

/**
 * Apply POP909 chord / key / beat / phrase annotations onto a CorpusDocument.
 * Remaps MELODY/BRIDGE/PIANO track roles. Preserves unsupported raw data in extensions.
 */
export function enrichPop909Document(
  document: CorpusDocument,
  options: EnrichPop909Options
): CorpusDocument {
  const preferMidi = options.preferMidiAnnotations !== false;
  const { midi, paths, knowledge, indexRow } = options;

  const chordPath =
    (preferMidi ? paths.chordMidiPath : paths.chordAudioPath) ??
    paths.chordMidiPath ??
    paths.chordAudioPath;
  const beatPath =
    (preferMidi ? paths.beatMidiPath : paths.beatAudioPath) ??
    paths.beatMidiPath ??
    paths.beatAudioPath;

  const chordSource = chordPath && existsSync(chordPath) ? chordPath : undefined;
  const beatSource = beatPath && existsSync(beatPath) ? beatPath : undefined;
  const keySource =
    paths.keyAudioPath && existsSync(paths.keyAudioPath)
      ? paths.keyAudioPath
      : undefined;
  const phraseSource =
    paths.phrasePath && existsSync(paths.phrasePath) ? paths.phrasePath : undefined;

  const chordAnns = chordSource
    ? parsePop909ChordFile(readFileSync(chordSource, 'utf8'))
    : [];
  const beatAnns = beatSource
    ? parsePop909BeatFile(readFileSync(beatSource, 'utf8'))
    : [];
  const keyAnns = keySource
    ? parsePop909KeyFile(readFileSync(keySource, 'utf8'))
    : [];
  const phraseAnns = phraseSource
    ? parsePop909PhraseFile(readFileSync(phraseSource, 'utf8'))
    : [];

  const harmonySpans: HarmonySpan[] = [];
  let spanIndex = 0;

  for (const ann of chordAnns) {
    const mapped = mapPop909ChordSymbol(ann.symbol, knowledge);
    const startTick = secondsToTicks(midi, ann.startSeconds);
    const endTick = secondsToTicks(midi, ann.endSeconds);
    const lengthTicks = Math.max(1, endTick - startTick);

    if (mapped.isNoChord) {
      harmonySpans.push({
        id: asHarmonySpanId(`hrm.chord.${spanIndex}`),
        span: { startTick, lengthTicks },
        romanOrFunction: mapped.raw,
      });
      spanIndex += 1;
      continue;
    }

    harmonySpans.push({
      id: asHarmonySpanId(`hrm.chord.${spanIndex}`),
      span: { startTick, lengthTicks },
      ...(mapped.chordId ? { chordId: mapped.chordId } : {}),
      ...(mapped.root !== undefined ? { root: mapped.root } : {}),
      romanOrFunction: mapped.raw,
    });
    spanIndex += 1;
  }

  for (const ann of keyAnns) {
    const mapped = mapPop909KeySymbol(ann.symbol, knowledge);
    const startTick = secondsToTicks(midi, ann.startSeconds);
    const endTick = secondsToTicks(midi, ann.endSeconds);
    const lengthTicks = Math.max(1, endTick - startTick);
    harmonySpans.push({
      id: asHarmonySpanId(`hrm.key.${spanIndex}`),
      span: { startTick, lengthTicks },
      ...(mapped.keyId ? { keyId: mapped.keyId } : {}),
      ...(mapped.scaleId ? { scaleId: mapped.scaleId } : {}),
      ...(mapped.root !== undefined ? { root: mapped.root } : {}),
      romanOrFunction: mapped.raw,
    });
    spanIndex += 1;
  }

  const regions: ArrangementRegion[] = phraseAnns.map((ann, i) => {
    const startTick = secondsToTicks(midi, ann.startSeconds);
    const endTick = secondsToTicks(midi, ann.endSeconds);
    return {
      id: asRegionId(`reg.phrase.${i}`),
      kind: mapPhraseKind(ann.label),
      span: {
        startTick,
        lengthTicks: Math.max(1, endTick - startTick),
      },
      name: ann.label,
    };
  });

  const annotationEndTick = Math.max(
    0,
    ...harmonySpans.map((s) => s.span.startTick + s.span.lengthTicks),
    ...regions.map((r) => r.span.startTick + r.span.lengthTicks)
  );
  const lengthTicks = Math.max(
    document.timeline.lengthTicks ?? 0,
    annotationEndTick,
    1
  );

  const tracks = document.tracks.map((track) => {
    const role = roleForTrackName(track.name);
    if (!role) return track;
    return { ...track, role };
  });

  const unsupportedNotes: string[] = [];
  if (!paths.chordMidiPath && paths.chordAudioPath) {
    unsupportedNotes.push(
      'Only chord_audio.txt present; MIDI-aligned chords preferred when available.'
    );
  }
  unsupportedNotes.push(
    'versions/ intermediate MIDI arrangements are not imported (final {id}.mid only).'
  );

  const extensions = {
    ...(document.extensions ?? {}),
    pop909: {
      songId: paths.songId,
      numBeatsPerMeasure: indexRow.numBeatsPerMeasure,
      numQuaversPerBeat: indexRow.numQuaversPerBeat,
      modifyTimes: indexRow.modifyTimes,
      annotationSources: {
        ...(chordSource ? { chords: chordSource.split(/[/\\]/).pop() } : {}),
        ...(beatSource ? { beats: beatSource.split(/[/\\]/).pop() } : {}),
        ...(keySource ? { key: keySource.split(/[/\\]/).pop() } : {}),
        ...(phraseSource ? { phrase: phraseSource.split(/[/\\]/).pop() } : {}),
      },
      beats: beatAnns.map((b) => ({
        timeSeconds: b.timeSeconds,
        beatFlag: b.beatFlag,
        ...(b.barFlag !== undefined ? { barFlag: b.barFlag } : {}),
      })),
      notes: unsupportedNotes,
    },
  };

  return {
    ...document,
    tracks,
    timeline: {
      ...document.timeline,
      lengthTicks,
      regions: regions.length > 0 ? regions : document.timeline.regions,
    },
    harmony: { spans: harmonySpans },
    extensions,
  };
}
