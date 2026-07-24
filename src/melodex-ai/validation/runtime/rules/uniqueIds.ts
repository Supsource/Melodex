import type { ValidationContext } from '../../context/types';
import { ValidationErrorCode } from '../../error/codes';
import type { ValidationError } from '../../error/types';
import type { ValidationRule } from '../../rules/types';
import { CoreValidationRuleId } from '../../rules/ruleIds';
import { issue } from '../helpers';

export const uniqueIdsRule: ValidationRule = {
  id: CoreValidationRuleId.UniqueIds,
  description: 'Track, clip, region, and edge ids are unique within the document.',
  tags: ['document'],
  check(ctx: ValidationContext): readonly ValidationError[] {
    const out: ValidationError[] = [];
    const ruleId = this.id;
    const { tracks, clips, timeline, relationships } = ctx.document;

    const trackSeen = new Set<string>();
    for (let i = 0; i < tracks.length; i++) {
      const id = String(tracks[i]!.id);
      if (trackSeen.has(id)) {
        out.push(
          issue(
            ValidationErrorCode.DUPLICATE_TRACK_ID,
            `/tracks/${i}/id`,
            `Duplicate track id "${id}".`,
            { ruleId, suggestion: 'Ensure each track id is unique.' }
          )
        );
      } else {
        trackSeen.add(id);
      }
    }

    const clipSeen = new Set<string>();
    for (let i = 0; i < clips.length; i++) {
      const id = String(clips[i]!.id);
      if (clipSeen.has(id)) {
        out.push(
          issue(
            ValidationErrorCode.DUPLICATE_CLIP_ID,
            `/clips/${i}/id`,
            `Duplicate clip id "${id}".`,
            { ruleId, suggestion: 'Ensure each clip id is unique.' }
          )
        );
      } else {
        clipSeen.add(id);
      }
    }

    const regionSeen = new Set<string>();
    const regions = timeline.regions;
    for (let i = 0; i < regions.length; i++) {
      const id = String(regions[i]!.id);
      if (regionSeen.has(id)) {
        out.push(
          issue(
            ValidationErrorCode.UNSPECIFIED,
            `/timeline/regions/${i}/id`,
            `Duplicate region id "${id}".`,
            { ruleId }
          )
        );
      } else {
        regionSeen.add(id);
      }
    }

    const edgeSeen = new Set<string>();
    for (let i = 0; i < relationships.length; i++) {
      const id = String(relationships[i]!.id);
      if (edgeSeen.has(id)) {
        out.push(
          issue(
            ValidationErrorCode.INVALID_CORPUS_EDGE,
            `/relationships/${i}/id`,
            `Duplicate relationship edge id "${id}".`,
            { ruleId }
          )
        );
      } else {
        edgeSeen.add(id);
      }
    }

    return out;
  },
};
