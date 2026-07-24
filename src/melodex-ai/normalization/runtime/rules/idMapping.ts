import type { CorpusDocument } from '../../../corpus/document/types';
import type { CorpusTrack } from '../../../corpus/tracks/types';
import { asInstrumentId } from '../../../knowledge/primitives/ids';
import { MusicalRole } from '../../../knowledge/roles/types';
import type { NormalizationContext } from '../../context/types';
import type { NormalizationRule } from '../../rules/types';
import { CoreNormalizationRuleId } from '../../rules/ruleIds';
import { ValidationErrorCode } from '../../../validation/error/codes';
import type { ValidationError } from '../../../validation/error/types';
import { changed, transform, unchanged } from '../helpers';

const ROLE_VALUES = new Set<string>(Object.values(MusicalRole));

export const instrumentIdMappingRule: NormalizationRule = {
  id: CoreNormalizationRuleId.InstrumentIdMapping,
  description: 'Rewrite legacy / alias instrument ids to Knowledge Layer InstrumentIds.',
  tags: ['knowledge', 'tracks'],
  normalize(ctx: NormalizationContext) {
    const aliases = ctx.defaults?.instrumentIdAliases;
    if (!aliases) {
      return unchanged(ctx.document);
    }
    const tracks = ctx.document.tracks;
    const transforms = [];
    const warnings: ValidationError[] = [];
    let any = false;
    const next: CorpusTrack[] = new Array(tracks.length);

    for (let i = 0; i < tracks.length; i++) {
      const track = tracks[i]!;
      next[i] = track;
      if (track.instrumentId === null) continue;
      const key = String(track.instrumentId);
      const mapped = aliases[key];
      if (!mapped || mapped === key) continue;
      const target = asInstrumentId(mapped);
      if (!ctx.knowledge.getInstrument(target)) {
        warnings.push({
          code: ValidationErrorCode.UNKNOWN_INSTRUMENT,
          severity: 'warning',
          path: `/tracks/${i}/instrumentId`,
          message: `Alias target "${mapped}" is not in the knowledge registry; left unchanged.`,
          ruleId: this.id,
        });
        continue;
      }
      any = true;
      next[i] = { ...track, instrumentId: target };
      transforms.push(
        transform(
          this.id,
          `/tracks/${i}/instrumentId`,
          key,
          mapped,
          'Mapped instrument id via documented alias.'
        )
      );
    }

    if (!any) {
      return warnings.length ? { document: ctx.document, transforms: [], warnings } : unchanged(ctx.document);
    }
    const doc: CorpusDocument = { ...ctx.document, tracks: next };
    return changed(doc, transforms, warnings.length ? warnings : undefined);
  },
};

export const roleMappingRule: NormalizationRule = {
  id: CoreNormalizationRuleId.RoleMapping,
  description: 'Rewrite legacy role labels to MusicalRole canonical values.',
  tags: ['knowledge', 'tracks'],
  normalize(ctx: NormalizationContext) {
    const aliases = ctx.defaults?.roleAliases;
    if (!aliases) {
      return unchanged(ctx.document);
    }
    const tracks = ctx.document.tracks;
    const transforms = [];
    let any = false;
    const next: CorpusTrack[] = new Array(tracks.length);

    for (let i = 0; i < tracks.length; i++) {
      const track = tracks[i]!;
      next[i] = track;
      const key = String(track.role);
      const mapped = aliases[key];
      if (!mapped || mapped === key) continue;
      if (!ROLE_VALUES.has(mapped) || !ctx.knowledge.getRole(mapped as MusicalRole)) {
        continue;
      }
      any = true;
      next[i] = { ...track, role: mapped as MusicalRole };
      transforms.push(
        transform(this.id, `/tracks/${i}/role`, key, mapped, 'Mapped role via documented alias.')
      );
    }

    if (!any) return unchanged(ctx.document);
    return changed({ ...ctx.document, tracks: next }, transforms);
  },
};
