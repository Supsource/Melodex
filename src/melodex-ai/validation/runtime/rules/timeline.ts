import type { ValidationContext } from '../../context/types';
import { ValidationErrorCode } from '../../error/codes';
import type { ValidationError } from '../../error/types';
import type { ValidationRule } from '../../rules/types';
import { CoreValidationRuleId } from '../../rules/ruleIds';
import { issue } from '../helpers';

export const timelineIntegrityRule: ValidationRule = {
  id: 'core.valid_timeline',
  description: 'PPQ is valid; clip placements and regions lie on a coherent timeline.',
  tags: ['timeline'],
  check(ctx: ValidationContext): readonly ValidationError[] {
    const out: ValidationError[] = [];
    const ruleId = this.id;
    const { timeline, clips } = ctx.document;
    const ppq = timeline.ppq;

    if (!Number.isFinite(ppq) || ppq <= 0) {
      out.push(
        issue(
          ValidationErrorCode.INVALID_PPQ,
          '/timeline/ppq',
          `Invalid ppq ${ppq}; expected a positive number.`,
          { ruleId, suggestion: 'Use a standard PPQ such as 480 or 960.' }
        )
      );
    }

    const lengthTicks = timeline.lengthTicks;
    for (let i = 0; i < clips.length; i++) {
      const clip = clips[i]!;
      if (clip.startTick < 0) {
        out.push(
          issue(
            ValidationErrorCode.INVALID_CLIP_PLACEMENT,
            `/clips/${i}/startTick`,
            `Clip startTick ${clip.startTick} is negative.`,
            { ruleId }
          )
        );
      }
      if (lengthTicks !== undefined) {
        const end = clip.startTick + clip.lengthTicks;
        if (end > lengthTicks) {
          out.push(
            issue(
              ValidationErrorCode.INVALID_CLIP_PLACEMENT,
              `/clips/${i}`,
              `Clip extends to tick ${end} beyond timeline.lengthTicks ${lengthTicks}.`,
              {
                ruleId,
                suggestion: 'Shorten the clip or increase timeline.lengthTicks.',
              }
            )
          );
        }
      }
    }

    const regions = timeline.regions;
    for (let i = 0; i < regions.length; i++) {
      const region = regions[i]!;
      if (region.span.startTick < 0) {
        out.push(
          issue(
            ValidationErrorCode.INVALID_REGION_SPAN,
            `/timeline/regions/${i}/span/startTick`,
            `Region startTick is negative.`,
            { ruleId }
          )
        );
      }
      if (lengthTicks !== undefined) {
        const end = region.span.startTick + region.span.lengthTicks;
        if (end > lengthTicks) {
          out.push(
            issue(
              ValidationErrorCode.INVALID_REGION_SPAN,
              `/timeline/regions/${i}/span`,
              `Region extends beyond timeline.lengthTicks.`,
              { ruleId }
            )
          );
        }
      }
    }

    return out;
  },
};

export const tempoMapStartsAtZeroRule: ValidationRule = {
  id: CoreValidationRuleId.TempoMapStartsAtZero,
  description: 'At least one tempo span starts at tick 0, or defaultBpm is set.',
  tags: ['timeline'],
  check(ctx: ValidationContext): readonly ValidationError[] {
    const out: ValidationError[] = [];
    const ruleId = this.id;
    const { tempoSpans, defaultBpm } = ctx.document.timeline;
    const hasDefault = typeof defaultBpm === 'number' && Number.isFinite(defaultBpm) && defaultBpm > 0;
    const startsAtZero = tempoSpans.some((s) => s.startTick === 0 && s.bpm > 0);

    if (!hasDefault && tempoSpans.length === 0) {
      out.push(
        issue(
          ValidationErrorCode.MISSING_TEMPO,
          '/timeline',
          'No tempoSpans and no defaultBpm.',
          {
            ruleId,
            suggestion: 'Add a tempoSpan at tick 0 or set timeline.defaultBpm.',
          }
        )
      );
      return out;
    }

    if (!hasDefault && !startsAtZero) {
      out.push(
        issue(
          ValidationErrorCode.TEMPO_MAP_NOT_STARTING_AT_ZERO,
          '/timeline/tempoSpans',
          'Tempo map has no span starting at tick 0 and no defaultBpm.',
          {
            ruleId,
            suggestion: 'Insert a tempoSpan with startTick: 0, or set defaultBpm.',
          }
        )
      );
    }

    for (let i = 0; i < tempoSpans.length; i++) {
      const span = tempoSpans[i]!;
      if (!(span.bpm > 0) || !Number.isFinite(span.bpm)) {
        out.push(
          issue(
            ValidationErrorCode.INVALID_TIMELINE,
            `/timeline/tempoSpans/${i}/bpm`,
            `Invalid tempo bpm ${span.bpm}.`,
            { ruleId }
          )
        );
      }
    }

    return out;
  },
};

export const tempoCoverageRule: ValidationRule = {
  id: CoreValidationRuleId.TempoCoverage,
  description: 'Document length is covered by tempo information when required.',
  tags: ['timeline'],
  check(ctx: ValidationContext): readonly ValidationError[] {
    if (ctx.options?.requireTempoCoverage !== true) {
      return [];
    }
    const { tempoSpans, defaultBpm, lengthTicks } = ctx.document.timeline;
    if (typeof defaultBpm === 'number' && defaultBpm > 0) {
      return [];
    }
    if (tempoSpans.some((s) => s.startTick === 0)) {
      return [];
    }
    if (lengthTicks !== undefined && lengthTicks > 0 && tempoSpans.length === 0) {
      return [
        issue(
          ValidationErrorCode.MISSING_TEMPO,
          '/timeline/tempoSpans',
          'requireTempoCoverage is set but no tempo coverage was found.',
          { ruleId: this.id }
        ),
      ];
    }
    return [];
  },
};
