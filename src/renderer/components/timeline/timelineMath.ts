import { getProjectLength } from '@common/project';
import type { MusicProject } from '@common/types';

export const TIMELINE_BASE_PIXELS_PER_BAR = 112;
export const TIMELINE_MIN_ZOOM = 0.5;
export const TIMELINE_MAX_ZOOM = 4;
export const TRACK_HEADER_WIDTH = 170;
export const TRACK_ROW_HEIGHT_PX = 44;
export const RULER_HEIGHT_PX = 44;
export const LANE_INSET_PX = 0;
export const MAX_VISIBLE_GRID_LINES = 120;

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

export function resolutionToBarStep(project: MusicProject, resolution: GridResolution): number {
  const signature = parseTimeSignature(project.timeSignature);
  const beatsPerBar = signature.beatsPerBar;

  switch (resolution) {
    case GridResolution.BAR:
      return 1;
    case GridResolution.BEAT:
      return 1 / beatsPerBar;
    case GridResolution.HALF_BEAT:
      return 1 / (beatsPerBar * 2);
    case GridResolution.QUARTER_BEAT:
      return 1 / (beatsPerBar * subdivisionCount(signature.beatUnit));
  }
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

export function totalTimelineWidth(project: MusicProject, zoomLevel: number, totalBars = getProjectLength(project) + 32): number {
  return totalBars * pixelsPerBar(zoomLevel);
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

export function xToBarPosition(x: number, zoomLevel: number): number {
  return x / pixelsPerBar(zoomLevel) + 1;
}

export function snapBar(project: MusicProject, rawBar: number, zoomLevel: number, viewportWidth = 0): number {
  const resolution = getAdaptiveGridResolution(project, zoomLevel, viewportWidth || pixelsPerBar(zoomLevel) * 8);
  const step = resolutionToBarStep(project, resolution);
  return Math.max(1, Number((Math.round((rawBar - 1) / step) * step + 1).toFixed(3)));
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
  zoomLevel: number
): VisibleBarRange {
  const barWidth = pixelsPerBar(zoomLevel);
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

export function snapBarToGrid(bar: number, gridSizeBars: number): number {
  return Math.max(1, snapToGrid(bar, gridSizeBars));
}
