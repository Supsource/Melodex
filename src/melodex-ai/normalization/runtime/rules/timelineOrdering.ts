import type { CorpusDocument } from '../../../corpus/document/types';
import type { CorpusTimeline } from '../../../corpus/timeline/types';
import type { NormalizationContext } from '../../context/types';
import type { NormalizationRule } from '../../rules/types';
import { arraysEqualShallow, changed, cmpStr, transform, unchanged } from '../helpers';

export const TIMELINE_ORDERING_RULE_ID = 'core.timeline_ordering';

export const timelineOrderingRule: NormalizationRule = {
  id: TIMELINE_ORDERING_RULE_ID,
  description: 'Sort tempoSpans, meterSpans, and regions into canonical timeline order.',
  tags: ['timeline'],
  normalize(ctx: NormalizationContext) {
    const tl = ctx.document.timeline;
    const tempoSpans = [...tl.tempoSpans].sort((a, b) => a.startTick - b.startTick);
    const meterSpans = [...tl.meterSpans].sort((a, b) => a.startTick - b.startTick);
    const regions = [...tl.regions].sort((a, b) => {
      if (a.span.startTick !== b.span.startTick) return a.span.startTick - b.span.startTick;
      return cmpStr(String(a.id), String(b.id));
    });

    const tempoSame = arraysEqualShallow(tl.tempoSpans, tempoSpans);
    const meterSame = arraysEqualShallow(tl.meterSpans, meterSpans);
    const regionSame = arraysEqualShallow(tl.regions, regions);
    if (tempoSame && meterSame && regionSame) {
      return unchanged(ctx.document);
    }

    const timeline: CorpusTimeline = {
      ...tl,
      tempoSpans,
      meterSpans,
      regions,
    };
    const doc: CorpusDocument = { ...ctx.document, timeline };
    const transforms = [];
    if (!tempoSame) {
      transforms.push(
        transform(
          this.id,
          '/timeline/tempoSpans',
          tl.tempoSpans.map((s) => s.startTick),
          tempoSpans.map((s) => s.startTick),
          'Sorted tempoSpans by startTick.'
        )
      );
    }
    if (!meterSame) {
      transforms.push(
        transform(
          this.id,
          '/timeline/meterSpans',
          tl.meterSpans.map((s) => s.startTick),
          meterSpans.map((s) => s.startTick),
          'Sorted meterSpans by startTick.'
        )
      );
    }
    if (!regionSame) {
      transforms.push(
        transform(
          this.id,
          '/timeline/regions',
          tl.regions.map((r) => String(r.id)),
          regions.map((r) => String(r.id)),
          'Sorted regions by startTick then id.'
        )
      );
    }
    return changed(doc, transforms);
  },
};
