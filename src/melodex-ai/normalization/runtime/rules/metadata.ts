import type { CorpusDocument } from '../../../corpus/document/types';
import type { CorpusMetadata } from '../../../corpus/metadata/types';
import { asGenreId, asMoodId } from '../../../knowledge/primitives/ids';
import type { NormalizationContext } from '../../context/types';
import type { NormalizationRule } from '../../rules/types';
import { CoreNormalizationRuleId } from '../../rules/ruleIds';
import { CORE_NORMALIZATION_PROFILES } from '../../profile';
import { ValidationErrorCode } from '../../../validation/error/codes';
import type { ValidationError } from '../../../validation/error/types';
import { arraysEqualShallow, changed, transform, unchanged } from '../helpers';

function allows(profileId: string, kind: string): boolean {
  const profile = CORE_NORMALIZATION_PROFILES.find((p) => p.id === profileId);
  return (profile?.allowedDefaults as readonly string[] | undefined)?.includes(kind) ?? false;
}

export const defaultMoodAssignmentRule: NormalizationRule = {
  id: CoreNormalizationRuleId.DefaultMoodAssignment,
  description: 'When moodIds are empty, assign profile-documented default MoodIds only.',
  tags: ['metadata', 'defaults'],
  normalize(ctx: NormalizationContext) {
    const existing = ctx.document.metadata.moodIds;
    if (existing && existing.length > 0) {
      return unchanged(ctx.document);
    }
    if (!allows(String(ctx.profileId), 'metadata.moodIds')) {
      return unchanged(ctx.document);
    }
    const defaults = ctx.defaults?.moodIds;
    if (!defaults || defaults.length === 0) {
      return unchanged(ctx.document);
    }

    const warnings: ValidationError[] = [];
    const resolved = [];
    for (let i = 0; i < defaults.length; i++) {
      const id = defaults[i]!;
      if (!ctx.knowledge.getMood(id)) {
        warnings.push({
          code: ValidationErrorCode.UNKNOWN_MOOD,
          severity: 'warning',
          path: '/metadata/moodIds',
          message: `Default mood "${id}" missing from knowledge; skipped.`,
          ruleId: this.id,
        });
        continue;
      }
      resolved.push(id);
    }
    if (resolved.length === 0) {
      return warnings.length
        ? { document: ctx.document, transforms: [], warnings }
        : unchanged(ctx.document);
    }

    const metadata: CorpusMetadata = {
      ...ctx.document.metadata,
      moodIds: resolved.map((id) => asMoodId(String(id))),
    };
    const doc: CorpusDocument = { ...ctx.document, metadata };
    return changed(
      doc,
      [
        transform(
          this.id,
          '/metadata/moodIds',
          existing ?? null,
          resolved.map(String),
          'Filled documented default moodIds; no musical content invented.'
        ),
      ],
      warnings.length ? warnings : undefined
    );
  },
};

export const defaultGenreAssignmentRule: NormalizationRule = {
  id: CoreNormalizationRuleId.DefaultGenreAssignment,
  description: 'When genreIds are empty, assign profile-documented default GenreIds only.',
  tags: ['metadata', 'defaults'],
  normalize(ctx: NormalizationContext) {
    const existing = ctx.document.metadata.genreIds;
    if (existing && existing.length > 0) {
      return unchanged(ctx.document);
    }
    if (!allows(String(ctx.profileId), 'metadata.genreIds')) {
      return unchanged(ctx.document);
    }
    const defaults = ctx.defaults?.genreIds;
    if (!defaults || defaults.length === 0) {
      return unchanged(ctx.document);
    }

    const warnings: ValidationError[] = [];
    const resolved = [];
    for (let i = 0; i < defaults.length; i++) {
      const id = defaults[i]!;
      if (!ctx.knowledge.getGenre(id)) {
        warnings.push({
          code: ValidationErrorCode.UNKNOWN_GENRE,
          severity: 'warning',
          path: '/metadata/genreIds',
          message: `Default genre "${id}" missing from knowledge; skipped.`,
          ruleId: this.id,
        });
        continue;
      }
      resolved.push(id);
    }
    if (resolved.length === 0) {
      return warnings.length
        ? { document: ctx.document, transforms: [], warnings }
        : unchanged(ctx.document);
    }

    const metadata: CorpusMetadata = {
      ...ctx.document.metadata,
      genreIds: resolved.map((id) => asGenreId(String(id))),
    };
    const doc: CorpusDocument = { ...ctx.document, metadata };
    return changed(
      doc,
      [
        transform(
          this.id,
          '/metadata/genreIds',
          existing ?? null,
          resolved.map(String),
          'Filled documented default genreIds; no musical content invented.'
        ),
      ],
      warnings.length ? warnings : undefined
    );
  },
};

export const missingMetadataDefaultsRule: NormalizationRule = {
  id: CoreNormalizationRuleId.MissingMetadataDefaults,
  description:
    'Normalize metadata title whitespace; fill empty tags from extensions only when documented.',
  tags: ['metadata', 'defaults'],
  normalize(ctx: NormalizationContext) {
    const meta = ctx.document.metadata;
    const title = meta.title.trim();
    const titleChanged = title !== meta.title;

    // Sort tags deterministically when present (safe; no invention).
    let tags = meta.tags;
    let tagsChanged = false;
    if (tags && tags.length > 0) {
      const sorted = [...tags].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
      if (!arraysEqualShallow(tags, sorted)) {
        tags = sorted;
        tagsChanged = true;
      }
    }

    if (!titleChanged && !tagsChanged) {
      return unchanged(ctx.document);
    }

    const metadata: CorpusMetadata = { ...meta, title };
    if (tagsChanged && tags) {
      metadata.tags = tags;
    }
    const doc: CorpusDocument = { ...ctx.document, metadata };
    const transforms = [];
    if (titleChanged) {
      transforms.push(
        transform(this.id, '/metadata/title', meta.title, title, 'Trimmed metadata title.')
      );
    }
    if (tagsChanged) {
      transforms.push(
        transform(this.id, '/metadata/tags', meta.tags, tags, 'Sorted metadata tags lexicographically.')
      );
    }
    return changed(doc, transforms);
  },
};
