import type { CorpusDocument } from '../../../corpus/document/types';
import type { NormalizationContext } from '../../context/types';
import type { NormalizationRule } from '../../rules/types';
import { arraysEqualShallow, changed, cmpStr, transform, unchanged } from '../helpers';

export const STABLE_COLLECTION_ORDERING_RULE_ID = 'core.stable_collection_ordering';

export const stableCollectionOrderingRule: NormalizationRule = {
  id: STABLE_COLLECTION_ORDERING_RULE_ID,
  description: 'Sort relationships, automation, and harmony spans for stable serialization.',
  tags: ['document'],
  normalize(ctx: NormalizationContext) {
    const doc = ctx.document;
    const relationships = [...doc.relationships].sort((a, b) =>
      cmpStr(String(a.id), String(b.id))
    );
    const automation = [...doc.automation].sort((a, b) => cmpStr(String(a.id), String(b.id)));
    const spans = [...doc.harmony.spans].sort((a, b) => {
      if (a.span.startTick !== b.span.startTick) return a.span.startTick - b.span.startTick;
      return cmpStr(String(a.id), String(b.id));
    });

    const relSame = arraysEqualShallow(doc.relationships, relationships);
    const autoSame = arraysEqualShallow(doc.automation, automation);
    const harmSame = arraysEqualShallow(doc.harmony.spans, spans);
    if (relSame && autoSame && harmSame) {
      return unchanged(doc);
    }

    const next: CorpusDocument = {
      ...doc,
      relationships,
      automation,
      harmony: { spans },
    };
    const transforms = [];
    if (!relSame) {
      transforms.push(
        transform(
          this.id,
          '/relationships',
          doc.relationships.map((e) => String(e.id)),
          relationships.map((e) => String(e.id)),
          'Sorted relationships by id for stable serialization.'
        )
      );
    }
    if (!autoSame) {
      transforms.push(
        transform(
          this.id,
          '/automation',
          doc.automation.map((a) => String(a.id)),
          automation.map((a) => String(a.id)),
          'Sorted automation lanes by id for stable serialization.'
        )
      );
    }
    if (!harmSame) {
      transforms.push(
        transform(
          this.id,
          '/harmony/spans',
          doc.harmony.spans.map((s) => String(s.id)),
          spans.map((s) => String(s.id)),
          'Sorted harmony spans by startTick then id.'
        )
      );
    }
    return changed(next, transforms);
  },
};
