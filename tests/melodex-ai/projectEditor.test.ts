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
  createKnowledgeRuntime,
} from '../../src/melodex-ai/knowledge';
import { createCorpusValidator } from '../../src/melodex-ai/validation';
import {
  applyCorpusEditOps,
  applyNaturalLanguageEdit,
  createProjectEditor,
  invertCorpusEditOps,
  parseEditInstruction,
  planEdit,
} from '../../src/melodex-ai/project-editor';

function multiTrackIdea(): CorpusDocument {
  const drums = asTrackId('trk.0');
  const bass = asTrackId('trk.1');
  const piano = asTrackId('trk.2');
  const lead = asTrackId('trk.3');
  const length = 480 * 4 * 8;

  const note = (
    id: string,
    pitch: number,
    start: number,
    vel: number,
    channel: number,
  ) => ({
    id: asNoteEventId(id),
    startTick: start,
    durationTicks: 240,
    pitch,
    velocity: vel,
    channel,
  });

  return {
    schema: {
      corpusSchemaVersion: CORPUS_SCHEMA_VERSION,
      knowledgeSchemaVersion: KNOWLEDGE_SCHEMA_VERSION,
    },
    id: asCorpusDocumentId('doc.edit.test'),
    metadata: {
      title: 'Editable idea',
      tags: ['editable', 'no_audio'],
    },
    provenance: { source: 'test.synthetic' },
    timeline: {
      ppq: 480,
      defaultBpm: 120,
      tempoSpans: [{ startTick: 0, bpm: 120 }],
      meterSpans: [],
      regions: [],
      lengthTicks: length,
    },
    tracks: [
      {
        id: drums,
        name: 'Drums',
        role: MusicalRole.Drums,
        instrumentId: asInstrumentId('instrument.percussion.kit'),
        order: 0,
      },
      {
        id: bass,
        name: 'Bass',
        role: MusicalRole.Bass,
        instrumentId: asInstrumentId('instrument.bass.electric_finger'),
        order: 1,
      },
      {
        id: piano,
        name: 'Piano',
        role: MusicalRole.Harmony,
        instrumentId: asInstrumentId('instrument.piano.grand'),
        order: 2,
      },
      {
        id: lead,
        name: 'Lead',
        role: MusicalRole.Lead,
        instrumentId: asInstrumentId('instrument.synth.lead_square'),
        order: 3,
      },
    ],
    clips: [
      {
        id: asClipId('clp.0'),
        trackId: drums,
        startTick: 0,
        lengthTicks: length,
        kind: 'midi',
        content: {
          kind: 'midi',
          notes: [
            note('nte.d.0', 36, 0, 80, 9),
            note('nte.d.1', 38, 480, 70, 9),
            note('nte.d.2', 42, 240, 60, 9),
          ],
        },
      },
      {
        id: asClipId('clp.1'),
        trackId: bass,
        startTick: 0,
        lengthTicks: length,
        kind: 'midi',
        content: {
          kind: 'midi',
          notes: [
            note('nte.b.0', 36, 0, 75, 1),
            note('nte.b.1', 36, 240, 75, 1),
            note('nte.b.2', 43, 480, 75, 1),
            note('nte.b.3', 43, 720, 75, 1),
            note('nte.b.4', 36, 960, 75, 1),
            note('nte.b.5', 36, 1200, 75, 1),
          ],
        },
      },
      {
        id: asClipId('clp.2'),
        trackId: piano,
        startTick: 0,
        lengthTicks: length,
        kind: 'midi',
        content: {
          kind: 'midi',
          notes: [note('nte.p.0', 60, 0, 70, 2), note('nte.p.1', 64, 0, 70, 2)],
        },
      },
      {
        id: asClipId('clp.3'),
        trackId: lead,
        startTick: 0,
        lengthTicks: length,
        kind: 'midi',
        content: {
          kind: 'midi',
          notes: [
            note('nte.l.0', 72, 0, 80, 0),
            note('nte.l.1', 74, 480, 80, 0),
            note('nte.l.2', 76, 960, 80, 0),
          ],
        },
      },
    ],
    harmony: { spans: [] },
    automation: [],
    relationships: [],
  };
}

describe('AI Project Editor', () => {
  const knowledge = createKnowledgeRuntime();
  const validator = createCorpusValidator({ knowledge });

  it('parses example instructions', () => {
    expect(parseEditInstruction('Make the drums punchier.')[0]?.kind).toBe(
      'punchier_drums',
    );
    expect(parseEditInstruction('Replace piano with synth.')[0]?.kind).toBe(
      'replace_instrument',
    );
    expect(parseEditInstruction('Add a counter melody.')[0]?.kind).toBe(
      'add_counter_melody',
    );
    expect(parseEditInstruction('Simplify the bass.')[0]?.kind).toBe(
      'simplify_bass',
    );
    expect(parseEditInstruction('Double the energy.')[0]?.kind).toBe(
      'scale_energy',
    );
  });

  it('makes drums punchier without touching bass notes', () => {
    const doc = multiTrackIdea();
    const bassBefore = JSON.stringify(
      doc.clips.find((c) => String(c.id) === 'clp.1'),
    );
    const result = applyNaturalLanguageEdit(doc, 'Make the drums punchier.', {
      at: '2026-07-25T00:00:00.000Z',
      skipProvenance: true,
    });
    expect(result.unchanged).toBe(false);
    expect(result.appliedOps.some((o) => o.kind === 'scale_velocities')).toBe(
      true,
    );
    const drumClip = result.document.clips.find((c) => String(c.id) === 'clp.0');
    expect(drumClip?.content.kind).toBe('midi');
    if (drumClip?.content.kind === 'midi') {
      expect(drumClip.content.notes[0]!.velocity).toBeGreaterThan(80);
    }
    expect(JSON.stringify(result.document.clips.find((c) => String(c.id) === 'clp.1'))).toBe(
      bassBefore,
    );
  });

  it('replaces piano instrument with synth only', () => {
    const doc = multiTrackIdea();
    const leadBefore = doc.tracks.find((t) => String(t.id) === 'trk.3')!;
    const result = applyNaturalLanguageEdit(doc, 'Replace piano with synth.', {
      skipProvenance: true,
    });
    const piano = result.document.tracks.find((t) => String(t.id) === 'trk.2')!;
    expect(String(piano.instrumentId)).toContain('synth');
    expect(piano.name).toBe('Synth');
    const lead = result.document.tracks.find((t) => String(t.id) === 'trk.3')!;
    expect(lead.instrumentId).toEqual(leadBefore.instrumentId);
    expect(lead.name).toBe(leadBefore.name);
  });

  it('adds a counter melody track without regenerating others', () => {
    const doc = multiTrackIdea();
    const trackCount = doc.tracks.length;
    const result = applyNaturalLanguageEdit(doc, 'Add a counter melody.', {
      skipProvenance: true,
    });
    expect(result.document.tracks.length).toBe(trackCount + 1);
    expect(
      result.document.tracks.some((t) => t.role === MusicalRole.CounterMelody),
    ).toBe(true);
    expect(result.document.clips.length).toBe(doc.clips.length + 1);
    // Original lead notes unchanged
    expect(JSON.stringify(result.document.clips.find((c) => String(c.id) === 'clp.3'))).toBe(
      JSON.stringify(doc.clips.find((c) => String(c.id) === 'clp.3')),
    );
  });

  it('simplifies bass by thinning notes only on bass clips', () => {
    const doc = multiTrackIdea();
    const drumNotesBefore =
      doc.clips.find((c) => String(c.id) === 'clp.0')!.content.kind === 'midi'
        ? doc.clips.find((c) => String(c.id) === 'clp.0')!.content.notes.length
        : 0;
    const result = applyNaturalLanguageEdit(doc, 'Simplify the bass.', {
      skipProvenance: true,
    });
    const bass = result.document.clips.find((c) => String(c.id) === 'clp.1')!;
    expect(bass.content.kind).toBe('midi');
    if (bass.content.kind === 'midi') {
      expect(bass.content.notes.length).toBeLessThan(6);
      expect(bass.content.notes.length).toBeGreaterThan(0);
    }
    const drums = result.document.clips.find((c) => String(c.id) === 'clp.0')!;
    if (drums.content.kind === 'midi') {
      expect(drums.content.notes.length).toBe(drumNotesBefore);
    }
  });

  it('doubles energy via velocity (+ optional tempo) across tracks', () => {
    const doc = multiTrackIdea();
    const result = applyNaturalLanguageEdit(doc, 'Double the energy.', {
      skipProvenance: true,
    });
    expect(result.appliedOps.some((o) => o.kind === 'scale_velocities')).toBe(
      true,
    );
    expect(result.document.timeline.defaultBpm).toBeGreaterThanOrEqual(120);
  });

  it('inverts ops for full reversibility', () => {
    const doc = multiTrackIdea();
    const result = applyNaturalLanguageEdit(doc, 'Make the drums punchier.', {
      skipProvenance: true,
    });
    const reverted = applyCorpusEditOps(result.document, result.inverseOps);
    const drumBefore = doc.clips.find((c) => String(c.id) === 'clp.0');
    const drumAfter = reverted.clips.find((c) => String(c.id) === 'clp.0');
    expect(JSON.stringify(drumAfter)).toEqual(JSON.stringify(drumBefore));
  });

  it('supports iterative session undo/redo', () => {
    const editor = createProjectEditor({ document: multiTrackIdea() });
    editor.edit('Make the drums punchier.', { skipProvenance: true });
    const afterPunch = editor.document!;
    editor.edit('Simplify the bass.', { skipProvenance: true });
    expect(editor.history.canUndo).toBe(true);

    const undone = editor.undo();
    expect(undone).not.toBeNull();
    // Back to punchier-only state (bass still dense)
    const bass = undone!.clips.find((c) => String(c.id) === 'clp.1')!;
    if (bass.content.kind === 'midi') {
      expect(bass.content.notes.length).toBe(6);
    }
    expect(JSON.stringify(undone!.clips.find((c) => String(c.id) === 'clp.0'))).toEqual(
      JSON.stringify(afterPunch.clips.find((c) => String(c.id) === 'clp.0')),
    );

    const redone = editor.redo();
    expect(redone).not.toBeNull();
    const bass2 = redone!.clips.find((c) => String(c.id) === 'clp.1')!;
    if (bass2.content.kind === 'midi') {
      expect(bass2.content.notes.length).toBeLessThan(6);
    }
  });

  it('keeps edited documents valid', () => {
    const result = applyNaturalLanguageEdit(
      multiTrackIdea(),
      'Add a counter melody.',
      { skipProvenance: true },
    );
    const validation = validator.validate({
      document: result.document,
      knowledge,
    });
    expect(validation.valid).toBe(true);
  });

  it('plans without applying', () => {
    const { plan } = planEdit(multiTrackIdea(), 'Replace piano with synth.');
    expect(plan.ops.length).toBe(1);
    expect(plan.ops[0]?.kind).toBe('set_instrument');
  });

  it('invertCorpusEditOps reverses order', () => {
    const { plan } = planEdit(multiTrackIdea(), 'Double the energy.');
    const inverse = invertCorpusEditOps(plan.ops);
    expect(inverse.length).toBe(plan.ops.length);
    expect(inverse[0]?.kind).toBe(plan.ops[plan.ops.length - 1]?.kind);
  });
});
