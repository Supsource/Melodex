import type { ValidationContext } from '../../context/types';
import { ValidationErrorCode } from '../../error/codes';
import type { ValidationError } from '../../error/types';
import type { ValidationRule } from '../../rules/types';
import { CoreValidationRuleId } from '../../rules/ruleIds';
import { issue, notesOfClip } from '../helpers';

export const validNoteRangeRule: ValidationRule = {
  id: CoreValidationRuleId.ValidNoteRange,
  description: 'Note pitches are in MIDI [0, 127].',
  tags: ['clips'],
  check(ctx: ValidationContext): readonly ValidationError[] {
    const out: ValidationError[] = [];
    const ruleId = this.id;
    const clips = ctx.document.clips;
    for (let i = 0; i < clips.length; i++) {
      const notes = notesOfClip(clips[i]!.content);
      for (let n = 0; n < notes.length; n++) {
        const pitch = notes[n]!.pitch;
        if (!Number.isFinite(pitch) || pitch < 0 || pitch > 127) {
          out.push(
            issue(
              ValidationErrorCode.INVALID_NOTE_RANGE,
              `/clips/${i}/content/notes/${n}/pitch`,
              `Note pitch ${pitch} is outside MIDI range [0, 127].`,
              { ruleId, suggestion: 'Clamp pitch to 0–127.' }
            )
          );
        }
      }
    }
    return out;
  },
};

export const positiveDurationsRule: ValidationRule = {
  id: CoreValidationRuleId.PositiveDurations,
  description: 'Clip lengths and note durations are positive.',
  tags: ['clips', 'timeline'],
  check(ctx: ValidationContext): readonly ValidationError[] {
    const out: ValidationError[] = [];
    const ruleId = this.id;
    const clips = ctx.document.clips;
    for (let i = 0; i < clips.length; i++) {
      const clip = clips[i]!;
      if (!(clip.lengthTicks > 0)) {
        out.push(
          issue(
            ValidationErrorCode.NEGATIVE_DURATION,
            `/clips/${i}/lengthTicks`,
            `Clip lengthTicks must be > 0 (got ${clip.lengthTicks}).`,
            { ruleId }
          )
        );
      }
      const notes = notesOfClip(clip.content);
      for (let n = 0; n < notes.length; n++) {
        const dur = notes[n]!.durationTicks;
        if (!(dur > 0)) {
          out.push(
            issue(
              ValidationErrorCode.NEGATIVE_DURATION,
              `/clips/${i}/content/notes/${n}/durationTicks`,
              `Note durationTicks must be > 0 (got ${dur}).`,
              { ruleId }
            )
          );
        }
      }
    }
    const regions = ctx.document.timeline.regions;
    for (let i = 0; i < regions.length; i++) {
      const len = regions[i]!.span.lengthTicks;
      if (!(len > 0)) {
        out.push(
          issue(
            ValidationErrorCode.NEGATIVE_DURATION,
            `/timeline/regions/${i}/span/lengthTicks`,
            `Region lengthTicks must be > 0 (got ${len}).`,
            { ruleId }
          )
        );
      }
    }
    return out;
  },
};

export const notesInsideClipRule: ValidationRule = {
  id: CoreValidationRuleId.NotesInsideClip,
  description: 'Note start+duration fits within the clip length (clip-relative).',
  tags: ['clips'],
  check(ctx: ValidationContext): readonly ValidationError[] {
    const out: ValidationError[] = [];
    const ruleId = this.id;
    const clips = ctx.document.clips;
    for (let i = 0; i < clips.length; i++) {
      const clip = clips[i]!;
      const notes = notesOfClip(clip.content);
      for (let n = 0; n < notes.length; n++) {
        const note = notes[n]!;
        if (note.startTick < 0) {
          out.push(
            issue(
              ValidationErrorCode.NOTE_OUTSIDE_CLIP,
              `/clips/${i}/content/notes/${n}/startTick`,
              `Note startTick ${note.startTick} is negative.`,
              { ruleId }
            )
          );
          continue;
        }
        const end = note.startTick + note.durationTicks;
        if (end > clip.lengthTicks) {
          out.push(
            issue(
              ValidationErrorCode.NOTE_OUTSIDE_CLIP,
              `/clips/${i}/content/notes/${n}`,
              `Note extends to tick ${end} beyond clip length ${clip.lengthTicks}.`,
              {
                ruleId,
                suggestion: 'Shorten the note or lengthen the clip.',
              }
            )
          );
        }
      }
    }
    return out;
  },
};

export const clipKindMatchesContentRule: ValidationRule = {
  id: CoreValidationRuleId.ClipKindMatchesContent,
  description: 'clip.kind matches content.kind.',
  tags: ['clips'],
  check(ctx: ValidationContext): readonly ValidationError[] {
    const out: ValidationError[] = [];
    const ruleId = this.id;
    const clips = ctx.document.clips;
    for (let i = 0; i < clips.length; i++) {
      const clip = clips[i]!;
      if (clip.kind !== clip.content.kind) {
        out.push(
          issue(
            ValidationErrorCode.CLIP_KIND_CONTENT_MISMATCH,
            `/clips/${i}/kind`,
            `clip.kind "${clip.kind}" does not match content.kind "${clip.content.kind}".`,
            { ruleId, suggestion: 'Keep kind and content.kind identical.' }
          )
        );
      }
    }
    return out;
  },
};
