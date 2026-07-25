import type { CorpusDocument } from '../../corpus/document/types';
import type { PrettyPrintOptions } from '../api/types';
import type { DiagnosticsSummary } from '../diagnostics/types';
import type { CorpusDiff } from '../diff/types';
import type { KnowledgeRefsInspection, ProjectInspection } from '../inspection/types';
import type { CorpusIndex } from './indexDocument';
import { asTrackKey } from './indexDocument';
import { inspectKnowledgeRefs, inspectMetadata, inspectTimeline } from './inspect';

function section(title: string, lines: string[]): string[] {
  return [`## ${title}`, ...lines, ''];
}

/** Human-readable corpus dump for debugging. */
export function prettyPrintCorpus(
  document: CorpusDocument,
  index: CorpusIndex,
  project: ProjectInspection,
  diagnostics: DiagnosticsSummary,
  options: PrettyPrintOptions = {}
): string {
  const includeNotes = options.includeNotes !== false;
  const maxNotes = options.maxNotesPerClip ?? 32;
  const includeDiagnostics = options.includeDiagnostics !== false;
  const includeKnowledgeRefs = options.includeKnowledgeRefs !== false;

  const lines: string[] = [
    `# Corpus Explorer: ${String(document.id)}`,
    `title: ${document.metadata.title}`,
    `schema: corpus=${document.schema.corpusSchemaVersion} knowledge=${document.schema.knowledgeSchemaVersion}`,
    `counts: tracks=${project.trackCount} clips=${project.clipCount} notes=${project.noteCount} harmony=${project.harmonySpanCount}`,
    `timeline: ppq=${project.ppq} lengthTicks=${project.durationTicks ?? 'n/a'}`,
    '',
  ];

  const meta = inspectMetadata(document);
  lines.push(
    ...section('Metadata', [
      `genres: ${meta.genreIds.map(String).join(', ') || '(none)'}`,
      `moods: ${meta.moodIds.map(String).join(', ') || '(none)'}`,
      `tags: ${meta.tags.join(', ') || '(none)'}`,
      `provenance.source: ${document.provenance.source}`,
      `provenance.sourceItemId: ${document.provenance.sourceItemId ?? '(none)'}`,
    ])
  );

  const timeline = inspectTimeline(document);
  lines.push(
    ...section('Timeline', [
      `tempoSpans: ${timeline.tempoSpanCount}`,
      `meterSpans: ${timeline.meterSpanCount}`,
      `regions: ${timeline.regionCount} [${timeline.regionKinds.join(', ')}]`,
      ...document.timeline.tempoSpans.slice(0, 8).map(
        (t, i) =>
          `  tempo[${i}]: tick=${t.startTick} bpm=${t.bpm}${t.endTick !== undefined ? ` end=${t.endTick}` : ''}`
      ),
    ])
  );

  const trackLines: string[] = [];
  for (const track of document.tracks) {
    const loc = index.tracksById.get(asTrackKey(track.id));
    trackLines.push(
      `track ${String(track.id)} order=${track.order} role=${track.role} instrument=${track.instrumentId === null ? 'null' : String(track.instrumentId)} name="${track.name}" clips=${loc?.clipCount ?? 0}`
    );
    const clips = index.clipsByTrackId.get(asTrackKey(track.id)) ?? [];
    for (const clip of clips) {
      trackLines.push(
        `  clip ${String(clip.clipId)} kind=${clip.kind} start=${clip.startTick} len=${clip.lengthTicks} notes=${clip.noteCount}`
      );
      if (includeNotes) {
        const notes = index.notesByClipId.get(String(clip.clipId)) ?? [];
        for (const note of notes.slice(0, maxNotes)) {
          trackLines.push(
            `    note ${String(note.noteId)} pitch=${note.pitch} vel=${note.velocity} start=${note.startTick} dur=${note.durationTicks}`
          );
        }
        if (notes.length > maxNotes) {
          trackLines.push(`    … +${notes.length - maxNotes} more notes`);
        }
      }
    }
  }
  lines.push(...section('Tracks / Clips / Notes', trackLines));

  if (document.harmony.spans.length > 0) {
    lines.push(
      ...section(
        'Harmony',
        document.harmony.spans.map(
          (s, i) =>
            `  span[${i}] ${String(s.id)} start=${s.span.startTick} len=${s.span.lengthTicks} chord=${s.chordId ? String(s.chordId) : '-'} key=${s.keyId ? String(s.keyId) : '-'}`
        )
      )
    );
  }

  if (includeKnowledgeRefs) {
    const refs: KnowledgeRefsInspection = inspectKnowledgeRefs(document);
    lines.push(
      ...section('Knowledge refs', [
        `instruments: ${refs.instrumentIds.join(', ') || '(none)'}`,
        `roles: ${refs.roles.join(', ') || '(none)'}`,
        `genres: ${refs.genreIds.join(', ') || '(none)'}`,
        `moods: ${refs.moodIds.join(', ') || '(none)'}`,
        `chords: ${refs.chordIds.join(', ') || '(none)'}`,
        `timeSignatures: ${refs.timeSignatureIds.join(', ') || '(none)'}`,
        `techniques: ${refs.techniqueIds.join(', ') || '(none)'}`,
      ])
    );
  }

  if (includeDiagnostics) {
    const d = diagnostics;
    lines.push(
      ...section('Diagnostics', [
        `validation: present=${d.validation.present} valid=${d.validation.valid ?? 'n/a'} errors=${d.validation.errorCount} warnings=${d.validation.warningCount}`,
        d.validation.codes.length
          ? `  codes: ${d.validation.codes.join(', ')}`
          : '  codes: (none)',
        `normalization: present=${d.normalization.present} transforms=${d.normalization.transformCount} warnings=${d.normalization.warningCount}`,
        d.normalization.ruleIds.length
          ? `  rules: ${d.normalization.ruleIds.join(', ')}`
          : '  rules: (none)',
        `analytics: present=${d.analytics.present} notes=${d.analytics.noteCount ?? 'n/a'} qualityFindings=${d.analytics.qualityFindingCount ?? 'n/a'}`,
      ])
    );
  }

  return lines.join('\n').trimEnd() + '\n';
}

/** Human-readable corpus diff report. */
export function prettyPrintDiff(diff: CorpusDiff): string {
  const s = diff.summary;
  const lines: string[] = [
    `# Corpus Diff: ${diff.leftDocumentId} → ${diff.rightDocumentId}`,
    `summary: total=${s.total} notes(+${s.addedNotes}/-${s.removedNotes}/~${s.changedNotes}) clips(+${s.addedClips}/-${s.removedClips}/~${s.changedClips}) metadata=${s.metadataChanges} tracks=${s.trackChanges}`,
    '',
  ];
  for (const e of diff.entries) {
    lines.push(`[${e.kind}] ${e.path}: ${e.message}`);
  }
  if (diff.entries.length === 0) {
    lines.push('(no differences)');
  }
  return lines.join('\n') + '\n';
}
