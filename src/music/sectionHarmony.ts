/**
 * Rhythm-aware harmony: chords advance by harmonic step index synced to chord-rhythm durations.
 * MIDI generators consume `SectionHarmony` + `getChordAtTime`; chord layers share one timeline per section.
 */

export interface HarmonicTimelineStep {
  /** Monotonic harmonic change counter (paired with chord-rhythm spans). */
  harmonicStepIndex: number;
  /** Offset from section start (bars, fractional OK). */
  startBarInSection: number;
  durationBars: number;
  chordIndex: number;
  symbol: string;
}

export interface SectionHarmony {
  readonly chords: readonly string[];
  readonly tonicFallback: string;
  readonly slotsPerBar: 1 | 2;
  /** Song bar index (0-based) where this arrangement section begins. */
  readonly sectionAnchorBar: number;
  readonly sectionLengthBars: number;
  /** Rhythmic pattern applied after slot scaling — one duration per harmonic step advancement. */
  readonly rhythmPatternBars: readonly number[];
  readonly timeline: readonly HarmonicTimelineStep[];
}

export interface SectionHarmonicPlayback {
  arrangementSectionLabel: string;
  barStart1Based: number;
  barLength: number;
  /** Progression symbols before section harmonic transforms (e.g. song brain / AI loop). */
  progressionBase?: string[];
  /** Post-transform harmonic loop backing the timeline (`chords` matches section harmony). */
  chords: string[];
  rhythmPatternBars: number[];
  slotsPerBar: 1 | 2;
  timeline: HarmonicTimelineStep[];
}

export function scaleChordRhythmForSlots(
  rhythmBars: readonly number[],
  slotsPerBar: 1 | 2
): readonly number[] {
  const base = rhythmBars.length > 0 ? rhythmBars : [1];
  if (slotsPerBar === 1) return [...base];
  return base.map((d) => Math.max(0.25, d / slotsPerBar));
}

export function buildHarmonicRhythmTimeline(
  chords: readonly string[],
  rhythmBarsScaled: readonly number[],
  sectionLengthBars: number,
  tonicFallback: string
): HarmonicTimelineStep[] {
  const rhythm = rhythmBarsScaled.length > 0 ? rhythmBarsScaled : [1];
  const chordCount = Math.max(chords.length, 1);
  let tInSection = 0;
  let harmonicStepIndex = 0;
  const out: HarmonicTimelineStep[] = [];
  const total = Math.max(sectionLengthBars, 0);

  while (total - tInSection > 1e-9) {
    const remaining = total - tInSection;
    const rawDur = rhythm[harmonicStepIndex % rhythm.length] ?? 1;
    const dur = Math.min(Math.max(rawDur, 0.25), remaining);
    const chordIx = harmonicStepIndex % chordCount;
    const rawSym = chords[chordIx]?.trim();
    const sym = rawSym && rawSym.length > 0 ? rawSym : tonicFallback;
    out.push({
      harmonicStepIndex,
      startBarInSection: tInSection,
      durationBars: dur,
      chordIndex: chordIx,
      symbol: sym
    });
    tInSection += dur;
    harmonicStepIndex += 1;
  }

  return out;
}

export function createSectionHarmony(opts: {
  chords: readonly string[];
  tonicFallback: string;
  slotsPerBar: 1 | 2;
  sectionAnchorBar: number;
  sectionLengthBars: number;
  baseChordRhythmBars: readonly number[];
}): SectionHarmony {
  const rhythmScaled = scaleChordRhythmForSlots(opts.baseChordRhythmBars, opts.slotsPerBar);
  const timeline = buildHarmonicRhythmTimeline(
    opts.chords,
    rhythmScaled,
    opts.sectionLengthBars,
    opts.tonicFallback
  );
  return {
    chords: opts.chords,
    tonicFallback: opts.tonicFallback,
    slotsPerBar: opts.slotsPerBar,
    sectionAnchorBar: opts.sectionAnchorBar,
    sectionLengthBars: opts.sectionLengthBars,
    rhythmPatternBars: rhythmScaled,
    timeline
  };
}

function wrapSectionLocal(local: number, sectionLengthBars: number): number {
  const len = Math.max(sectionLengthBars, 1e-6);
  return ((local % len) + len) % len;
}

/** Section-local coordinate from absolute MIDI timeline (bars). */
export function absoluteToSectionLocal(timeBarsAbsolute: number, harmony: SectionHarmony): number {
  return timeBarsAbsolute - harmony.sectionAnchorBar;
}

function findTimelineStep(localWrapped: number, harmony: SectionHarmony): HarmonicTimelineStep {
  const tl = harmony.timeline;
  if (tl.length === 0) {
    return {
      harmonicStepIndex: 0,
      startBarInSection: 0,
      durationBars: Math.max(harmony.sectionLengthBars, 1),
      chordIndex: 0,
      symbol: harmony.tonicFallback
    };
  }
  let best = tl[0]!;
  for (const step of tl) {
    if (step.startBarInSection <= localWrapped + 1e-9) {
      best = step;
    } else {
      break;
    }
  }
  return best;
}

/** Active chord at song bar time (`note.time`). */
export function getChordAtTime(timeBarsAbsolute: number, harmony: SectionHarmony): string {
  const local = wrapSectionLocal(absoluteToSectionLocal(timeBarsAbsolute, harmony), harmony.sectionLengthBars);
  return findTimelineStep(local, harmony).symbol;
}

export function chordStepIndexAtTime(timeBarsAbsolute: number, harmony: SectionHarmony): number {
  const local = wrapSectionLocal(absoluteToSectionLocal(timeBarsAbsolute, harmony), harmony.sectionLengthBars);
  return findTimelineStep(local, harmony).harmonicStepIndex;
}

/** Remaining bars until the active harmonic region ends (feeds melodic `barsPerChord`). */
export function getBarsUntilHarmonicBoundary(timeBarsAbsolute: number, harmony: SectionHarmony): number {
  const local = wrapSectionLocal(absoluteToSectionLocal(timeBarsAbsolute, harmony), harmony.sectionLengthBars);
  const step = findTimelineStep(local, harmony);
  const stepEndRel = step.startBarInSection + step.durationBars;
  const remainder = Math.max(stepEndRel - local, 0.125);
  return remainder;
}

export function toPlaybackSnapshot(
  sectionId: string,
  harmony: SectionHarmony,
  arrangementSectionLabel: string,
  barStart1Based: number,
  barLength: number,
  progressionBase?: readonly string[]
): SectionHarmonicPlayback & { sectionId: string } {
  return {
    sectionId,
    arrangementSectionLabel,
    barStart1Based,
    barLength,
    ...(progressionBase?.length ? { progressionBase: [...progressionBase] } : {}),
    chords: [...harmony.chords],
    rhythmPatternBars: [...harmony.rhythmPatternBars],
    slotsPerBar: harmony.slotsPerBar,
    timeline: harmony.timeline.map((s) => ({ ...s }))
  };
}
