import type { CorpusDocument } from '../../../corpus/document/types';
import type { CorpusTimeline } from '../../../corpus/timeline/types';
import type { NormalizationContext } from '../../context/types';
import type { NormalizationRule } from '../../rules/types';
import { CoreNormalizationRuleId } from '../../rules/ruleIds';
import { CORE_NORMALIZATION_PROFILES } from '../../profile';
import { NormalizationProfileId } from '../../profile/types';
import { changed, transform, unchanged } from '../helpers';

function profileAllowsDefaultBpm(profileId: string): boolean {
  const profile = CORE_NORMALIZATION_PROFILES.find((p) => p.id === profileId);
  return profile?.allowedDefaults?.includes('timeline.defaultBpm') ?? false;
}

export const tempoNormalizationRule: NormalizationRule = {
  id: CoreNormalizationRuleId.TempoNormalization,
  description:
    'Ensure tempo map canonical form (span at tick 0 or defaultBpm from documented defaults).',
  tags: ['timeline'],
  normalize(ctx: NormalizationContext) {
    const tl = ctx.document.timeline;
    const hasZero = tl.tempoSpans.some((s) => s.startTick === 0 && s.bpm > 0);
    const hasDefault =
      typeof tl.defaultBpm === 'number' && Number.isFinite(tl.defaultBpm) && tl.defaultBpm > 0;

    if (hasZero || hasDefault) {
      return unchanged(ctx.document);
    }

    const defaultBpm = ctx.defaults?.defaultBpm;
    if (
      typeof defaultBpm === 'number' &&
      defaultBpm > 0 &&
      profileAllowsDefaultBpm(String(ctx.profileId))
    ) {
      const timeline: CorpusTimeline = { ...tl, defaultBpm };
      const doc: CorpusDocument = { ...ctx.document, timeline };
      return changed(doc, [
        transform(
          this.id,
          '/timeline/defaultBpm',
          tl.defaultBpm ?? null,
          defaultBpm,
          'Filled documented defaultBpm; no musical events invented.'
        ),
      ]);
    }

    // Inference/training without defaults: still no-op (do not invent tempo).
    if (ctx.profileId === NormalizationProfileId.Editing) {
      return unchanged(ctx.document);
    }
    return unchanged(ctx.document);
  },
};
