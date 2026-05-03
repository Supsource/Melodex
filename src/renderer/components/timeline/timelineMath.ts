import { getProjectLength } from '@common/project';
import type { MusicProject } from '@common/types';
import type { GridSize } from '@/hooks/useTimelineStore';

export const PX_PER_BEAT = 40;
export const BEATS_PER_BAR = 4;
export const TIMELINE_MIN_ZOOM = 0.5;
export const TIMELINE_MAX_ZOOM = 4;
export const TRACK_HEADER_WIDTH = 170;
export const TRACK_ROW_HEIGHT_PX = 64;
/** Total sticky ruler height (section strip + bar row). */
export const RULER_HEIGHT_PX = 56;
/** Upper strip for section names (INTRO / VERSE / …). */
export const RULER_SECTION_STRIP_PX = 18;
/** Lower area for bar numbers and beat ticks. */
export const RULER_BAR_ROW_PX = RULER_HEIGHT_PX - RULER_SECTION_STRIP_PX;
export const LANE_INSET_PX = 0;
export const MAX_VISIBLE_GRID_LINES = 120;
export const TIMELINE_BASE_PIXELS_PER_BAR = PX_PER_BEAT * BEATS_PER_BAR;

export enum GridResolution {
  BAR = 'bar',
  BEAT = 'beat',
  HALF_BEAT = 'half-beat',
  QUARTER_BEAT = 'quarter-beat'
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

export function getGridResolution(zoomLevel: number): GridResolution {
  if (zoomLevel < 0.75) return GridResolution.BAR;
  if (zoomLevel < 1.5) return GridResolution.BEAT;
  if (zoomLevel < 3) return GridResolution.HALF_BEAT;
  return GridResolution.QUARTER_BEAT;
}

export function projectBeatsPerBar(project: Pick<MusicProject, 'timeSignature'> | null | undefined): number {
  if (!project) return BEATS_PER_BAR;
  return parseTimeSignature(project.timeSignature ?? '4/4').beatsPerBar;
}

export function pixelsPerBar(zoomLevel: number, beatsPerBar: number = BEATS_PER_BAR): number {
  return beatsPerBar * PX_PER_BEAT * zoomLevel;
}

export function resolutionToBarStep(project: MusicProject, resolution: GridResolution): number {
  const b = projectBeatsPerBar(project);
  switch (resolution) {
    case GridResolution.BAR:
      return 1;
    case GridResolution.BEAT:
      return 1 / b;
    case GridResolution.HALF_BEAT:
      return 1 / (b * 2);
    case GridResolution.QUARTER_BEAT:
      return 1 / (b * 4);
  }
}

export function pixelsPerBeat(project: MusicProject, zoomLevel: number): number {
  return PX_PER_BEAT * zoomLevel;
}

export function pixelsPerStep(project: MusicProject, zoomLevel: number): number {
  return (PX_PER_BEAT * zoomLevel) / 4;
}

export function pixelsPerResolution(
  project: MusicProject,
  zoomLevel: number,
  resolution: GridResolution
): number {
  const bbp = projectBeatsPerBar(project);
  switch (resolution) {
    case GridResolution.BAR:
      return pixelsPerBar(zoomLevel, bbp);
    case GridResolution.BEAT:
      return pixelsPerBeat(project, zoomLevel);
    case GridResolution.HALF_BEAT:
      return pixelsPerBeat(project, zoomLevel) / 2;
    case GridResolution.QUARTER_BEAT:
      return pixelsPerStep(project, zoomLevel);
  }
}

export function coarsenGridResolution(resolution: GridResolution): GridResolution {
  switch (resolution) {
    case GridResolution.QUARTER_BEAT:
      return GridResolution.HALF_BEAT;
    case GridResolution.HALF_BEAT:
      return GridResolution.BEAT;
    case GridResolution.BEAT:
      return GridResolution.BAR;
    default:
      return GridResolution.BAR;
  }
}

export function getAdaptiveGridResolution(
  project: MusicProject,
  zoomLevel: number,
  viewportWidth: number
): GridResolution {
  const pxPerBeat = PX_PER_BEAT * zoomLevel;
  const b = projectBeatsPerBar(project);
  if (pxPerBeat * b >= 24) {
    return GridResolution.QUARTER_BEAT;
  }
  if (pxPerBeat * 2 >= 24) {
    return GridResolution.HALF_BEAT;
  }
  if (pxPerBeat >= 18) {
    return GridResolution.BEAT;
  }
  return GridResolution.BAR;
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
  zoomLevel: number = 1
): number {
  const step = gridSize;
  return Number((Math.round(rawBar / step) * step).toFixed(4));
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
