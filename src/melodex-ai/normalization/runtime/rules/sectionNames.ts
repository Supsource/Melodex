import type { ArrangementRegion } from '../../../corpus/timeline/types';
import type { CorpusDocument } from '../../../corpus/document/types';
import type { NormalizationContext } from '../../context/types';
import type { NormalizationRule } from '../../rules/types';
import { CoreNormalizationRuleId } from '../../rules/ruleIds';
import { changed, transform, unchanged } from '../helpers';

const KIND_SET = new Set([
  'intro',
  'verse',
  'pre_chorus',
  'chorus',
  'bridge',
  'breakdown',
  'drop',
  'outro',
  'fill',
  'other',
]);

export const canonicalSectionNamesRule: NormalizationRule = {
  id: CoreNormalizationRuleId.CanonicalSectionNames,
  description:
    'Map free-form arrangement region names/kinds to canonical ArrangementRegionKind values via documented aliases.',
  tags: ['timeline', 'sections'],
  normalize(ctx: NormalizationContext) {
    const aliases = ctx.defaults?.sectionNameAliases;
    const regions = ctx.document.timeline.regions;
    if (regions.length === 0) {
      return unchanged(ctx.document);
    }

    const transforms = [];
    let any = false;
    const next: ArrangementRegion[] = new Array(regions.length);

    for (let i = 0; i < regions.length; i++) {
      const region = regions[i]!;
      next[i] = region;
      const nameKey = region.name?.trim().toLowerCase();
      const mapped =
        (nameKey && aliases?.[nameKey]) ||
        (aliases?.[region.kind]) ||
        undefined;
      if (!mapped || !KIND_SET.has(mapped) || mapped === region.kind) {
        continue;
      }
      any = true;
      next[i] = { ...region, kind: mapped as ArrangementRegion['kind'] };
      transforms.push(
        transform(
          this.id,
          `/timeline/regions/${i}/kind`,
          region.kind,
          mapped,
          'Canonicalized section kind via documented alias.'
        )
      );
    }

    if (!any) return unchanged(ctx.document);
    const doc: CorpusDocument = {
      ...ctx.document,
      timeline: { ...ctx.document.timeline, regions: next },
    };
    return changed(doc, transforms);
  },
};
