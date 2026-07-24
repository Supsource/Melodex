import type { CorpusDocument } from '../../../corpus/document/types';
import type { CorpusTrack } from '../../../corpus/tracks/types';
import type { NormalizationContext } from '../../context/types';
import type { NormalizationRule } from '../../rules/types';
import { CoreNormalizationRuleId } from '../../rules/ruleIds';
import { arraysEqualShallow, changed, cmpStr, transform, unchanged } from '../helpers';

export const trackOrderingRule: NormalizationRule = {
  id: CoreNormalizationRuleId.TrackOrdering,
  description: 'Sort tracks by order field and reindex order densely (0..n-1).',
  tags: ['tracks'],
  normalize(ctx: NormalizationContext) {
    const tracks = ctx.document.tracks;
    if (tracks.length === 0) {
      return unchanged(ctx.document);
    }

    const sorted = [...tracks].sort((a, b) => {
      if (a.order !== b.order) return a.order - b.order;
      return cmpStr(String(a.id), String(b.id));
    });

    let needsReindex = false;
    for (let i = 0; i < sorted.length; i++) {
      if (sorted[i]!.order !== i) {
        needsReindex = true;
        break;
      }
    }

    const sameOrder = arraysEqualShallow(tracks, sorted) && !needsReindex;
    if (sameOrder) {
      return unchanged(ctx.document);
    }

    const reindexed: CorpusTrack[] = sorted.map((t, i) =>
      t.order === i ? t : { ...t, order: i }
    );

    const before = tracks.map((t) => ({ id: String(t.id), order: t.order }));
    const after = reindexed.map((t) => ({ id: String(t.id), order: t.order }));

    const doc: CorpusDocument = { ...ctx.document, tracks: reindexed };
    return changed(doc, [
      transform(
        this.id,
        '/tracks',
        before,
        after,
        'Sorted tracks by order then id; reindexed order to 0..n-1.'
      ),
    ]);
  },
};
