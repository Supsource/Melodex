export interface BassPatternContext {
  section: 'intro' | 'verse' | 'chorus' | 'bridge' | 'outro' | 'build' | 'break';
  bar: number;
}

export function bassRhythmPatternForBar(ctx: BassPatternContext): number[] {
  if (ctx.section === 'chorus') {
    return [0, 1, 2, 3];
  }
  if (ctx.section === 'bridge') {
    return [0, 1.5, 2.5, 3.5];
  }
  if (ctx.section === 'intro') {
    return [0];
  }
  return [0, 2];
}

export function shouldAddApproachTone(ctx: BassPatternContext): boolean {
  if (ctx.section === 'chorus' || ctx.section === 'bridge') {
    return true;
  }
  return ctx.bar % 2 === 1;
}
