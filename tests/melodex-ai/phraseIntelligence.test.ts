import { describe, expect, it } from 'vitest';

import {
  evaluateMelodyPhrases,
  extractPhrasesFromNotes,
} from '../../src/melodex-ai/phrase-intelligence';
import { createCorpusTokenizer, TokenType } from '../../src/melodex-ai/tokenizer';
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
  asTimeSignatureId,
} from '../../src/melodex-ai/knowledge';

describe('Milestone 18 phrase intelligence', () => {
  it('segments phrases at rest gaps and scores repeating motifs', () => {
    const notes = [
      { pitch: 60, velocity: 80, startTick: 0, durationTicks: 240 },
      { pitch: 64, velocity: 80, startTick: 240, durationTicks: 240 },
      { pitch: 67, velocity: 80, startTick: 480, durationTicks: 240 },
      { pitch: 60, velocity: 80, startTick: 1920, durationTicks: 240 },
      { pitch: 64, velocity: 80, startTick: 2160, durationTicks: 240 },
      { pitch: 67, velocity: 80, startTick: 2400, durationTicks: 240 },
    ];
    const phrases = extractPhrasesFromNotes(notes, { gapTicks: 480, minNotes: 3 });
    expect(phrases.length).toBe(2);
    const metrics = evaluateMelodyPhrases(notes, { phrases });
    expect(metrics.phraseCount).toBe(2);
    expect(metrics.repeatedMotifs).toBeGreaterThanOrEqual(1);
    expect(metrics.phraseSimilarity).toBeGreaterThan(0);
  });

  it('tokenizer emits PHRASE_START / PHRASE_END around note groups', () => {
    const trackId = asTrackId('trk.lead');
    const doc: CorpusDocument = {
      schema: {
        corpusSchemaVersion: CORPUS_SCHEMA_VERSION,
        knowledgeSchemaVersion: KNOWLEDGE_SCHEMA_VERSION,
      },
      id: asCorpusDocumentId('doc.phrase'),
      metadata: { title: 'Phrase' },
      provenance: { source: 'test' },
      timeline: {
        ppq: 480,
        tempoSpans: [{ startTick: 0, bpm: 120 }],
        meterSpans: [
          {
            startTick: 0,
            timeSignatureId: asTimeSignatureId('time_signature.4_4'),
          },
        ],
        regions: [],
        lengthTicks: 3840,
      },
      tracks: [
        {
          id: trackId,
          name: 'Lead',
          role: MusicalRole.Lead,
          instrumentId: asInstrumentId('instrument.synth.lead_square'),
          order: 0,
        },
      ],
      clips: [
        {
          id: asClipId('clp.0'),
          trackId,
          startTick: 0,
          lengthTicks: 3840,
          kind: 'midi',
          content: {
            kind: 'midi',
            notes: [
              {
                id: asNoteEventId('n1'),
                startTick: 0,
                durationTicks: 240,
                pitch: 60,
                velocity: 80,
              },
              {
                id: asNoteEventId('n2'),
                startTick: 240,
                durationTicks: 240,
                pitch: 62,
                velocity: 80,
              },
              {
                id: asNoteEventId('n3'),
                startTick: 480,
                durationTicks: 240,
                pitch: 64,
                velocity: 80,
              },
              {
                id: asNoteEventId('n4'),
                startTick: 1440,
                durationTicks: 240,
                pitch: 67,
                velocity: 80,
              },
              {
                id: asNoteEventId('n5'),
                startTick: 1680,
                durationTicks: 240,
                pitch: 65,
                velocity: 80,
              },
            ],
          },
        },
      ],
      harmony: { spans: [] },
      automation: [],
      relationships: [],
    };

    const tok = createCorpusTokenizer();
    const result = tok.tokenize(doc);
    const types = result.tokens.map((t) => t.type);
    expect(types).toContain(TokenType.PhraseStart);
    expect(types).toContain(TokenType.PhraseEnd);
    const round = tok.detokenize(result.tokens);
    expect(round.document.clips[0]?.content.kind).toBe('midi');
  });
});
