import { describe, expect, it } from 'vitest';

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
  asChordId,
  asGenreId,
  asInstrumentId,
  asMoodId,
} from '../../src/melodex-ai/knowledge';
import {
  createAnalyticsRuntime,
  type CustomMetricModule,
} from '../../src/melodex-ai/analytics';

function baseDoc(overrides?: Partial<CorpusDocument>): CorpusDocument {
  const t1 = asTrackId('trk.piano');
  const t2 = asTrackId('trk.bass');
  const doc: CorpusDocument = {
    schema: {
      corpusSchemaVersion: CORPUS_SCHEMA_VERSION,
      knowledgeSchemaVersion: KNOWLEDGE_SCHEMA_VERSION,
    },
    id: asCorpusDocumentId('doc.analytics.a'),
    metadata: {
      title: 'Analytics Fixture',
      genreIds: [asGenreId('genre.jazz')],
      moodIds: [asMoodId('mood.chill')],
    },
    provenance: { source: 'test.synthetic' },
    timeline: {
      ppq: 480,
      defaultBpm: 120,
      tempoSpans: [
        { startTick: 0, bpm: 120 },
        { startTick: 1920, bpm: 100 },
      ],
      meterSpans: [],
      regions: [
        {
          id: asRegionId('reg.verse'),
          kind: 'verse',
          span: { startTick: 0, lengthTicks: 1920 },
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
            {
              id: asNoteEventId('nte.3'),
              startTick: 960,
              durationTicks: 480,
              pitch: 60,
              velocity: 80,
            },
          ],
        },
      },
      {
        id: asClipId('clp.2'),
        trackId: t2,
        startTick: 0,
        lengthTicks: 1920,
        kind: 'midi',
        content: {
          kind: 'midi',
          notes: [
            {
              id: asNoteEventId('nte.4'),
              startTick: 0,
              durationTicks: 960,
              pitch: 36,
              velocity: 100,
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
        },
      ],
    },
    automation: [],
    relationships: [],
  };
  return { ...doc, ...overrides };
}

describe('analytics runtime', () => {
  it('reports deterministic corpus metrics', () => {
    const analytics = createAnalyticsRuntime();
    const report = analytics.corpus.analyze({ document: baseDoc() });

    expect(report.kind).toBe('corpus');
    expect(report.metrics.trackCount).toBe(2);
    expect(report.metrics.clipCount).toBe(3);
    expect(report.metrics.noteCount).toBe(4);
    expect(report.metrics.durationTicks).toBe(3840);
    expect(report.metrics.tempo.spanCount).toBe(2);
    expect(report.metrics.tempo.defaultBpm).toBe(120);
    expect(report.metrics.tempo.bpm.min).toBe(100);
    expect(report.metrics.tempo.bpm.max).toBe(120);

    expect(report.metrics.pitchDistribution.counts).toEqual({
      '36': 1,
      '60': 2,
      '64': 1,
    });
    expect(report.metrics.velocityDistribution.counts).toEqual({
      '100': 1,
      '80': 2,
      '90': 1,
    });
    expect(report.metrics.instrumentUsage.unique).toBe(2);
    expect(report.metrics.roleUsage.counts[MusicalRole.Harmony]).toBe(1);
    expect(report.metrics.roleUsage.counts[MusicalRole.Bass]).toBe(1);
    expect(report.metrics.sectionUsage.counts).toEqual({
      chorus: 1,
      verse: 1,
    });
  });

  it('is deterministic across repeated runs', () => {
    const analytics = createAnalyticsRuntime();
    const doc = baseDoc();
    const a = analytics.corpus.analyze({ document: doc });
    const b = analytics.corpus.analyze({ document: doc });
    expect(a).toEqual(b);
  });

  it('emits quality findings for empty clips and missing metadata', () => {
    const analytics = createAnalyticsRuntime();
    const report = analytics.corpus.analyze({
      document: baseDoc({
        metadata: { title: '' },
      }),
    });

    expect(report.quality.summary.emptyClipCount).toBeGreaterThan(0);
    expect(report.quality.summary.missingMetadataCount).toBeGreaterThan(0);
    expect(
      report.quality.findings.some((f) => f.code === 'EMPTY_CLIP')
    ).toBe(true);
    expect(
      report.quality.findings.some((f) => f.code === 'MISSING_METADATA')
    ).toBe(true);
  });

  it('detects duplicate ids and unusual pitch ranges', () => {
    const analytics = createAnalyticsRuntime();
    const dupId = asTrackId('trk.dup');
    const doc = baseDoc({
      tracks: [
        {
          id: dupId,
          name: 'A',
          role: MusicalRole.Lead,
          instrumentId: asInstrumentId('instrument.piano.grand'),
          order: 0,
        },
        {
          id: dupId,
          name: 'B',
          role: MusicalRole.Lead,
          instrumentId: null,
          order: 1,
        },
      ],
      clips: [
        {
          id: asClipId('clp.hi'),
          trackId: dupId,
          startTick: 0,
          lengthTicks: 480,
          kind: 'midi',
          content: {
            kind: 'midi',
            notes: [
              {
                id: asNoteEventId('nte.hi'),
                startTick: 0,
                durationTicks: 120,
                pitch: 120,
                velocity: 64,
              },
            ],
          },
        },
      ],
    });

    const report = analytics.corpus.analyze({ document: doc });
    expect(report.quality.summary.duplicateIdCount).toBeGreaterThan(0);
    expect(
      report.quality.findings.some((f) => f.code === 'UNUSUAL_NOTE_RANGE')
    ).toBe(true);
  });

  it('aggregates dataset metrics across documents', () => {
    const analytics = createAnalyticsRuntime();
    const docA = baseDoc();
    const docB = baseDoc({
      id: asCorpusDocumentId('doc.analytics.b'),
      metadata: {
        title: 'Second',
        genreIds: [asGenreId('genre.rock'), asGenreId('genre.jazz')],
        moodIds: [asMoodId('mood.happy')],
      },
      timeline: {
        ...baseDoc().timeline,
        regions: [
          {
            id: asRegionId('reg.intro'),
            kind: 'intro',
            span: { startTick: 0, lengthTicks: 960 },
          },
        ],
        lengthTicks: 1920,
      },
      harmony: {
        spans: [
          {
            id: asHarmonySpanId('har.2'),
            span: { startTick: 0, lengthTicks: 960 },
            chordId: asChordId('chord.min7'),
          },
        ],
      },
    });

    const report = analytics.dataset.analyze({ documents: [docA, docB] });
    expect(report.kind).toBe('dataset');
    expect(report.metrics.documentCount).toBe(2);
    expect(report.metrics.averages.tracks).toBe(2);
    expect(report.metrics.averages.notes).toBe((4 + 4) / 2);
    expect(report.metrics.genreDistribution.counts['genre.jazz']).toBe(2);
    expect(report.metrics.genreDistribution.counts['genre.rock']).toBe(1);
    expect(report.metrics.moodDistribution.unique).toBe(2);
    expect(report.metrics.chordCoverage.counts['chord.maj7']).toBe(1);
    expect(report.metrics.chordCoverage.counts['chord.min7']).toBe(1);
    expect(report.metrics.sectionCoverage.counts.verse).toBe(1);
    expect(report.metrics.sectionCoverage.counts.intro).toBe(1);
    expect(report.documents).toBeUndefined();
  });

  it('includes per-document reports when requested', () => {
    const analytics = createAnalyticsRuntime({
      defaultOptions: { includeDocumentReports: true },
    });
    const report = analytics.dataset.analyze({
      documents: [baseDoc(), baseDoc({ id: asCorpusDocumentId('doc.analytics.c') })],
    });
    expect(report.documents).toHaveLength(2);
  });

  it('produces human-readable summaries', () => {
    const analytics = createAnalyticsRuntime();
    const { summary } = analytics.corpus.present({ document: baseDoc() });
    expect(summary).toContain('Corpus analytics:');
    expect(summary).toContain('notes=4');
    expect(summary).toContain('quality findings:');

    const dataset = analytics.dataset.present({
      documents: [baseDoc()],
    });
    expect(dataset.summary).toContain('Dataset analytics:');
    expect(dataset.summary).toContain('1 documents');
  });

  it('runs registered custom metric modules', () => {
    const module: CustomMetricModule = {
      id: 'custom.test.note_density',
      description: 'notes per tick',
      analyzeCorpus({ document }) {
        const notes = document.clips.reduce((n, c) => {
          if (c.content.kind === 'midi' || c.content.kind === 'hybrid') {
            return n + c.content.notes.length;
          }
          return n;
        }, 0);
        return {
          moduleId: 'custom.test.note_density',
          values: { notes },
        };
      },
      aggregate(contributions) {
        const sum = contributions.reduce(
          (n, c) => n + (typeof c.values.notes === 'number' ? c.values.notes : 0),
          0
        );
        return {
          moduleId: 'custom.test.note_density',
          values: { totalNotes: sum },
        };
      },
    };

    const analytics = createAnalyticsRuntime({ modules: [module] });
    const corpus = analytics.corpus.analyze({ document: baseDoc() });
    expect(corpus.custom).toHaveLength(1);
    expect(corpus.custom[0]?.values.notes).toBe(4);

    const dataset = analytics.dataset.analyze({
      documents: [baseDoc(), baseDoc({ id: asCorpusDocumentId('doc.analytics.d') })],
    });
    expect(dataset.custom[0]?.values.totalNotes).toBe(8);
  });
});
