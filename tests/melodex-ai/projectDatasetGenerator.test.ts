import { describe, expect, it } from 'vitest';

import {
  CORPUS_SCHEMA_VERSION,
  asClipId,
  asCorpusDocumentId,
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
} from '../../src/melodex-ai/knowledge';
import {
  PROJECT_DATASET_SCHEMA_VERSION,
  createLlmPromptProvider,
  createProjectDatasetGenerator,
  createRulePromptProvider,
  createTemplatePromptProvider,
  extractDocumentPromptFacts,
} from '../../src/melodex-ai/project-dataset';

function makeDoc(id: string, overrides: Partial<CorpusDocument> = {}): CorpusDocument {
  const trackId = asTrackId('trk.1');
  const base: CorpusDocument = {
    schema: {
      corpusSchemaVersion: CORPUS_SCHEMA_VERSION,
      knowledgeSchemaVersion: KNOWLEDGE_SCHEMA_VERSION,
    },
    id: asCorpusDocumentId(id),
    metadata: {
      title: `Song ${id}`,
      genreIds: [asGenreId('genre.pop')],
      moodIds: [asMoodId('mood.chill')],
      tags: ['synthetic'],
    },
    provenance: {
      source: 'test.synthetic',
      sourceItemId: `item.${id}`,
    },
    timeline: {
      ppq: 480,
      defaultBpm: 96,
      tempoSpans: [{ startTick: 0, bpm: 96 }],
      meterSpans: [],
      regions: [
        {
          id: asRegionId(`reg.${id}.verse`),
          kind: 'verse',
          span: { startTick: 0, lengthTicks: 1920 },
        },
        {
          id: asRegionId(`reg.${id}.chorus`),
          kind: 'chorus',
          span: { startTick: 1920, lengthTicks: 1920 },
        },
      ],
      lengthTicks: 3840,
    },
    tracks: [
      {
        id: trackId,
        name: 'Keys',
        role: MusicalRole.Harmony,
        instrumentId: asInstrumentId('instrument.piano.grand'),
        order: 0,
      },
      {
        id: asTrackId('trk.2'),
        name: 'Bass',
        role: MusicalRole.Bass,
        instrumentId: asInstrumentId('instrument.bass.electric_finger'),
        order: 1,
      },
    ],
    clips: [
      {
        id: asClipId(`clp.${id}`),
        trackId,
        startTick: 0,
        lengthTicks: 1920,
        kind: 'midi',
        content: {
          kind: 'midi',
          notes: [
            {
              id: asNoteEventId(`nte.${id}.0`),
              startTick: 0,
              durationTicks: 480,
              pitch: 60,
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
  return { ...base, ...overrides, id: asCorpusDocumentId(id) };
}

describe('project dataset generator', () => {
  const createdAt = '2026-01-01T00:00:00.000Z';

  it('emits ProjectExample pairs with prompt, project, and metadata refs', () => {
    const generator = createProjectDatasetGenerator({
      datasetId: 'project.pairs.v1',
      createdAt,
      providers: [createTemplatePromptProvider(), createRulePromptProvider()],
    });

    const doc = makeDoc('doc.a');
    generator.add(doc, { split: 'train' });

    const build = generator.generate();
    expect(build.examples).toHaveLength(2);

    for (const example of build.examples) {
      expect(example.schema.projectDatasetSchemaVersion).toBe(
        PROJECT_DATASET_SCHEMA_VERSION
      );
      expect(example.prompt.length).toBeGreaterThan(10);
      expect(example.project.id).toBe(doc.id);
      expect(example.metadata.documentId).toBe(doc.id);
      expect(example.metadata.source).toBe('test.synthetic');
      expect(example.metadata.sourceItemId).toBe('item.doc.a');
      expect(example.metadata.datasetId).toBe('project.pairs.v1');
      expect(example.metadata.createdAt).toBe(createdAt);
      expect(example.metadata.split).toBe('train');
      expect(['template', 'rule']).toContain(example.metadata.promptProvider);
    }
  });

  it('is deterministic across add order and repeated generate()', () => {
    const make = () => {
      const g = createProjectDatasetGenerator({
        datasetId: 'project.repro.v1',
        createdAt,
      });
      g.add(makeDoc('doc.z'), { split: 'train' });
      g.add(makeDoc('doc.a'), { split: 'validation' });
      return g.generate().serialize();
    };

    expect(make()).toBe(make());
  });

  it('serializes JSONL with one object per line', () => {
    const g = createProjectDatasetGenerator({
      datasetId: 'project.jsonl.v1',
      createdAt,
      providers: [createRulePromptProvider()],
    });
    g.add(makeDoc('doc.1'));
    const jsonl = g.generate().serialize();
    const lines = jsonl.trimEnd().split('\n');
    expect(lines).toHaveLength(1);
    const parsed = JSON.parse(lines[0]!);
    expect(parsed.prompt).toContain('Song doc.1');
    expect(parsed.metadata.documentId).toBe('doc.1');
  });

  it('supports selecting a single prompt provider', () => {
    const g = createProjectDatasetGenerator({
      datasetId: 'project.template-only',
      createdAt,
      providers: [createTemplatePromptProvider()],
    });
    g.add(makeDoc('doc.t'));
    const build = g.generate();
    expect(build.examples).toHaveLength(1);
    expect(build.examples[0]!.metadata.promptProvider).toBe('template');
  });

  it('extracts stable document facts for prompts', () => {
    const facts = extractDocumentPromptFacts(makeDoc('doc.facts'));
    expect(facts.title).toBe('Song doc.facts');
    expect(facts.bpm).toBe(96);
    expect(facts.genreLabels).toEqual(['pop']);
    expect(facts.moodLabels).toEqual(['chill']);
    expect(facts.regionKinds).toEqual(['chorus', 'verse']);
    expect(facts.noteCount).toBe(1);
    expect(facts.trackCount).toBe(2);
  });

  it('keeps LLM provider as an explicit unimplemented stub', () => {
    const llm = createLlmPromptProvider();
    expect(llm.id).toBe('llm');
    expect(() =>
      llm.generate(makeDoc('doc.llm'), {
        datasetId: 'x',
        createdAt,
        exampleIndex: 0,
      })
    ).toThrow(/not implemented/i);
  });

  it('requires datasetId and createdAt', () => {
    expect(() =>
      createProjectDatasetGenerator({
        datasetId: '',
        createdAt,
      })
    ).toThrow(/datasetId/);
    expect(() =>
      createProjectDatasetGenerator({
        datasetId: 'x',
        createdAt: '',
      })
    ).toThrow(/createdAt/);
  });
});
