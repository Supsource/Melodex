import { describe, expect, it } from 'vitest';

import {
  CORPUS_SCHEMA_VERSION,
  asClipId,
  asControlEventId,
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
  asChordId,
  asGenreId,
  asInstrumentId,
  asMoodId,
  asTechniqueId,
  asTimeSignatureId,
} from '../../src/melodex-ai/knowledge';
import {
  TokenType,
  VocabRange,
  createCorpusTokenizer,
} from '../../src/melodex-ai/tokenizer';

function richDoc(): CorpusDocument {
  const t1 = asTrackId('trk.piano');
  const t2 = asTrackId('trk.bass');
  return {
    schema: {
      corpusSchemaVersion: CORPUS_SCHEMA_VERSION,
      knowledgeSchemaVersion: KNOWLEDGE_SCHEMA_VERSION,
    },
    id: asCorpusDocumentId('doc.tok.1'),
    metadata: {
      title: 'Tokenizer Fixture',
      description: 'Synthetic',
      genreIds: [asGenreId('genre.jazz'), asGenreId('genre.classical')],
      moodIds: [asMoodId('mood.chill')],
      tags: ['tok', 'test'],
    },
    provenance: {
      source: 'test.synthetic',
      sourceItemId: 'item.1',
      license: { spdxOrLabel: 'CC0-1.0' },
    },
    timeline: {
      ppq: 480,
      defaultBpm: 100,
      tempoSpans: [
        { startTick: 0, bpm: 100 },
        { startTick: 1920, bpm: 120, endTick: 3840 },
      ],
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
          id: asRegionId('reg.verse'),
          kind: 'verse',
          span: { startTick: 0, lengthTicks: 1920 },
          name: 'Verse 1',
        },
        {
          id: asRegionId('reg.chorus'),
          kind: 'chorus',
          span: { startTick: 1920, lengthTicks: 1920 },
        },
      ],
      lengthTicks: 3840,
    },
    tracks: [
      {
        id: t2,
        name: 'Bass',
        role: MusicalRole.Bass,
        instrumentId: asInstrumentId('instrument.bass.acoustic'),
        order: 1,
      },
      {
        id: t1,
        name: 'Piano',
        role: MusicalRole.Harmony,
        instrumentId: asInstrumentId('instrument.piano.grand'),
        order: 0,
      },
    ],
    clips: [
      {
        id: asClipId('clp.bass'),
        trackId: t2,
        startTick: 0,
        lengthTicks: 1920,
        kind: 'midi',
        content: {
          kind: 'midi',
          notes: [
            {
              id: asNoteEventId('nte.b1'),
              startTick: 0,
              durationTicks: 960,
              pitch: 36,
              velocity: 100,
            },
          ],
          controls: [
            {
              id: asControlEventId('cc.1'),
              startTick: 0,
              controller: 64,
              value: 127,
            },
          ],
        },
      },
      {
        id: asClipId('clp.piano'),
        trackId: t1,
        startTick: 0,
        lengthTicks: 1920,
        kind: 'midi',
        name: 'Harmony',
        content: {
          kind: 'midi',
          techniqueIds: [
            asTechniqueId('technique.legato'),
            asTechniqueId('technique.staccato'),
          ],
          notes: [
            {
              id: asNoteEventId('nte.p2'),
              startTick: 480,
              durationTicks: 480,
              pitch: 64,
              velocity: 90,
              channel: 0,
            },
            {
              id: asNoteEventId('nte.p1'),
              startTick: 0,
              durationTicks: 480,
              pitch: 60,
              velocity: 80,
              channel: 0,
            },
          ],
        },
      },
      {
        id: asClipId('clp.empty'),
        trackId: t1,
        startTick: 1920,
        lengthTicks: 480,
        kind: 'empty',
        content: { kind: 'empty' },
      },
    ],
    harmony: {
      spans: [
        {
          id: asHarmonySpanId('har.1'),
          span: { startTick: 0, lengthTicks: 1920 },
          chordId: asChordId('chord.maj7'),
          root: 0,
        },
        {
          id: asHarmonySpanId('har.2'),
          span: { startTick: 1920, lengthTicks: 1920 },
          chordId: asChordId('chord.min7'),
          root: 2,
        },
      ],
    },
    automation: [],
    relationships: [],
  };
}

describe('corpus tokenizer', () => {
  const tokenizer = createCorpusTokenizer();

  it('is deterministic for identical documents (including shuffled arrays)', () => {
    const a = richDoc();
    const b = richDoc();
    // shuffle track/clip/note order in b — tokenization must ignore input order
    b.tracks = [...b.tracks].reverse();
    b.clips = [...b.clips].reverse();
    const clip = b.clips.find((c) => c.id === asClipId('clp.piano'));
    if (clip && (clip.content.kind === 'midi' || clip.content.kind === 'hybrid')) {
      clip.content = {
        ...clip.content,
        notes: [...clip.content.notes].reverse(),
      };
    }

    const ta = tokenizer.tokenize(a);
    const tb = tokenizer.tokenize(b);
    expect(ta.typeIds).toEqual(tb.typeIds);
    expect(ta.payloads).toEqual(tb.payloads);
    expect(ta.tokenCount).toBeGreaterThan(20);
  });

  it('round-trips musical structure (tokenize → detokenize → tokenize)', () => {
    const original = richDoc();
    const first = tokenizer.tokenize(original);
    const { document: restored } = tokenizer.detokenize(first.tokens);
    const second = tokenizer.tokenize(restored);

    expect(second.typeIds).toEqual(first.typeIds);
    expect(second.payloads).toEqual(first.payloads);

    expect(String(restored.id)).toBe('doc.tok.1');
    expect(restored.metadata.title).toBe('Tokenizer Fixture');
    expect(restored.tracks).toHaveLength(2);
    expect(restored.clips).toHaveLength(3);
    expect(restored.timeline.tempoSpans).toHaveLength(2);
    expect(restored.timeline.regions).toHaveLength(2);
    expect(restored.harmony.spans).toHaveLength(2);
    expect(restored.harmony.spans.map((s) => String(s.chordId))).toEqual([
      'chord.maj7',
      'chord.min7',
    ]);

    const piano = restored.tracks.find((t) => String(t.id) === 'trk.piano');
    expect(piano?.role).toBe(MusicalRole.Harmony);
    expect(String(piano?.instrumentId)).toBe('instrument.piano.grand');

    const midiClip = restored.clips.find((c) => String(c.id) === 'clp.piano');
    expect(midiClip?.content.kind).toBe('midi');
    if (midiClip?.content.kind === 'midi') {
      expect(midiClip.content.notes).toHaveLength(2);
      expect(midiClip.content.notes[0]?.pitch).toBe(60);
      expect(midiClip.content.techniqueIds?.map(String).sort()).toEqual([
        'technique.legato',
        'technique.staccato',
      ]);
    }
  });

  it('round-trips via typeIds + payloads', () => {
    const first = tokenizer.tokenize(richDoc());
    const { document } = tokenizer.detokenizeIds(first.typeIds, first.payloads);
    const second = tokenizer.tokenize(document);
    expect(second.typeIds).toEqual(first.typeIds);
  });

  it('emits note on / off / pitch / velocity / duration tokens', () => {
    const { tokens } = tokenizer.tokenize(richDoc());
    const types = tokens.map((t) => t.type);
    expect(types).toContain(TokenType.NoteOn);
    expect(types).toContain(TokenType.NoteOff);
    expect(types).toContain(TokenType.Pitch);
    expect(types).toContain(TokenType.Velocity);
    expect(types).toContain(TokenType.Duration);
    expect(types).toContain(TokenType.TempoStart);
    expect(types).toContain(TokenType.ChordStart);
    expect(types).toContain(TokenType.Technique);
    expect(types).toContain(TokenType.SectionStart);
    expect(types).toContain(TokenType.ControlStart);
    expect(types[types.length - 1]).toBe(TokenType.Eos);

    const pitchTok = tokens.find((t) => t.type === TokenType.Pitch && t.payload === 60);
    expect(pitchTok?.typeId).toBe(VocabRange.Pitch.start + 60);
  });

  it('handles multiple tracks and clips', () => {
    const { document } = tokenizer.detokenize(tokenizer.tokenize(richDoc()).tokens);
    expect(document.tracks.map((t) => t.order)).toEqual([0, 1]);
    expect(document.clips.map((c) => String(c.id)).sort()).toEqual([
      'clp.bass',
      'clp.empty',
      'clp.piano',
    ]);
  });

  it('reserves extensibility ranges', () => {
    expect(VocabRange.Lyrics.start).toBe(10_000);
    expect(VocabRange.Automation.start).toBe(11_000);
    expect(VocabRange.AudioRef.start).toBe(12_000);
    expect(VocabRange.PluginParam.start).toBe(13_000);
    expect(VocabRange.EditAction.start).toBe(14_000);
  });
});
