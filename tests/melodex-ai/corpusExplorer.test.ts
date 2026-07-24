import { describe, expect, it } from 'vitest';

import {
  CORPUS_SCHEMA_VERSION,
  asClipId,
  asCorpusDocumentId,
  asHarmonySpanId,
  asNoteEventId,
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
  createKnowledgeRuntime,
} from '../../src/melodex-ai/knowledge';
import { createCorpusValidator } from '../../src/melodex-ai/validation';
import {
  createCorpusExplorer,
  prettyPrintDiff,
} from '../../src/melodex-ai/explorer';

function baseDoc(overrides?: Partial<CorpusDocument>): CorpusDocument {
  const t1 = asTrackId('trk.piano');
  const t2 = asTrackId('trk.bass');
  const doc: CorpusDocument = {
    schema: {
      corpusSchemaVersion: CORPUS_SCHEMA_VERSION,
      knowledgeSchemaVersion: KNOWLEDGE_SCHEMA_VERSION,
    },
    id: asCorpusDocumentId('doc.explorer.a'),
    metadata: {
      title: 'Explorer Fixture',
      genreIds: [asGenreId('genre.jazz')],
      moodIds: [asMoodId('mood.chill')],
      tags: ['debug'],
    },
    provenance: { source: 'test.synthetic', sourceItemId: 'fx.1' },
    timeline: {
      ppq: 480,
      defaultBpm: 100,
      tempoSpans: [{ startTick: 0, bpm: 100 }],
      meterSpans: [],
      regions: [],
      lengthTicks: 1920,
    },
    tracks: [
      {
        id: t1,
        name: 'Piano',
        role: MusicalRole.Harmony,
        instrumentId: asInstrumentId('instrument.piano.grand'),
        order: 0,
      },
      {
        id: t2,
        name: 'Bass',
        role: MusicalRole.Bass,
        instrumentId: asInstrumentId('instrument.bass.acoustic'),
        order: 1,
      },
    ],
    clips: [
      {
        id: asClipId('clp.1'),
        trackId: t1,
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
              velocity: 80,
            },
            {
              id: asNoteEventId('nte.2'),
              startTick: 480,
              durationTicks: 480,
              pitch: 64,
              velocity: 90,
            },
          ],
        },
      },
      {
        id: asClipId('clp.2'),
        trackId: t2,
        startTick: 0,
        lengthTicks: 960,
        kind: 'midi',
        content: {
          kind: 'midi',
          notes: [
            {
              id: asNoteEventId('nte.3'),
              startTick: 0,
              durationTicks: 960,
              pitch: 36,
              velocity: 100,
            },
          ],
        },
      },
    ],
    harmony: {
      spans: [
        {
          id: asHarmonySpanId('har.1'),
          span: { startTick: 0, lengthTicks: 1920 },
          chordId: asChordId('chord.maj7'),
        },
      ],
    },
    automation: [],
    relationships: [],
  };
  return { ...doc, ...overrides };
}

describe('corpus explorer', () => {
  it('inspects project, metadata, timeline, harmony, and knowledge refs', () => {
    const explorer = createCorpusExplorer({ document: baseDoc() });
    const project = explorer.inspectProject();
    expect(project.trackCount).toBe(2);
    expect(project.clipCount).toBe(2);
    expect(project.noteCount).toBe(3);
    expect(project.harmonySpanCount).toBe(1);

    expect(explorer.inspectMetadata().metadata.title).toBe('Explorer Fixture');
    expect(explorer.inspectTimeline().tempoSpanCount).toBe(1);
    expect(explorer.inspectHarmony().chordIds.map(String)).toEqual(['chord.maj7']);

    const refs = explorer.inspectKnowledgeRefs();
    expect(refs.instrumentIds).toContain('instrument.piano.grand');
    expect(refs.roles).toContain(MusicalRole.Bass);
    expect(refs.chordIds.map(String)).toContain('chord.maj7');
  });

  it('searches by id and by instrument/role usage', () => {
    const explorer = createCorpusExplorer({ document: baseDoc() });
    expect(explorer.findNoteById('nte.2')?.pitch).toBe(64);
    expect(explorer.findClipById('clp.1')?.noteCount).toBe(2);
    expect(explorer.findTrackById('trk.bass')?.name).toBe('Bass');

    const piano = explorer.findInstrumentUsage('instrument.piano.grand');
    expect(piano).toHaveLength(1);
    expect(String(piano[0]?.trackId)).toBe('trk.piano');

    const bassRoles = explorer.findRoleUsage(MusicalRole.Bass);
    expect(bassRoles).toHaveLength(1);

    expect(explorer.inspectClip('clp.1')?.notes).toHaveLength(2);
    expect(explorer.inspectNote('nte.1')?.location.velocity).toBe(80);
  });

  it('builds Project → Track → Clip → Note navigation', () => {
    const tree = createCorpusExplorer({ document: baseDoc() }).navigationTree();
    expect(tree.kind).toBe('project');
    expect(tree.children[0]?.kind).toBe('timeline');
    const track = tree.children.find((c) => c.kind === 'track');
    expect(track?.kind).toBe('track');
    if (track?.kind === 'track') {
      expect(track.children[0]?.kind).toBe('clip');
      expect(track.children[0]?.children[0]?.kind).toBe('note');
    }
  });

  it('surfaces validation and analytics diagnostics', () => {
    const knowledge = createKnowledgeRuntime();
    const document = baseDoc();
    const validation = createCorpusValidator({ knowledge }).validate({
      document,
      knowledge,
    });
    const explorer = createCorpusExplorer({
      document,
      knowledge,
      diagnostics: { validation },
      liveAnalytics: true,
    });
    const d = explorer.diagnostics();
    expect(d.validation.present).toBe(true);
    expect(d.validation.valid).toBe(true);
    expect(d.analytics.present).toBe(true);
    expect(d.analytics.noteCount).toBe(3);
  });

  it('pretty-prints a readable report', () => {
    const text = createCorpusExplorer({ document: baseDoc() }).print();
    expect(text).toContain('Corpus Explorer:');
    expect(text).toContain('Explorer Fixture');
    expect(text).toContain('nte.1');
    expect(text).toContain('Knowledge refs');
  });

  it('diffs two documents for notes, clips, and metadata', () => {
    const left = baseDoc();
    const right = baseDoc({
      id: asCorpusDocumentId('doc.explorer.b'),
      metadata: {
        title: 'Changed Title',
        genreIds: [asGenreId('genre.jazz')],
        moodIds: [asMoodId('mood.chill')],
      },
      clips: [
        {
          id: asClipId('clp.1'),
          trackId: asTrackId('trk.piano'),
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
                pitch: 62,
                velocity: 80,
              },
              {
                id: asNoteEventId('nte.4'),
                startTick: 960,
                durationTicks: 240,
                pitch: 72,
                velocity: 70,
              },
            ],
          },
        },
        {
          id: asClipId('clp.3'),
          trackId: asTrackId('trk.bass'),
          startTick: 0,
          lengthTicks: 480,
          kind: 'empty',
          content: { kind: 'empty' },
        },
      ],
    });

    const explorer = createCorpusExplorer({ document: left });
    const diff = explorer.diff(right);

    expect(diff.summary.metadataChanges).toBe(1);
    expect(diff.summary.removedNotes).toBeGreaterThanOrEqual(1);
    expect(diff.summary.addedNotes).toBeGreaterThanOrEqual(1);
    expect(diff.summary.changedNotes).toBeGreaterThanOrEqual(1);
    expect(diff.summary.removedClips).toBeGreaterThanOrEqual(1);
    expect(diff.summary.addedClips).toBeGreaterThanOrEqual(1);

    const report = prettyPrintDiff(diff);
    expect(report).toContain('Corpus Diff:');
    expect(report).toContain('metadata');
  });
});
