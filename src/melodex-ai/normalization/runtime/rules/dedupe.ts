import type { CorpusClip } from '../../../corpus/clips/types';
import type { CorpusDocument } from '../../../corpus/document/types';
import type { CorpusMetadata } from '../../../corpus/metadata/types';
import type { NormalizationContext } from '../../context/types';
import type { NormalizationRule } from '../../rules/types';
import { arraysEqualShallow, changed, dedupePreserveOrder, transform, unchanged } from '../helpers';

export const DEDUPE_IDS_RULE_ID = 'core.dedupe_ids';

export const dedupeIdsRule: NormalizationRule = {
  id: DEDUPE_IDS_RULE_ID,
  description: 'Remove duplicate genre/mood/tag/technique ids while preserving first occurrence order.',
  tags: ['metadata', 'clips'],
  normalize(ctx: NormalizationContext) {
    const transforms = [];
    let doc = ctx.document;
    let any = false;

    const meta = doc.metadata;
    let metadata: CorpusMetadata = meta;

    if (meta.genreIds && meta.genreIds.length > 0) {
      const deduped = dedupePreserveOrder(meta.genreIds, (g) => String(g));
      if (!arraysEqualShallow(meta.genreIds, deduped)) {
        any = true;
        transforms.push(
          transform(
            this.id,
            '/metadata/genreIds',
            meta.genreIds.map(String),
            deduped.map(String),
            'Removed duplicate genreIds.'
          )
        );
        metadata = { ...metadata, genreIds: deduped };
      }
    }
    if (meta.moodIds && meta.moodIds.length > 0) {
      const deduped = dedupePreserveOrder(meta.moodIds, (m) => String(m));
      if (!arraysEqualShallow(meta.moodIds, deduped)) {
        any = true;
        transforms.push(
          transform(
            this.id,
            '/metadata/moodIds',
            meta.moodIds.map(String),
            deduped.map(String),
            'Removed duplicate moodIds.'
          )
        );
        metadata = { ...metadata, moodIds: deduped };
      }
    }
    if (meta.tags && meta.tags.length > 0) {
      const deduped = dedupePreserveOrder(meta.tags, (t) => t);
      if (!arraysEqualShallow(meta.tags, deduped)) {
        any = true;
        transforms.push(
          transform(this.id, '/metadata/tags', meta.tags, deduped, 'Removed duplicate tags.')
        );
        metadata = { ...metadata, tags: deduped };
      }
    }

    if (metadata !== meta) {
      doc = { ...doc, metadata };
    }

    const clips = doc.clips;
    const nextClips: CorpusClip[] = new Array(clips.length);
    for (let i = 0; i < clips.length; i++) {
      const clip = clips[i]!;
      nextClips[i] = clip;
      const content = clip.content;
      if (content.kind !== 'midi' && content.kind !== 'hybrid') continue;
      if (!content.techniqueIds || content.techniqueIds.length === 0) continue;
      const deduped = dedupePreserveOrder(content.techniqueIds, (t) => String(t));
      if (arraysEqualShallow(content.techniqueIds, deduped)) continue;
      any = true;
      const newContent =
        content.kind === 'midi'
          ? { ...content, techniqueIds: deduped }
          : { ...content, techniqueIds: deduped };
      nextClips[i] = { ...clip, content: newContent };
      transforms.push(
        transform(
          this.id,
          `/clips/${i}/content/techniqueIds`,
          content.techniqueIds.map(String),
          deduped.map(String),
          'Removed duplicate techniqueIds.'
        )
      );
    }

    if (any && nextClips.some((c, i) => c !== clips[i])) {
      doc = { ...doc, clips: nextClips };
    }

    if (!any) return unchanged(ctx.document);
    return changed(doc, transforms);
  },
};
