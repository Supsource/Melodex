import type { MusicProject } from '@common/types';

export const TIMELINE_BASE_PIXELS_PER_BAR = 112;
export const TIMELINE_MIN_ZOOM = 0.5;
export const TIMELINE_MAX_ZOOM = 4;
export const TRACK_HEADER_WIDTH = 170;
export const TRACK_ROW_HEIGHT_PX = 72;
export const RULER_HEIGHT_PX = 44;
export const LANE_INSET_PX = 0;
export const MAX_VISIBLE_GRID_LINES = 120;

/** Number of beats in one bar (4/4 time). */
export const BEATS_PER_BAR = 4;

/**
 * Number of steps per bar in the step-grid system.
 * 16 steps = one sixteenth-note resolution per bar.
 */
export const STEPS_PER_BAR = 16;

/** Number of steps per beat (STEPS_PER_BAR / BEATS_PER_BAR = 4). */
export const STEPS_PER_BEAT = STEPS_PER_BAR / BEATS_PER_BAR;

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

export function pixelsPerBar(zoomLevel: number): number {
  return TIMELINE_BASE_PIXELS_PER_BAR * zoomLevel;
}

export function pixelsPerBeat(project: MusicProject, zoomLevel: number): number {
  const signature = parseTimeSignature(project.timeSignature);
  return pixelsPerBar(zoomLevel) / signature.beatsPerBar;
}

export function pixelsPerStep(project: MusicProject, zoomLevel: number): number {
  const signature = parseTimeSignature(project.timeSignature);
  return pixelsPerBeat(project, zoomLevel) / subdivisionCount(signature.beatUnit);
}

export function pixelsPerResolution(
  project: MusicProject,
  zoomLevel: number,
  resolution: GridResolution
): number {
  switch (resolution) {
    case GridResolution.BAR:
      return pixelsPerBar(zoomLevel);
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
  let resolution = getGridResolution(zoomLevel);
  let lineSpacing = pixelsPerResolution(project, zoomLevel, resolution);

  while (
    resolution !== GridResolution.BAR &&
    lineSpacing > 0 &&
    viewportWidth / lineSpacing > MAX_VISIBLE_GRID_LINES
  ) {
    resolution = coarsenGridResolution(resolution);
    lineSpacing = pixelsPerResolution(project, zoomLevel, resolution);
  }

  return resolution;
}

export function totalTimelineWidth(project: MusicProject, zoomLevel: number): number {
  return project.durationBars * pixelsPerBar(zoomLevel);
}

export function barToX(barStart: number, zoomLevel: number): number {
  return (barStart - 1) * pixelsPerBar(zoomLevel);
}

export function barLengthToWidth(barLength: number, zoomLevel: number): number {
  return barLength * pixelsPerBar(zoomLevel);
}

export function xToBar(x: number, zoomLevel: number): number {
  return Math.floor(x / pixelsPerBar(zoomLevel)) + 1;
}

export interface VisibleBarRange {
  startBar: number;
  endBar: number;
}

export function visibleBarRange(
  scrollLeft: number,
  viewportWidth: number,
  project: MusicProject,
  zoomLevel: number
): VisibleBarRange {
  const barWidth = pixelsPerBar(zoomLevel);
  const overscanBars = 2;
  const startBar = Math.max(1, Math.floor(scrollLeft / barWidth) + 1 - overscanBars);
  const endBar = Math.min(
    project.durationBars,
    Math.ceil((scrollLeft + viewportWidth) / barWidth) + overscanBars
  );

  return { startBar, endBar };
}

// ---------------------------------------------------------------------------
// Step-grid pixel helpers (16 steps / bar, fixed resolution)
// ---------------------------------------------------------------------------

/**
 * Width of one sixteenth-note step in pixels.
 * Always uses the 16-step grid regardless of time-signature subdivisions.
 *
 * @example pixelsPerGridStep(1)  // → 7 px  (112 / 16)
 * @example pixelsPerGridStep(2)  // → 14 px
 */
export function pixelsPerGridStep(zoomLevel: number): number {
  return pixelsPerBar(zoomLevel) / STEPS_PER_BAR;
}

/**
 * Convert a clip-relative step index to a pixel X position.
 * `barStart` is the 1-based bar number where the clip begins.
 */
export function stepToX(step: number, barStart: number, zoomLevel: number): number {
  const clipOriginX = barToX(barStart, zoomLevel);
  return clipOriginX + step * pixelsPerGridStep(zoomLevel);
}

/**
 * Convert an absolute pixel X position to the nearest step index,
 * given the clip's barStart.
 */
export function xToStep(x: number, barStart: number, zoomLevel: number): number {
  const clipOriginX = barToX(barStart, zoomLevel);
  const relativeX = x - clipOriginX;
  return Math.round(relativeX / pixelsPerGridStep(zoomLevel));
}

/**
 * Snap a pixel drag offset (relative to clip start) to the nearest step boundary.
 * Returns the pixel-snapped offset.
 *
 * Usage: pass `delta` from a pointer-move event, get back a grid-snapped delta.
 */
export function snapXToStep(deltaX: number, zoomLevel: number): number {
  const stepPx = pixelsPerGridStep(zoomLevel);
  return Math.round(deltaX / stepPx) * stepPx;
}

/**
 * Convert a step count to bars (floating), for clip-width calculations.
 * Clip width = `bars * pixelsPerBar` = `steps * pixelsPerGridStep`.
 */
export function stepsToBarWidth(steps: number, zoomLevel: number): number {
  return steps * pixelsPerGridStep(zoomLevel);
}
