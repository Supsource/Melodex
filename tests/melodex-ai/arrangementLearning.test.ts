import { describe, expect, it } from 'vitest';

import { buildProductionPlanFromCreateSong } from '../../src/melodex-ai/production-plan';
import { computeArrangementMetricsFromCorpus } from '../../src/melodex-ai/arrangement-metrics';
import { createCorpusTokenizer } from '../../src/melodex-ai/tokenizer';
import {
  CORPUS_SCHEMA_VERSION,
  asClipId,
  asCorpusDocumentId,
  asHarmonySpanId,
  asNoteEventId,
  asRegionId,
  asTrackId,
  type CorpusDocument,
} from '../../src/melodex-ai/corpus';
import {
  KNOWLEDGE_SCHEMA_VERSION,
  MusicalRole,
  asGenreId,
  asInstrumentId,
  asMoodId,
  asTimeSignatureId,
} from '../../src/melodex-ai/knowledge';
import type { MusicAction } from '../../src/common/types';

function arrangementDoc(): CorpusDocument {
  const tDrums = asTrackId('trk.drums');
  const tBass = asTrackId('trk.bass');
  const regIntro = asRegionId('reg.intro');
  const regVerse = asRegionId('reg.verse');
  return {
    schema: {
      corpusSchemaVersion: CORPUS_SCHEMA_VERSION,
      knowledgeSchemaVersion: KNOWLEDGE_SCHEMA_VERSION,
    },
    id: asCorpusDocumentId('doc.arr.1'),
    metadata: {
      title: 'Arrangement Fixture',
      genreIds: [asGenreId('genre.lofi')],
      moodIds: [asMoodId('mood.chill')],
      tags: ['arrangement'],
    },
    provenance: {
      source: 'test',
      license: { spdxOrLabel: 'CC0-1.0' },
    },
    timeline: {
      ppq: 480,
      defaultBpm: 85,
      tempoSpans: [{ startTick: 0, bpm: 85 }],
      meterSpans: [
        {
          startTick: 0,
          timeSignatureId: asTimeSignatureId('time_signature.4_4'),
          numerator: 4,
          denominator: 4,
        },
      ],
      regions: [
        {
          id: regIntro,
          kind: 'intro',
          span: { startTick: 0, lengthTicks: 1920 },
          name: 'intro',
        },
        {
          id: regVerse,
          kind: 'verse',
          span: { startTick: 1920, lengthTicks: 1920 },
          name: 'verse',
        },
      ],
      lengthTicks: 3840,
    },
    tracks: [
      {
        id: tDrums,
        name: 'Drums',
        role: MusicalRole.Drums,
        instrumentId: asInstrumentId('instrument.percussion.kit'),
        order: 0,
      },
      {
        id: tBass,
        name: 'Bass',
        role: MusicalRole.Bass,
        instrumentId: asInstrumentId('instrument.bass.electric_finger'),
        order: 1,
      },
    ],
    clips: [
      {
        id: asClipId('clp.drums.0'),
        trackId: tDrums,
        startTick: 0,
        lengthTicks: 1920,
        kind: 'midi',
        regionId: regIntro,
        content: {
          kind: 'midi',
          notes: [
            {
              id: asNoteEventId('n1'),
              startTick: 0,
              durationTicks: 240,
              pitch: 36,
              velocity: 90,
            },
          ],
        },
      },
      {
        id: asClipId('clp.drums.gap'),
        trackId: tDrums,
        startTick: 1920,
        lengthTicks: 480,
        kind: 'empty',
        regionId: regVerse,
        content: { kind: 'empty' },
      },
      {
        id: asClipId('clp.drums.1'),
        trackId: tDrums,
        startTick: 2400,
        lengthTicks: 1440,
        kind: 'midi',
        regionId: regVerse,
        content: {
          kind: 'midi',
          notes: [
            {
              id: asNoteEventId('n2'),
              startTick: 0,
              durationTicks: 240,
              pitch: 36,
              velocity: 80,
            },
          ],
        },
      },
      {
        id: asClipId('clp.bass.silent'),
        trackId: tBass,
        startTick: 0,
        lengthTicks: 960,
        kind: 'empty',
        regionId: regIntro,
        content: { kind: 'empty' },
      },
      {
        id: asClipId('clp.bass.1'),
        trackId: tBass,
        startTick: 1920,
        lengthTicks: 1920,
        kind: 'midi',
        regionId: regVerse,
        content: {
          kind: 'midi',
          notes: [
            {
              id: asNoteEventId('n3'),
              startTick: 0,
              durationTicks: 480,
              pitch: 40,
              velocity: 70,
            },
          ],
        },
      },
    ],
    harmony: {
      spans: [
        {
          id: asHarmonySpanId('hrm.0'),
          span: { startTick: 0, lengthTicks: 3840 },
          root: 9,
          romanOrFunction: 'Am',
        },
      ],
    },
    automation: [],
    relationships: [],
  };
}

describe('Milestone 16 arrangement learning', () => {
  it('scores multi-clip arrangement with silence and regions', () => {
    const metrics = computeArrangementMetricsFromCorpus(arrangementDoc());
    expect(metrics.trackCount).toBe(2);
    expect(metrics.clipCount).toBe(5);
    expect(metrics.arrangementScore).toBeGreaterThan(40);
    expect(metrics.transitionScore).toBeGreaterThan(40);
    expect(metrics.activeBarsPerTrack.some((t) => t.silenceGapCount > 0)).toBe(
      true,
    );
  });

  it('encodes TrackSilence + ClipRegionId without flattening', () => {
    const tok = createCorpusTokenizer();
    const result = tok.tokenize(arrangementDoc());
    const types = result.tokens.map((t) => t.type);
    expect(types).toContain('TRACK_SILENCE');
    expect(types).toContain('CLIP_REGION_ID');
    expect(types).toContain('SECTION_START');
    // Round-trip keeps region links
    const decoded = tok.detokenize(result.tokens);
    expect(decoded.document.clips.some((c) => c.regionId)).toBe(true);
    expect(
      decoded.document.clips.filter((c) => c.content.kind === 'empty').length,
    ).toBeGreaterThan(0);
  });

  it('defaults lofi ProductionPlan to drums/bass/rhodes/pads without lead', () => {
    const action: MusicAction = {
      type: 'create_song',
      parameters: {
        genre: 'lofi',
        mood: 'chill',
        bpm: 85,
      },
    };
    const plan = buildProductionPlanFromCreateSong(
      action,
      'chill lofi beat with jazzy chords',
    );
    const types = plan.tracks.map((t) => t.type);
    expect(types).toEqual(expect.arrayContaining(['drums', 'bass', 'chords', 'pads']));
    expect(types).not.toContain('melody');
    expect(types).not.toContain('lead');
    expect(plan.tracks.find((t) => t.type === 'chords')?.instrumentHint).toMatch(
      /feltPiano|rhodes|piano_neo|guitar_muted|guitar_jazz|detunedPiano|hiphopKeys/i,
    );
  });

  it('adds lead for lofi only when prompt asks', () => {
    const action: MusicAction = {
      type: 'create_song',
      parameters: {
        genre: 'lofi',
        mood: 'chill',
        bpm: 85,
      },
    };
    const plan = buildProductionPlanFromCreateSong(
      action,
      'lofi beat with a soft flute lead melody',
    );
    expect(plan.tracks.some((t) => t.type === 'melody')).toBe(true);
  });

  it('strips planner melody from lofi and ensures pads', () => {
    const action: MusicAction = {
      type: 'create_song',
      parameters: {
        musicPlan: {
          tempo: 85,
          key: 'A minor',
          genre: 'lofi',
          mood: 'chill',
          structure: [{ section: 'verse', bars: 8 }],
          harmony: { progression: ['Am'], rhythmPattern: 'laid-back' },
          tracks: [
            { type: 'drums' },
            { type: 'bass' },
            { type: 'chords' },
            { type: 'melody' },
          ],
        },
      },
    };
    const plan = buildProductionPlanFromCreateSong(action, 'chill lofi beat');
    expect(plan.tracks.some((t) => t.type === 'melody')).toBe(false);
    expect(plan.tracks.some((t) => t.type === 'pads')).toBe(true);
  });
});
