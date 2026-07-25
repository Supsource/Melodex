import type { CorpusClip } from '../../../corpus/clips/types';
import type { CorpusDocument } from '../../../corpus/document/types';
import type { NormalizationContext } from '../../context/types';
import type { NormalizationRule } from '../../rules/types';
import { CoreNormalizationRuleId } from '../../rules/ruleIds';
import { arraysEqualShallow, changed, cmpStr, transform, unchanged } from '../helpers';

export const clipOrderingRule: NormalizationRule = {
  id: CoreNormalizationRuleId.ClipOrdering,
  description: 'Sort flat clips by track order then startTick then id.',
  tags: ['clips'],
  normalize(ctx: NormalizationContext) {
    const { clips, tracks } = ctx.document;
    if (clips.length === 0) {
      return unchanged(ctx.document);
    }

    const trackOrder = new Map<string, number>();
    for (let i = 0; i < tracks.length; i++) {
      trackOrder.set(String(tracks[i]!.id), tracks[i]!.order);
    }

    const sorted = [...clips].sort((a, b) => {
      const oa = trackOrder.get(String(a.trackId)) ?? Number.MAX_SAFE_INTEGER;
      const ob = trackOrder.get(String(b.trackId)) ?? Number.MAX_SAFE_INTEGER;
      if (oa !== ob) return oa - ob;
      if (a.startTick !== b.startTick) return a.startTick - b.startTick;
      return cmpStr(String(a.id), String(b.id));
    });

    if (arraysEqualShallow(clips, sorted)) {
      return unchanged(ctx.document);
    }

    const before = clips.map((c) => String(c.id));
    const after = sorted.map((c) => String(c.id));
    const doc: CorpusDocument = { ...ctx.document, clips: sorted as CorpusClip[] };
    return changed(doc, [
      transform(
        this.id,
        '/clips',
        before,
        after,
        'Sorted clips by owning track order, startTick, then clip id.'
      ),
    ]);
  },
};
