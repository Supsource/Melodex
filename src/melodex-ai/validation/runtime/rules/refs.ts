import type { ValidationContext } from '../../context/types';
import { ValidationErrorCode } from '../../error/codes';
import type { ValidationError } from '../../error/types';
import type { ValidationRule } from '../../rules/types';
import { CoreValidationRuleId } from '../../rules/ruleIds';
import { issue } from '../helpers';

export const trackRefsResolveRule: ValidationRule = {
  id: CoreValidationRuleId.TrackRefsResolve,
  description: 'Clip trackId, regionId, and relationship/automation refs resolve.',
  tags: ['clips', 'tracks', 'relationships'],
  check(ctx: ValidationContext): readonly ValidationError[] {
    const out: ValidationError[] = [];
    const ruleId = this.id;
    const doc = ctx.document;

    const trackIds = new Set<string>();
    for (let i = 0; i < doc.tracks.length; i++) {
      trackIds.add(String(doc.tracks[i]!.id));
    }
    const clipIds = new Set<string>();
    for (let i = 0; i < doc.clips.length; i++) {
      clipIds.add(String(doc.clips[i]!.id));
    }
    const regionIds = new Set<string>();
    for (let i = 0; i < doc.timeline.regions.length; i++) {
      regionIds.add(String(doc.timeline.regions[i]!.id));
    }

    for (let i = 0; i < doc.clips.length; i++) {
      const clip = doc.clips[i]!;
      if (!trackIds.has(String(clip.trackId))) {
        out.push(
          issue(
            ValidationErrorCode.UNKNOWN_TRACK_REF,
            `/clips/${i}/trackId`,
            `Clip references unknown track "${clip.trackId}".`,
            { ruleId, suggestion: 'Point trackId at an existing tracks[].id.' }
          )
        );
      }
      if (clip.regionId !== undefined && !regionIds.has(String(clip.regionId))) {
        out.push(
          issue(
            ValidationErrorCode.UNKNOWN_REGION_REF,
            `/clips/${i}/regionId`,
            `Clip references unknown region "${clip.regionId}".`,
            { ruleId }
          )
        );
      }
    }

    for (let i = 0; i < doc.automation.length; i++) {
      const lane = doc.automation[i]!;
      const target = lane.target;
      if (target.scope === 'track' && !trackIds.has(String(target.trackId))) {
        out.push(
          issue(
            ValidationErrorCode.INVALID_AUTOMATION_TARGET,
            `/automation/${i}/target/trackId`,
            `Automation references unknown track "${target.trackId}".`,
            { ruleId }
          )
        );
      }
      if (target.scope === 'clip' && !clipIds.has(String(target.clipId))) {
        out.push(
          issue(
            ValidationErrorCode.UNKNOWN_CLIP_REF,
            `/automation/${i}/target/clipId`,
            `Automation references unknown clip "${target.clipId}".`,
            { ruleId }
          )
        );
      }
      if (target.scope === 'param') {
        if (target.trackId !== undefined && !trackIds.has(String(target.trackId))) {
          out.push(
            issue(
              ValidationErrorCode.INVALID_AUTOMATION_TARGET,
              `/automation/${i}/target/trackId`,
              `Automation param target references unknown track.`,
              { ruleId }
            )
          );
        }
        if (target.clipId !== undefined && !clipIds.has(String(target.clipId))) {
          out.push(
            issue(
              ValidationErrorCode.UNKNOWN_CLIP_REF,
              `/automation/${i}/target/clipId`,
              `Automation param target references unknown clip.`,
              { ruleId }
            )
          );
        }
      }
    }

    for (let i = 0; i < doc.relationships.length; i++) {
      const edge = doc.relationships[i]!;
      const ends = [edge.from, edge.to];
      for (let e = 0; e < ends.length; e++) {
        const ref = ends[e]!;
        if (ref.kind === 'track' && !trackIds.has(String(ref.id))) {
          out.push(
            issue(
              ValidationErrorCode.UNKNOWN_TRACK_REF,
              `/relationships/${i}`,
              `Relationship references unknown track "${ref.id}".`,
              { ruleId }
            )
          );
        }
        if (ref.kind === 'clip' && !clipIds.has(String(ref.id))) {
          out.push(
            issue(
              ValidationErrorCode.UNKNOWN_CLIP_REF,
              `/relationships/${i}`,
              `Relationship references unknown clip "${ref.id}".`,
              { ruleId }
            )
          );
        }
        if (ref.kind === 'region' && !regionIds.has(String(ref.id))) {
          out.push(
            issue(
              ValidationErrorCode.UNKNOWN_REGION_REF,
              `/relationships/${i}`,
              `Relationship references unknown region "${ref.id}".`,
              { ruleId }
            )
          );
        }
      }
    }

    return out;
  },
};

export const noInvalidOverlappingClipsRule: ValidationRule = {
  id: CoreValidationRuleId.NoInvalidOverlappingClips,
  description: 'Clips on the same track do not overlap unless policy allows.',
  tags: ['clips'],
  check(ctx: ValidationContext): readonly ValidationError[] {
    if (ctx.options?.disallowOverlappingClips === false) {
      return [];
    }
    const out: ValidationError[] = [];
    const ruleId = this.id;
    const clips = ctx.document.clips;

    // Group indices by track without intermediate object allocs beyond Map
    const byTrack = new Map<string, number[]>();
    for (let i = 0; i < clips.length; i++) {
      const key = String(clips[i]!.trackId);
      let list = byTrack.get(key);
      if (!list) {
        list = [];
        byTrack.set(key, list);
      }
      list.push(i);
    }

    for (const indices of byTrack.values()) {
      if (indices.length < 2) {
        continue;
      }
      indices.sort((a, b) => clips[a]!.startTick - clips[b]!.startTick);
      for (let k = 1; k < indices.length; k++) {
        const prev = clips[indices[k - 1]!]!;
        const cur = clips[indices[k]!]!;
        const prevEnd = prev.startTick + prev.lengthTicks;
        if (cur.startTick < prevEnd) {
          out.push(
            issue(
              ValidationErrorCode.OVERLAPPING_CLIP_RANGES,
              `/clips/${indices[k]}`,
              `Clip "${cur.id}" overlaps clip "${prev.id}" on the same track.`,
              {
                ruleId,
                suggestion: 'Move or shorten clips, or set disallowOverlappingClips: false.',
              }
            )
          );
        }
      }
    }
    return out;
  },
};
