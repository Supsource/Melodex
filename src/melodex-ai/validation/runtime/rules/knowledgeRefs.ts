import type { ValidationContext } from '../../context/types';
import { ValidationErrorCode } from '../../error/codes';
import type { ValidationError } from '../../error/types';
import type { ValidationRule } from '../../rules/types';
import { CoreValidationRuleId } from '../../rules/ruleIds';
import { issue } from '../helpers';

export const instrumentExistsRule: ValidationRule = {
  id: CoreValidationRuleId.InstrumentExists,
  description: 'Every non-null track.instrumentId resolves in the knowledge registry.',
  tags: ['knowledge', 'tracks'],
  check(ctx: ValidationContext): readonly ValidationError[] {
    const out: ValidationError[] = [];
    const ruleId = this.id;
    const allowNull = ctx.options?.allowUnassignedInstrument === true;
    const tracks = ctx.document.tracks;
    for (let i = 0; i < tracks.length; i++) {
      const track = tracks[i]!;
      if (track.instrumentId === null) {
        if (!allowNull) {
          out.push(
            issue(
              ValidationErrorCode.UNKNOWN_INSTRUMENT,
              `/tracks/${i}/instrumentId`,
              `Track "${track.id}" has null instrumentId.`,
              {
                ruleId,
                suggestion:
                  'Assign a Knowledge InstrumentId, or set allowUnassignedInstrument.',
              }
            )
          );
        }
        continue;
      }
      if (!ctx.knowledge.getInstrument(track.instrumentId)) {
        out.push(
          issue(
            ValidationErrorCode.UNKNOWN_INSTRUMENT,
            `/tracks/${i}/instrumentId`,
            `Unknown instrument id "${track.instrumentId}".`,
            {
              ruleId,
              suggestion: 'Use an id from the Knowledge Runtime catalog (e.g. instrument.piano.grand).',
            }
          )
        );
      }
    }
    return out;
  },
};

export const roleExistsRule: ValidationRule = {
  id: CoreValidationRuleId.RoleExists,
  description: 'Every track.role resolves in the knowledge registry.',
  tags: ['knowledge', 'tracks'],
  check(ctx: ValidationContext): readonly ValidationError[] {
    const out: ValidationError[] = [];
    const ruleId = this.id;
    const tracks = ctx.document.tracks;
    for (let i = 0; i < tracks.length; i++) {
      const track = tracks[i]!;
      if (!ctx.knowledge.getRole(track.role)) {
        out.push(
          issue(
            ValidationErrorCode.UNKNOWN_ROLE,
            `/tracks/${i}/role`,
            `Unknown role "${track.role}".`,
            {
              ruleId,
              suggestion: 'Use a MusicalRole value such as role.lead or role.harmony.',
            }
          )
        );
      }
    }
    return out;
  },
};

export const techniqueExistsRule: ValidationRule = {
  id: CoreValidationRuleId.TechniqueExists,
  description: 'Clip techniqueIds and control techniqueIds resolve in knowledge.',
  tags: ['knowledge', 'clips'],
  check(ctx: ValidationContext): readonly ValidationError[] {
    const out: ValidationError[] = [];
    const ruleId = this.id;
    const clips = ctx.document.clips;
    for (let i = 0; i < clips.length; i++) {
      const clip = clips[i]!;
      const content = clip.content;
      if (content.kind !== 'midi' && content.kind !== 'hybrid') {
        continue;
      }
      const techIds = content.techniqueIds;
      if (techIds) {
        for (let t = 0; t < techIds.length; t++) {
          const tid = techIds[t]!;
          if (!ctx.knowledge.getTechnique(tid)) {
            out.push(
              issue(
                ValidationErrorCode.UNKNOWN_TECHNIQUE,
                `/clips/${i}/content/techniqueIds/${t}`,
                `Unknown technique id "${tid}".`,
                { ruleId, suggestion: 'Use a TechniqueId from the Knowledge catalog.' }
              )
            );
          }
        }
      }
      const controls = content.controls;
      if (controls) {
        for (let c = 0; c < controls.length; c++) {
          const ctrl = controls[c]!;
          if (ctrl.techniqueId && !ctx.knowledge.getTechnique(ctrl.techniqueId)) {
            out.push(
              issue(
                ValidationErrorCode.UNKNOWN_TECHNIQUE,
                `/clips/${i}/content/controls/${c}/techniqueId`,
                `Unknown technique id "${ctrl.techniqueId}".`,
                { ruleId }
              )
            );
          }
        }
      }
    }
    return out;
  },
};

export const chordExistsRule: ValidationRule = {
  id: CoreValidationRuleId.ChordExists,
  description: 'Harmony span chordIds resolve in knowledge.',
  tags: ['knowledge', 'harmony'],
  check(ctx: ValidationContext): readonly ValidationError[] {
    const out: ValidationError[] = [];
    const ruleId = this.id;
    const spans = ctx.document.harmony.spans;
    for (let i = 0; i < spans.length; i++) {
      const span = spans[i]!;
      if (span.chordId && !ctx.knowledge.getChord(span.chordId)) {
        out.push(
          issue(
            ValidationErrorCode.UNKNOWN_CHORD,
            `/harmony/spans/${i}/chordId`,
            `Unknown chord id "${span.chordId}".`,
            { ruleId, suggestion: 'Use a ChordId from the Knowledge catalog (e.g. chord.maj7).' }
          )
        );
      }
      if (span.scaleId && !ctx.knowledge.getScale(span.scaleId)) {
        out.push(
          issue(
            ValidationErrorCode.UNKNOWN_SCALE,
            `/harmony/spans/${i}/scaleId`,
            `Unknown scale id "${span.scaleId}".`,
            { ruleId }
          )
        );
      }
      if (span.keyId && !ctx.knowledge.getKey(span.keyId)) {
        out.push(
          issue(
            ValidationErrorCode.UNKNOWN_KEY,
            `/harmony/spans/${i}/keyId`,
            `Unknown key id "${span.keyId}".`,
            { ruleId }
          )
        );
      }
    }
    return out;
  },
};

export const genreMoodExistsRule: ValidationRule = {
  id: 'core.genre_mood_exists',
  description: 'Metadata genreIds and moodIds resolve in knowledge.',
  tags: ['knowledge', 'metadata'],
  check(ctx: ValidationContext): readonly ValidationError[] {
    const out: ValidationError[] = [];
    const ruleId = this.id;
    const { genreIds, moodIds } = ctx.document.metadata;
    if (genreIds) {
      for (let i = 0; i < genreIds.length; i++) {
        const id = genreIds[i]!;
        if (!ctx.knowledge.getGenre(id)) {
          out.push(
            issue(
              ValidationErrorCode.UNKNOWN_GENRE,
              `/metadata/genreIds/${i}`,
              `Unknown genre id "${id}".`,
              { ruleId }
            )
          );
        }
      }
    }
    if (moodIds) {
      for (let i = 0; i < moodIds.length; i++) {
        const id = moodIds[i]!;
        if (!ctx.knowledge.getMood(id)) {
          out.push(
            issue(
              ValidationErrorCode.UNKNOWN_MOOD,
              `/metadata/moodIds/${i}`,
              `Unknown mood id "${id}".`,
              { ruleId }
            )
          );
        }
      }
    }
    return out;
  },
};

export const timeSignatureExistsRule: ValidationRule = {
  id: CoreValidationRuleId.TimeSignatureExists,
  description: 'Meter span timeSignatureIds resolve in knowledge.',
  tags: ['knowledge', 'timeline'],
  check(ctx: ValidationContext): readonly ValidationError[] {
    const out: ValidationError[] = [];
    const ruleId = this.id;
    const spans = ctx.document.timeline.meterSpans;
    for (let i = 0; i < spans.length; i++) {
      const span = spans[i]!;
      if (!ctx.knowledge.getTimeSignature(span.timeSignatureId)) {
        out.push(
          issue(
            ValidationErrorCode.UNKNOWN_TIME_SIGNATURE,
            `/timeline/meterSpans/${i}/timeSignatureId`,
            `Unknown time signature id "${span.timeSignatureId}".`,
            {
              ruleId,
              suggestion: 'Use a TimeSignatureId from the Knowledge catalog (e.g. time_signature.4_4).',
            }
          )
        );
      }
    }
    return out;
  },
};
