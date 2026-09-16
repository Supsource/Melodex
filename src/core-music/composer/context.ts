import type { SongIntent } from '../types/song';
import type {
  CompositionMode,
  ComposerCoverageEntry,
  ComposerCoverageSource,
  ComposerFallback,
  ComposerGenerationContext,
  ComposerIssue,
  ComposerTrackId,
} from './types';

export function resolveCompositionMode(mode: CompositionMode | undefined): CompositionMode {
  if (mode === 'llm_composed' || mode === 'hybrid' || mode === 'algorithmic') {
    return mode;
  }
  return 'algorithmic';
}

export function getComposerGenerationContext(intent: SongIntent): ComposerGenerationContext {
  if (!intent.composerIssues) intent.composerIssues = [];
  if (!intent.composerFallbacks) intent.composerFallbacks = [];
  if (!intent.composerCoverage) intent.composerCoverage = [];
  return {
    issues: intent.composerIssues,
    fallbacks: intent.composerFallbacks,
    coverage: intent.composerCoverage,
  };
}

export function recordIssue(ctx: ComposerGenerationContext, issue: ComposerIssue): void {
  ctx.issues.push(issue);
}

export function recordFallback(
  ctx: ComposerGenerationContext,
  sectionId: string,
  track: ComposerTrackId,
  reason: string,
): void {
  ctx.fallbacks.push({ sectionId, track, reason });
}

export function recordCoverage(
  ctx: ComposerGenerationContext,
  sectionId: string,
  track: ComposerTrackId,
  source: ComposerCoverageSource,
): void {
  ctx.coverage.push({ sectionId, track, source });
}

export function composerMetadataFromContext(ctx: ComposerGenerationContext): {
  composerIssues: ComposerIssue[];
  composerFallbacks: ComposerFallback[];
  composerCoverage: ComposerCoverageEntry[];
} {
  return {
    composerIssues: ctx.issues,
    composerFallbacks: ctx.fallbacks,
    composerCoverage: ctx.coverage,
  };
}
