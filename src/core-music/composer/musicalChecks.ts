import type { ComposerIssue, MusicalCheck, MusicalCheckContext } from './types';

/** v1 seam: warnings only. Additional checks register here later. */
export const MUSICAL_CHECKS: MusicalCheck[] = [checkEmptyPitchedMaterial];

export function runMusicalChecks(ctx: MusicalCheckContext): ComposerIssue[] {
  const issues: ComposerIssue[] = [];
  for (const check of MUSICAL_CHECKS) {
    issues.push(...check(ctx));
  }
  return issues;
}

function checkEmptyPitchedMaterial(ctx: MusicalCheckContext): ComposerIssue[] {
  if (ctx.notes.length > 0) return [];
  if (ctx.role === 'drums') {
    return [{
      sectionId: ctx.sectionId,
      track: ctx.role,
      code: 'empty_phrase',
      message: 'drum phrase compiled to no hits',
      severity: 'musical',
    }];
  }
  return [{
    sectionId: ctx.sectionId,
    track: ctx.role,
    code: 'empty_phrase',
    message: `${ctx.role} phrase compiled to no pitched notes`,
    severity: 'musical',
  }];
}
