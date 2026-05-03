import { getProjectLength } from '@common/project';
import type { MusicProject } from '@common/types';
import type { GridSize } from '@/hooks/useTimelineStore';

export const PX_PER_BEAT = 40;
export const BEATS_PER_BAR = 4;
export const TIMELINE_MIN_ZOOM = 0.5;
export const TIMELINE_MAX_ZOOM = 4;
export const TRACK_HEADER_WIDTH = 170;
export const TRACK_ROW_HEIGHT_PX = 64;
/** Total sticky ruler height (section strip + bar numbers + time row). */
export const RULER_HEIGHT_PX = 56;
/** Upper strip for section names (INTRO / VERSE / …). */
export const RULER_SECTION_STRIP_PX = 18;
/** Bar number row (top). */
export const RULER_BAR_NUMBERS_ROW_PX = 20;
/** MM:SS row (bottom). */
export const RULER_TIME_ROW_PX = 18;
/** Combined bar + time area below section strip. */
export const RULER_BAR_ROW_PX = RULER_BAR_NUMBERS_ROW_PX + RULER_TIME_ROW_PX;
export const LANE_INSET_PX = 0;
export const MAX_VISIBLE_GRID_LINES = 120;
export const TIMELINE_BASE_PIXELS_PER_BAR = PX_PER_BEAT * BEATS_PER_BAR;

/** Zoom-driven grid / snap resolution (4/4-style bar subdivision labels). */
export type GridResolution = 'bar' | 'beat' | '1/4' | '1/8' | '1/16' | '1/32';

export function gridResolutionFromZoom(pxPerBar: number): GridResolution {
  if (pxPerBar >= 1024) return '1/32';
  if (pxPerBar >= 512) return '1/16';
  if (pxPerBar >= 256) return '1/8';
  if (pxPerBar >= 128) return '1/4';
  if (pxPerBar >= 64) return 'beat';
  return 'bar';
}

export function gridResolutionBars(res: GridResolution): number {
  const map: Record<GridResolution, number> = {
    bar: 1,
    beat: 0.25,
    '1/4': 0.25,
    '1/8': 0.125,
    '1/16': 0.0625,
    '1/32': 0.03125
  };
  return map[res];
}

export function snapToBars(rawBar: number, res: GridResolution): number {
  const q = gridResolutionBars(res);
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

export function pixelsPerBar(zoomLevel: number, beatsPerBar: number = BEATS_PER_BAR): number {
  return beatsPerBar * PX_PER_BEAT * zoomLevel;
}

export function pixelsPerBeat(project: MusicProject, zoomLevel: number): number {
  return PX_PER_BEAT * zoomLevel;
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
  const pxPerBeat = PX_PER_BEAT * zoomLevel;
  const beat = x / pxPerBeat;
  return Math.floor(beat / beatsPerBar) + 1;
}

export function xToBarPosition(x: number, zoomLevel: number, beatsPerBar: number = BEATS_PER_BAR): number {
  const pxPerBeat = PX_PER_BEAT * zoomLevel;
  const beat = x / pxPerBeat;
  return beat / beatsPerBar + 1;
}

export function snapBar(
  rawBar: number,
  gridSize: GridSize = 1,
  _zoomLevel: number = 1
): number {
  const step = gridSize;
  return Number((Math.round(rawBar / step) * step).toFixed(4));
}

/** Combines user grid size with zoom-resolution quantum (whichever is finer). */
export function snapBarWithZoom(
  rawBar: number,
  gridSize: GridSize,
  zoomLevel: number,
  beatsPerBar: number
): number {
  const pxPerBar = pixelsPerBar(zoomLevel, beatsPerBar);
  const zoomQ = gridResolutionBars(gridResolutionFromZoom(pxPerBar));
  const step = Math.max(Number(gridSize), zoomQ);
  return Number((Math.round(rawBar / step) * step).toFixed(6));
}

export function snapBarToGrid(bar: number, gridSizeBars: number): number {
  return Math.max(1, snapBar(bar, gridSizeBars as GridSize));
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
  const barWidth = pixelsPerBar(zoomLevel, beatsPerBar);
  const overscanBars = 2;
  const startBar = Math.max(1, Math.floor(scrollLeft / barWidth) + 1 - overscanBars);
  const endBar = Math.min(
    totalBars,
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

/** Timeline zoom presets: bar overview, beat-level, sixteenth-level (approx). */
export const TIMELINE_ZOOM_LEVELS = [0.65, 1.55, 3.35] as const;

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
  return clipStartBeat(startBar, beatsPerBar) * PX_PER_BEAT * zoomLevel;
}

/** Clip block width in px from bar length. */
export function clipWidthPx(
  lengthBars: number,
  zoomLevel: number,
  beatsPerBar: number = BEATS_PER_BAR
): number {
  return Math.max(PX_PER_BEAT * zoomLevel, clipDurationBeats(lengthBars, beatsPerBar) * PX_PER_BEAT * zoomLevel);
}

/** Playhead X in timeline content space; `playheadOffsetBars` is 0-based bars from project start. */
export function playheadXPx(
  playheadOffsetBars: number,
  zoomLevel: number,
  beatsPerBar: number = BEATS_PER_BAR
): number {
  const b = Math.max(1, beatsPerBar);
  return Math.max(0, playheadOffsetBars * b * PX_PER_BEAT * zoomLevel);
}

/**
 * Bar seconds for one bar at BPM (4/4 quarter = one beat = 60/bpm s).
 */
export function barDurationSecondsAtBpm(bpm: number): number {
  return 240 / Math.max(bpm, 1);
}

/**
 * 0-based playhead position in bars from transport time and BPM (no lookup — derive from seconds).
 */
export function playheadBarsFromSeconds(seconds: number, bpm: number): number {
  const barSec = barDurationSecondsAtBpm(bpm);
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

export function nearestZoomPreset(currentZoom: number, direction: 1 | -1): number {
  const levels = [...TIMELINE_ZOOM_LEVELS];
  if (direction > 0) {
    const next = levels.find((z) => z > currentZoom + 0.02);
    return next ?? levels[levels.length - 1]!;
  }
  const prev = [...levels].reverse().find((z) => z < currentZoom - 0.02);
  return prev ?? levels[0]!;
}
