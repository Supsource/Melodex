import type { GenNote } from '../types/note';
import type { InstrumentRole, SectionIntent, SongIntent } from '../types/song';
import { compilePhraseForSection, composerTrackForRole, lookupPhrase } from './compile';
import {
  getComposerGenerationContext,
  recordCoverage,
  recordFallback,
  recordIssue,
  resolveCompositionMode,
} from './context';
import type { ComposerCoverageSource } from './types';

export interface ResolveRoleNotesParams {
  intent: SongIntent;
  section: SectionIntent;
  role: InstrumentRole['role'];
  channel: number;
  generateAlgorithmic: () => GenNote[];
}

export interface ResolveRoleNotesResult {
  notes: GenNote[];
  source: ComposerCoverageSource;
}

export function resolveRoleNotes(params: ResolveRoleNotesParams): ResolveRoleNotesResult {
  const mode = resolveCompositionMode(params.intent.compositionMode);
  const track = composerTrackForRole(params.role);

  if (mode === 'algorithmic' || !track) {
    return { notes: params.generateAlgorithmic(), source: 'algorithmic' };
  }

  const ctx = getComposerGenerationContext(params.intent);
  const phrase = lookupPhrase(params.intent.composerScore, params.section.id, track);

  if (!phrase) {
    const notes = params.generateAlgorithmic();
    if (mode === 'llm_composed') {
      recordFallback(ctx, params.section.id, track, 'missing_phrase');
      recordCoverage(ctx, params.section.id, track, 'fallback');
      return { notes, source: 'fallback' };
    }
    recordCoverage(ctx, params.section.id, track, 'algorithmic');
    return { notes, source: 'algorithmic' };
  }

  const compiled = compilePhraseForSection(phrase, params.section.length, track, {
    sectionId: params.section.id,
    channel: params.channel,
    key: params.intent.key,
  });
  for (const issue of compiled.issues) {
    recordIssue(ctx, issue);
  }

  if (!compiled.valid) {
    const notes = params.generateAlgorithmic();
    const reason = compiled.issues.find((issue) => issue.severity === 'syntax')?.message ?? 'invalid_phrase';
    recordFallback(ctx, params.section.id, track, reason);
    recordCoverage(ctx, params.section.id, track, 'fallback');
    return { notes, source: 'fallback' };
  }

  recordCoverage(ctx, params.section.id, track, 'composer');
  return { notes: compiled.notes, source: 'composer' };
}
