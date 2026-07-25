import { describe, expect, it } from 'vitest';

import {
  CORPUS_SCHEMA_VERSION,
  asClipId,
  asCorpusDocumentId,
  asNoteEventId,
  asTrackId,
  type CorpusDocument,
} from '../../src/melodex-ai/corpus';
import {
  KNOWLEDGE_SCHEMA_VERSION,
  MusicalRole,
  asInstrumentId,
  asTechniqueId,
  createKnowledgeRuntime,
} from '../../src/melodex-ai/knowledge';
import {
  ValidationErrorCode,
  createCorpusValidator,
} from '../../src/melodex-ai/validation';

function baseDoc(overrides?: Partial<CorpusDocument>): CorpusDocument {
  const trackId = asTrackId('trk.1');
  const clipId = asClipId('clp.1');
  const doc: CorpusDocument = {
    schema: {
      corpusSchemaVersion: CORPUS_SCHEMA_VERSION,
      knowledgeSchemaVersion: KNOWLEDGE_SCHEMA_VERSION,
    },
    id: asCorpusDocumentId('doc.test'),
    metadata: { title: 'Test Piece' },
    provenance: { source: 'test.synthetic' },
    timeline: {
      ppq: 480,
      defaultBpm: 120,
      tempoSpans: [{ startTick: 0, bpm: 120 }],
      meterSpans: [],
      regions: [],
      lengthTicks: 1920,
    },
    tracks: [
      {
        id: trackId,
        name: 'Piano',
        role: MusicalRole.Lead,
        instrumentId: asInstrumentId('instrument.piano.grand'),
        order: 0,
      },
    ],
    clips: [
      {
        id: clipId,
        trackId,
        startTick: 0,
        lengthTicks: 1920,
        kind: 'midi',
        content: {
          kind: 'midi',
          notes: [
            {
              id: asNoteEventId('nte.1'),
              startTick: 0,
              durationTicks: 480,
              pitch: 60,
              velocity: 90,
            },
          ],
        },
      },
    ],
    harmony: { spans: [] },
    automation: [],
    relationships: [],
  };
  return { ...doc, ...overrides };
}

describe('validation runtime', () => {
  const knowledge = createKnowledgeRuntime();
  const validator = createCorpusValidator({ knowledge });

  it('accepts a valid synthetic corpus', () => {
    const result = validator.validate({ document: baseDoc(), knowledge });
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('rejects unknown instrument', () => {
    const doc = baseDoc({
      tracks: [
        {
          id: asTrackId('trk.1'),
          name: 'Bad',
          role: MusicalRole.Lead,
          instrumentId: asInstrumentId('instrument.does.not.exist'),
          order: 0,
        },
      ],
    });
    const result = validator.validate({ document: doc, knowledge });
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === ValidationErrorCode.UNKNOWN_INSTRUMENT)).toBe(
      true
    );
  });

  it('rejects unknown role', () => {
    const doc = baseDoc({
      tracks: [
        {
          id: asTrackId('trk.1'),
          name: 'Bad',
          role: 'role.not_a_real_role' as MusicalRole,
          instrumentId: asInstrumentId('instrument.piano.grand'),
          order: 0,
        },
      ],
    });
    const result = validator.validate({ document: doc, knowledge });
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === ValidationErrorCode.UNKNOWN_ROLE)).toBe(true);
  });

  it('rejects invalid note pitch', () => {
    const trackId = asTrackId('trk.1');
    const doc = baseDoc({
      clips: [
        {
          id: asClipId('clp.1'),
          trackId,
          startTick: 0,
          lengthTicks: 1920,
          kind: 'midi',
          content: {
            kind: 'midi',
            notes: [
              {
                id: asNoteEventId('nte.bad'),
                startTick: 0,
                durationTicks: 100,
                pitch: 200,
                velocity: 80,
              },
            ],
          },
        },
      ],
    });
    const result = validator.validate({ document: doc, knowledge });
    expect(result.errors.some((e) => e.code === ValidationErrorCode.INVALID_NOTE_RANGE)).toBe(
      true
    );
  });

  it('rejects negative / zero note duration', () => {
    const trackId = asTrackId('trk.1');
    const doc = baseDoc({
      clips: [
        {
          id: asClipId('clp.1'),
          trackId,
          startTick: 0,
          lengthTicks: 1920,
          kind: 'midi',
          content: {
            kind: 'midi',
            notes: [
              {
                id: asNoteEventId('nte.bad'),
                startTick: 0,
                durationTicks: 0,
                pitch: 60,
                velocity: 80,
              },
            ],
          },
        },
      ],
    });
    const result = validator.validate({ document: doc, knowledge });
    expect(result.errors.some((e) => e.code === ValidationErrorCode.NEGATIVE_DURATION)).toBe(
      true
    );
  });

  it('rejects missing tempo', () => {
    const doc = baseDoc({
      timeline: {
        ppq: 480,
        tempoSpans: [],
        meterSpans: [],
        regions: [],
        lengthTicks: 1920,
      },
    });
    const result = validator.validate({ document: doc, knowledge });
    expect(result.errors.some((e) => e.code === ValidationErrorCode.MISSING_TEMPO)).toBe(true);
  });

  it('rejects unknown technique', () => {
    const trackId = asTrackId('trk.1');
    const doc = baseDoc({
      clips: [
        {
          id: asClipId('clp.1'),
          trackId,
          startTick: 0,
          lengthTicks: 1920,
          kind: 'midi',
          content: {
            kind: 'midi',
            notes: [],
            techniqueIds: [asTechniqueId('technique.does.not.exist')],
          },
        },
      ],
    });
    const result = validator.validate({ document: doc, knowledge });
    expect(result.errors.some((e) => e.code === ValidationErrorCode.UNKNOWN_TECHNIQUE)).toBe(
      true
    );
  });

  it('rejects clip outside timeline length', () => {
    const trackId = asTrackId('trk.1');
    const doc = baseDoc({
      timeline: {
        ppq: 480,
        defaultBpm: 120,
        tempoSpans: [{ startTick: 0, bpm: 120 }],
        meterSpans: [],
        regions: [],
        lengthTicks: 480,
      },
      clips: [
        {
          id: asClipId('clp.1'),
          trackId,
          startTick: 0,
          lengthTicks: 1920,
          kind: 'empty',
          content: { kind: 'empty' },
        },
      ],
    });
    const result = validator.validate({ document: doc, knowledge });
    expect(result.errors.some((e) => e.code === ValidationErrorCode.INVALID_CLIP_PLACEMENT)).toBe(
      true
    );
  });

  it('allows disabling rules via withoutRule on pipeline', () => {
    const trackId = asTrackId('trk.1');
    const doc = baseDoc({
      clips: [
        {
          id: asClipId('clp.1'),
          trackId,
          startTick: 0,
          lengthTicks: 1920,
          kind: 'midi',
          content: {
            kind: 'midi',
            notes: [],
            techniqueIds: [asTechniqueId('technique.does.not.exist')],
          },
        },
      ],
    });
    const disabled = createCorpusValidator({
      knowledge,
      disabledRuleIds: ['core.technique_exists'],
    });
    const result = disabled.validate({ document: doc, knowledge });
    expect(result.errors.some((e) => e.code === ValidationErrorCode.UNKNOWN_TECHNIQUE)).toBe(
      false
    );
  });
});
