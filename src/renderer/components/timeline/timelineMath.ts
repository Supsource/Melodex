import { getProjectLength } from '@common/project';
import type { MusicProject } from '@common/types';
import type { GridSize } from '@/hooks/useTimelineStore';

export const PX_PER_BEAT = 40;
export const BEATS_PER_BAR = 4;
/** Quarter-note PPQ used for timeline snap (matches MIDI PPQ). */
export const TIMELINE_PPQ = 480;
export const TIMELINE_MIN_ZOOM = 0.5;
export const TIMELINE_MAX_ZOOM = 16;
export const TRACK_HEADER_WIDTH = 170;
export const TRACK_ROW_HEIGHT_PX = 72;
/** Total sticky ruler height (section strip + bar numbers + BBT row). */
export const RULER_HEIGHT_PX = 56;
/** Upper strip for section names (INTRO / VERSE / …). */
export const RULER_SECTION_STRIP_PX = 18;
/** Bar number row (top). */
export const RULER_BAR_NUMBERS_ROW_PX = 20;
/** Adaptive beat / BBT row (bottom). */
export const RULER_TIME_ROW_PX = 18;
/** Combined bar + subdivision area below section strip. */
export const RULER_BAR_ROW_PX = RULER_BAR_NUMBERS_ROW_PX + RULER_TIME_ROW_PX;
export const LANE_INSET_PX = 0;
export const MAX_VISIBLE_GRID_LINES = 120;
export const TIMELINE_BASE_PIXELS_PER_BAR = PX_PER_BEAT * BEATS_PER_BAR;
const MIN_RULER_LABEL_PX = 40;
const MIN_RULER_SUB_PX = 7;

/**
 * A grid cell must stay at least this wide. When a cell is twice as wide,
 * it splits in half (1 box → 2 → 4 → 8), like a DAW adaptive grid.
 */
export const ADAPTIVE_GRID_MIN_CELL_PX = 28;

/** Zoom-driven grid / snap resolution (pulse subdivisions of the current meter). */
export type GridResolution = 'bar' | 'beat' | '1/4' | '1/8' | '1/16' | '1/32';

/** Finest grid cell in bars: 1, then 1/2, 1/4, 1/8… as pixels-per-bar grows. */
export function adaptiveGridStepBars(
  pixelsPerBar: number,
  minCellPx: number = ADAPTIVE_GRID_MIN_CELL_PX
): number {
  const px = Math.max(1e-6, pixelsPerBar);
  const minPx = Math.max(4, minCellPx);
  let cellsPerBar = 1;
  while (px / (cellsPerBar * 2) >= minPx && cellsPerBar < 256) {
    cellsPerBar *= 2;
  }
  return 1 / cellsPerBar;
}

export function adaptiveGridCellsPerBar(
  pixelsPerBar: number,
  minCellPx: number = ADAPTIVE_GRID_MIN_CELL_PX
): number {
  return Math.round(1 / adaptiveGridStepBars(pixelsPerBar, minCellPx));
}

export function gridResolutionFromZoom(pxPerBar: number): GridResolution {
  const cells = adaptiveGridCellsPerBar(pxPerBar);
  if (cells <= 1) return 'bar';
  if (cells <= 2) return 'beat';
  if (cells <= 4) return '1/4';
  if (cells <= 8) return '1/8';
  if (cells <= 16) return '1/16';
  return '1/32';
}

export function gridResolutionBars(res: GridResolution, beatsPerBar: number = BEATS_PER_BAR): number {
  const beat = 1 / Math.max(1, beatsPerBar);
  switch (res) {
    case 'bar':
      return 1;
    case 'beat':
    case '1/4':
      return beat;
    case '1/8':
      return beat / 2;
    case '1/16':
      return beat / 4;
    case '1/32':
      return beat / 8;
    default:
      return beat;
  }
}

export function snapToBars(rawBar: number, res: GridResolution, beatsPerBar: number = BEATS_PER_BAR): number {
  const q = gridResolutionBars(res, beatsPerBar);
  if (q <= 0) return rawBar;
  return Number((Math.round(rawBar / q) * q).toFixed(6));
}

export interface TimeSignatureParts {
  beatsPerBar: number;
  beatUnit: number;
}

export function parseTimeSignature(timeSignature: string): TimeSignatureParts {
  const match = timeSignature.trim().match(/^(\d+)\s*\/\s*(\d+)$/);
  const beatsPerBar = Number(match?.[1] ?? 4);
  const beatUnit = Number(match?.[2] ?? 4);

  return {
    beatsPerBar: Number.isFinite(beatsPerBar) && beatsPerBar > 0 ? beatsPerBar : 4,
    beatUnit: Number.isFinite(beatUnit) && beatUnit > 0 ? beatUnit : 4
  };
}

export function subdivisionCount(beatUnit: number): number {
  if (beatUnit >= 8) {
    return 2;
  }

  return 4;
}

export function projectBeatsPerBar(project: Pick<MusicProject, 'timeSignature'> | null | undefined): number {
  if (!project) return BEATS_PER_BAR;
  return parseTimeSignature(project.timeSignature ?? '4/4').beatsPerBar;
}

export function projectBeatUnit(project: Pick<MusicProject, 'timeSignature'> | null | undefined): number {
  if (!project) return 4;
  return parseTimeSignature(project.timeSignature ?? '4/4').beatUnit;
}

/** Ticks in one time-signature pulse (numerator beat). 4/4 and 3/4: 480; 6/8: 240. */
export function ticksPerPulse(beatUnit: number = 4): number {
  const unit = Number.isFinite(beatUnit) && beatUnit > 0 ? beatUnit : 4;
  return Math.max(1, Math.round(TIMELINE_PPQ * (4 / unit)));
}

export function ticksPerBar(beatsPerBar: number = BEATS_PER_BAR, beatUnit: number = 4): number {
  return Math.max(1, beatsPerBar) * ticksPerPulse(beatUnit);
}

export function barPositionToTicks(
  barPosition: number,
  beatsPerBar: number = BEATS_PER_BAR,
  beatUnit: number = 4
): number {
  return Math.round((barPosition - 1) * ticksPerBar(beatsPerBar, beatUnit));
}

export function ticksToBarPosition(
  ticks: number,
  beatsPerBar: number = BEATS_PER_BAR,
  beatUnit: number = 4
): number {
  const tpb = ticksPerBar(beatsPerBar, beatUnit);
  return tpb > 0 ? ticks / tpb + 1 : 1;
}

export function gridStepTicks(
  gridSize: GridSize,
  beatsPerBar: number = BEATS_PER_BAR,
  beatUnit: number = 4
): number {
  if (gridSize === 'off') {
    return 0;
  }
  const quarter = TIMELINE_PPQ;
  switch (gridSize) {
    case '1bar':
      return ticksPerBar(beatsPerBar, beatUnit);
    case '1/2':
      return quarter * 2;
    case '1/4':
      return quarter;
    case '1/8':
      return Math.max(1, Math.round(quarter / 2));
    case '1/16':
      return Math.max(1, Math.round(quarter / 4));
    case '1/32':
      return Math.max(1, Math.round(quarter / 8));
    case '1/16T':
      return Math.max(1, Math.round(quarter / 6));
    case '1/32T':
      return Math.max(1, Math.round(quarter / 12));
    default:
      return quarter;
  }
}

export function gridStepBars(
  gridSize: GridSize,
  beatsPerBar: number = BEATS_PER_BAR,
  beatUnit: number = 4
): number {
  const stepTicks = gridStepTicks(gridSize, beatsPerBar, beatUnit);
  if (stepTicks <= 0) {
    return 0;
  }
  return stepTicks / ticksPerBar(beatsPerBar, beatUnit);
}

export function minClipLengthBars(beatsPerBar: number = BEATS_PER_BAR, beatUnit: number = 4): number {
  return 1 / ticksPerBar(beatsPerBar, beatUnit);
}

export function pixelsPerBar(zoomLevel: number, beatsPerBar: number = BEATS_PER_BAR): number {
  return beatsPerBar * PX_PER_BEAT * zoomLevel;
}

export function pixelsPerBeatZoom(zoomLevel: number): number {
  return PX_PER_BEAT * zoomLevel;
}

export function pixelsPerBeat(project: MusicProject, zoomLevel: number): number {
  return pixelsPerBeatZoom(zoomLevel);
}

export function totalTimelineWidth(project: MusicProject, zoomLevel: number, totalBars = getProjectLength(project) + 32): number {
  return totalBars * pixelsPerBar(zoomLevel, projectBeatsPerBar(project));
}

export function barToX(barStart: number, zoomLevel: number, beatsPerBar: number = BEATS_PER_BAR): number {
  return (barStart - 1) * pixelsPerBar(zoomLevel, beatsPerBar);
}

export function barLengthToWidth(barLength: number, zoomLevel: number, beatsPerBar: number = BEATS_PER_BAR): number {
  return barLength * pixelsPerBar(zoomLevel, beatsPerBar);
}

export function xToBar(x: number, zoomLevel: number, beatsPerBar: number = BEATS_PER_BAR): number {
  return Math.floor(x / Math.max(1e-9, pixelsPerBar(zoomLevel, beatsPerBar))) + 1;
}

export function xToBarPosition(x: number, zoomLevel: number, beatsPerBar: number = BEATS_PER_BAR): number {
  return x / Math.max(1e-9, pixelsPerBar(zoomLevel, beatsPerBar)) + 1;
}

export function timelineContentClientXToBarPosition(input: {
  clientX: number;
  boundsLeft: number;
  zoomLevel: number;
  beatsPerBar: number;
}): number {
  return xToBarPosition(input.clientX - input.boundsLeft, input.zoomLevel, input.beatsPerBar);
}

export function snapBar(rawBar: number, stepBars: number): number {
  if (!Number.isFinite(stepBars) || stepBars <= 0) {
    return rawBar;
  }
  return Number((Math.round(rawBar / stepBars) * stepBars).toFixed(8));
}

/** Snap a 1-based bar position to the user grid in integer ticks. Zoom does not change the quantum. */
export function snapMusicalBar(
  rawBar: number,
  gridSize: GridSize,
  beatsPerBar: number,
  beatUnit: number = 4
): number {
  const stepTicks = gridStepTicks(gridSize, beatsPerBar, beatUnit);
  if (stepTicks <= 0) {
    return rawBar;
  }
  const ticks = barPositionToTicks(rawBar, beatsPerBar, beatUnit);
  const snapped = Math.round(ticks / stepTicks) * stepTicks;
  return ticksToBarPosition(snapped, beatsPerBar, beatUnit);
}

/** @deprecated Snap uses the user grid only; zoom is ignored. Kept for call-site compatibility. */
export function snapBarWithZoom(
  rawBar: number,
  gridSize: GridSize,
  _zoomLevel: number,
  beatsPerBar: number,
  beatUnit: number = 4
): number {
  return snapMusicalBar(rawBar, gridSize, beatsPerBar, beatUnit);
}

export function snapBarToGrid(bar: number, gridSizeBars: number): number {
  return Math.max(1, snapBar(bar, gridSizeBars));
}

export function clipResizeFromMusicalPointer(input: {
  edge: 'start' | 'end';
  originStart: number;
  originLength: number;
  pointerBar: number;
  minStart: number;
  maxEnd: number;
  minLength: number;
}): { startBar: number; lengthBars: number } {
  const originEnd = input.originStart + input.originLength;
  const minLen = Math.max(input.minLength, 1e-9);
  if (input.edge === 'start') {
    const maxStart = originEnd - minLen;
    const startBar = Math.min(maxStart, Math.max(input.minStart, input.pointerBar));
    return { startBar, lengthBars: originEnd - startBar };
  }
  const minEnd = input.originStart + minLen;
  const endBar = Math.min(input.maxEnd, Math.max(minEnd, input.pointerBar));
  return { startBar: input.originStart, lengthBars: endBar - input.originStart };
}

export type MusicalRulerLabelMode = 'barNumber' | 'barBeat' | 'bbt';

export function formatMusicalRulerLabel(
  barPosition: number,
  beatsPerBar: number = BEATS_PER_BAR,
  mode: MusicalRulerLabelMode = 'barNumber'
): string {
  const bpb = Math.max(1, beatsPerBar);
  const offset = Math.max(0, barPosition - 1);
  const whole = Math.floor(offset + 1e-9);
  const beatsFloat = (offset - whole) * bpb;
  const beatIndex = Math.min(bpb - 1, Math.floor(beatsFloat + 1e-9));
  const tick = Math.min(4, Math.floor((beatsFloat - beatIndex) * 4 + 1e-9) + 1);
  const barNum = whole + 1;
  if (mode === 'barNumber') {
    return String(barNum);
  }
  if (mode === 'barBeat') {
    return `${barNum}.${beatIndex + 1}`;
  }
  return `${String(barNum).padStart(3, '0')}.${beatIndex + 1}.${tick}`;
}

export interface MusicalRulerMark {
  barPosition: number;
  kind: 'bar' | 'beat' | 'sub';
  label: string | null;
}

export function musicalRulerMarks(
  visible: VisibleBarRange,
  zoomLevel: number,
  beatsPerBar: number = BEATS_PER_BAR
): MusicalRulerMark[] {
  const bpb = Math.max(1, beatsPerBar);
  const pxBar = pixelsPerBar(zoomLevel, bpb);
  const pxBeat = pixelsPerBeatZoom(zoomLevel);
  const barEvery = Math.max(1, Math.ceil(MIN_RULER_LABEL_PX / Math.max(pxBar, 1)));
  const step = adaptiveGridStepBars(pxBar);
  const beatBars = 1 / bpb;
  const showBeatTicks = step <= beatBars + 1e-9;
  const showBeatLabels = showBeatTicks && pxBeat >= 40;
  const showBbtLabels = showBeatTicks && pxBeat >= 88;
  const showSubs = step < 1 - 1e-9 && step * pxBar >= MIN_RULER_SUB_PX;
  const subPx = step * pxBar;

  const marks: MusicalRulerMark[] = [];
  const startBar = Math.max(1, visible.startBar);
  const endBar = Math.max(startBar, visible.endBar);

  for (let bar = startBar; bar <= endBar; bar += 1) {
    const onMajor = (bar - 1) % barEvery === 0;
    marks.push({
      barPosition: bar,
      kind: 'bar',
      label: onMajor ? formatMusicalRulerLabel(bar, bpb, 'barNumber') : null
    });

    if (!showSubs) {
      continue;
    }

    if (showBeatTicks) {
      for (let beat = 1; beat < bpb; beat += 1) {
        const pos = bar + beat / bpb;
        marks.push({
          barPosition: pos,
          kind: 'beat',
          label: showBeatLabels ? formatMusicalRulerLabel(pos, bpb, showBbtLabels ? 'bbt' : 'barBeat') : null
        });
      }
    }

    for (let t = step; t < 1 - 1e-9; t += step) {
      const nearBeat = Math.abs(t / beatBars - Math.round(t / beatBars)) < 1e-6;
      if (showBeatTicks && nearBeat) {
        continue;
      }
      const pos = bar + t;
      marks.push({
        barPosition: pos,
        kind: 'sub',
        label: showBbtLabels && subPx >= 28 ? formatMusicalRulerLabel(pos, bpb, 'bbt') : null
      });
    }
  }

  return marks;
}

export interface VisibleBarRange {
  startBar: number;
  endBar: number;
}

export interface VisibleTrackRange {
  startIndex: number;
  endIndex: number;
}

export function visibleBarRange(
  scrollLeft: number,
  viewportWidth: number,
  totalBars: number,
  zoomLevel: number,
  beatsPerBar: number = BEATS_PER_BAR
): VisibleBarRange {
  const bars = Math.max(1, totalBars);
  // Before the scroller is measured, viewportWidth is 0. Culling to ~2 bars
  // would unmount the rest of the arrangement while playback still runs.
  if (!Number.isFinite(viewportWidth) || viewportWidth <= 0) {
    return { startBar: 1, endBar: bars };
  }
  const barWidth = Math.max(1e-9, pixelsPerBar(zoomLevel, beatsPerBar));
  const overscanBars = 8;
  const startBar = Math.max(1, Math.floor(scrollLeft / barWidth) + 1 - overscanBars);
  const endBar = Math.min(
    bars,
    Math.ceil((scrollLeft + viewportWidth) / barWidth) + overscanBars
  );

  return { startBar, endBar };
}

export function visibleTrackRange(
  scrollTop: number,
  viewportHeight: number,
  trackCount: number
): VisibleTrackRange {
  const overscanTracks = 2;
  const startIndex = Math.max(0, Math.floor(scrollTop / TRACK_ROW_HEIGHT_PX) - overscanTracks);
  const visibleTrackCount = Math.ceil(viewportHeight / TRACK_ROW_HEIGHT_PX) + overscanTracks * 2;
  const endIndex = Math.min(trackCount, startIndex + visibleTrackCount);

  return { startIndex, endIndex };
}

export function snapToGrid(position: number, gridSizeBars: number): number {
  return Math.round(position / gridSizeBars) * gridSizeBars;
}

/** Timeline zoom presets spanning structure through 1/32 editing. */
export const TIMELINE_ZOOM_LEVELS = [0.5, 0.65, 1, 1.55, 3.35, 6, 10, 16] as const;

export type TimelineZoomPreset = (typeof TIMELINE_ZOOM_LEVELS)[number];

/** 0-based timeline origin: first beat index of a clip (for alignment with playhead in bars*beats space). */
export function clipStartBeat(
  startBar: number,
  beatsPerBar: number = BEATS_PER_BAR
): number {
  const b = Math.max(1, beatsPerBar);
  return Math.max(0, (startBar - 1) * b);
}

export function clipDurationBeats(lengthBars: number, beatsPerBar: number = BEATS_PER_BAR): number {
  const b = Math.max(1, beatsPerBar);
  return Math.max(0, lengthBars * b);
}

/** Pixels from timeline origin (x=0 at bar 1) to the clip's left edge. */
export function clipLeftPx(
  startBar: number,
  zoomLevel: number,
  beatsPerBar: number = BEATS_PER_BAR
): number {
  return barToX(startBar, zoomLevel, beatsPerBar);
}

/** Clip block width in px from bar length. */
export function clipWidthPx(
  lengthBars: number,
  zoomLevel: number,
  beatsPerBar: number = BEATS_PER_BAR
): number {
  return Math.max(pixelsPerBeatZoom(zoomLevel), barLengthToWidth(lengthBars, zoomLevel, beatsPerBar));
}

/** Playhead X in timeline content space; `playheadOffsetBars` is 0-based bars from project start. */
export function playheadXPx(
  playheadOffsetBars: number,
  zoomLevel: number,
  beatsPerBar: number = BEATS_PER_BAR
): number {
  return Math.max(0, barLengthToWidth(playheadOffsetBars, zoomLevel, beatsPerBar));
}

/**
 * Seconds for one bar at BPM. Pulse = 60/bpm seconds (quarter when denominator is 4).
 */
export function barDurationSecondsAtBpm(bpm: number, beatsPerBar: number = BEATS_PER_BAR): number {
  return (Math.max(1, beatsPerBar) * 60) / Math.max(bpm, 1);
}

/**
 * 0-based playhead position in bars from transport time and BPM (no lookup — derive from seconds).
 */
export function playheadBarsFromSeconds(
  seconds: number,
  bpm: number,
  beatsPerBar: number = BEATS_PER_BAR
): number {
  const barSec = barDurationSecondsAtBpm(bpm, beatsPerBar);
  return barSec > 0 ? seconds / barSec : 0;
}

/** Half-open loop region [startBar, endBar) in 1-based bars; clamped to project. */
export function clampPlaybackLoopRegion(
  startBar: number,
  endBar: number,
  totalBars: number
): { startBar: number; endBar: number } {
  const safeTotal = Math.max(2, Math.floor(totalBars));
  let lo = Math.max(1, Math.min(Math.floor(startBar), safeTotal));
  let hi = Math.max(lo + 1, Math.min(Math.ceil(endBar), safeTotal + 1));
  if (hi <= lo) {
    hi = Math.min(lo + 1, safeTotal + 1);
  }
  return { startBar: lo, endBar: hi };
}

export function computeLibraryMidiDropPlacement(input: {
  clientX: number;
  clientY: number;
  boundsLeft: number;
  boundsTop: number;
  scrollLeft: number;
  scrollTop: number;
  zoomLevel: number;
  beatsPerBar: number;
  beatUnit: number;
  gridSize: GridSize;
  altKey: boolean;
  hasTracks: boolean;
  trackCount: number;
}): { barStart: number; trackIndex: number | null } {
  const rawBar = xToBarPosition(
    input.clientX - input.boundsLeft + input.scrollLeft,
    input.zoomLevel,
    input.beatsPerBar
  );
  const barStart =
    input.hasTracks && input.trackCount > 0
      ? Math.max(
          1,
          input.altKey || input.gridSize === 'off'
            ? rawBar
            : snapMusicalBar(rawBar, input.gridSize, input.beatsPerBar, input.beatUnit)
        )
      : 1;

  if (!input.hasTracks || input.trackCount <= 0) {
    return { barStart, trackIndex: null };
  }

  const rawIndex = Math.floor(
    (input.clientY - input.boundsTop + input.scrollTop - RULER_HEIGHT_PX) / TRACK_ROW_HEIGHT_PX
  );
  if (rawIndex < 0) {
    return { barStart, trackIndex: 0 };
  }
  if (rawIndex >= input.trackCount) {
    return { barStart, trackIndex: null };
  }

  return { barStart, trackIndex: rawIndex };
}

export function nearestZoomPreset(currentZoom: number, direction: 1 | -1): number {
  const levels = [...TIMELINE_ZOOM_LEVELS];
  if (direction > 0) {
    const next = levels.find((z) => z > currentZoom + 0.02);
    return next ?? levels[levels.length - 1]!;
  }
  const prev = [...levels].reverse().find((z) => z < currentZoom - 0.02);
  return prev ?? levels[0]!;
}
