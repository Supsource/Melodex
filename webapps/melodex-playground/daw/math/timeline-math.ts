import { getClipLength, getClipStartBar, getProjectLength } from "../../../../src/common/project";
import { getTrackClips } from "../../../../src/common/tracks";
import type { MusicProject } from "../../../../src/common/types";

export const PX_PER_BEAT = 40;
export const BEATS_PER_BAR = 4;
export const TIMELINE_MIN_ZOOM = 0.5;
export const TIMELINE_MAX_ZOOM = 16;
export const TRACK_HEADER_WIDTH = 220;
export const TRACK_ROW_HEIGHT_PX = 72;
export const RULER_HEIGHT_PX = 56;
export const KEYBOARD_WIDTH_PX = 56;
export const PIANO_ROW_HEIGHT = 14;

export type GridSize = "off" | "1bar" | "1/2" | "1/4" | "1/8" | "1/16" | "1/32";

export function clampZoom(zoomLevel: number): number {
  return Math.min(TIMELINE_MAX_ZOOM, Math.max(TIMELINE_MIN_ZOOM, zoomLevel));
}

export function parseTimeSignature(timeSignature: string): { beatsPerBar: number; beatUnit: number } {
  const match = timeSignature.trim().match(/^(\d+)\s*\/\s*(\d+)$/);
  const beatsPerBar = Number(match?.[1] ?? 4);
  const beatUnit = Number(match?.[2] ?? 4);
  return {
    beatsPerBar: Number.isFinite(beatsPerBar) && beatsPerBar > 0 ? beatsPerBar : 4,
    beatUnit: Number.isFinite(beatUnit) && beatUnit > 0 ? beatUnit : 4,
  };
}

export function projectBeatsPerBar(project: Pick<MusicProject, "timeSignature"> | null | undefined): number {
  if (!project) return BEATS_PER_BAR;
  return parseTimeSignature(project.timeSignature ?? "4/4").beatsPerBar;
}

export function pixelsPerBar(zoomLevel: number, beatsPerBar: number = BEATS_PER_BAR): number {
  return beatsPerBar * PX_PER_BEAT * zoomLevel;
}

export function barToX(barStart: number, zoomLevel: number, beatsPerBar: number = BEATS_PER_BAR): number {
  return (barStart - 1) * pixelsPerBar(zoomLevel, beatsPerBar);
}

/** 1-based fractional bar from an X coordinate inside the scrolled timeline content. */
export function xToBarPosition(x: number, zoomLevel: number, beatsPerBar: number = BEATS_PER_BAR): number {
  return x / Math.max(1e-9, pixelsPerBar(zoomLevel, beatsPerBar)) + 1;
}

export function contentXFromClient(clientX: number, contentLeft: number): number {
  return clientX - contentLeft;
}

export function clientXToBarPosition(
  clientX: number,
  contentLeft: number,
  zoomLevel: number,
  beatsPerBar: number = BEATS_PER_BAR
): number {
  return xToBarPosition(contentXFromClient(clientX, contentLeft), zoomLevel, beatsPerBar);
}

export function deltaBarsFromPixels(
  deltaX: number,
  zoomLevel: number,
  beatsPerBar: number = BEATS_PER_BAR
): number {
  return deltaX / Math.max(1e-9, pixelsPerBar(zoomLevel, beatsPerBar));
}

export function barLengthToWidth(barLength: number, zoomLevel: number, beatsPerBar: number = BEATS_PER_BAR): number {
  return barLength * pixelsPerBar(zoomLevel, beatsPerBar);
}

export function clipWidthPx(lengthBars: number, zoomLevel: number, beatsPerBar: number = BEATS_PER_BAR): number {
  return Math.max(PX_PER_BEAT * zoomLevel, barLengthToWidth(lengthBars, zoomLevel, beatsPerBar));
}

export function playheadXPx(playheadOffsetBars: number, zoomLevel: number, beatsPerBar: number = BEATS_PER_BAR): number {
  return Math.max(0, barLengthToWidth(playheadOffsetBars, zoomLevel, beatsPerBar));
}

export function barDurationSecondsAtBpm(bpm: number, beatsPerBar: number = BEATS_PER_BAR): number {
  return (Math.max(1, beatsPerBar) * 60) / Math.max(bpm, 1);
}

export function playheadBarsFromSeconds(
  seconds: number,
  bpm: number,
  beatsPerBar: number = BEATS_PER_BAR
): number {
  const barSec = barDurationSecondsAtBpm(bpm, beatsPerBar);
  return barSec > 0 ? seconds / barSec : 0;
}

export function arrangementBarCount(project: MusicProject | null): number {
  if (!project) return 16;
  let clipEnd = 0;
  for (const track of project.tracks) {
    for (const clip of getTrackClips(track)) {
      clipEnd = Math.max(clipEnd, getClipStartBar(clip) + getClipLength(clip) - 1);
    }
  }
  return Math.max(16, getProjectLength(project), project.durationBars ?? 0, clipEnd);
}

export function formatClock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

export function instrumentLabel(track: { type?: string; instrumentId?: string }): string {
  const raw = track.instrumentId ?? track.type ?? "instrument";
  return String(raw).replace(/_/g, " ");
}

export function gridStepBars(gridSize: GridSize): number | null {
  switch (gridSize) {
    case "off":
      return null;
    case "1bar":
      return 1;
    case "1/2":
      return 0.5;
    case "1/4":
      return 0.25;
    case "1/8":
      return 0.125;
    case "1/16":
      return 0.0625;
    case "1/32":
      return 0.03125;
    default:
      return 0.25;
  }
}

/** Smallest allowed clip length: one grid unit, or a 16th-note bar when snap is off. */
export function minClipLengthBars(gridSize: GridSize): number {
  return gridStepBars(gridSize) ?? 0.0625;
}

export function snapClipStartBar(bar: number, gridSize: GridSize): number {
  const raw = Number.isFinite(bar) ? bar : 1;
  const step = gridStepBars(gridSize);
  const snapped = step && step > 0 ? Math.round(raw / step) * step : raw;
  return Math.max(1, snapped);
}

export function snapClipLengthBars(length: number, gridSize: GridSize): number {
  const step = minClipLengthBars(gridSize);
  const raw = Number.isFinite(length) ? length : step;
  return Math.max(step, Math.round(raw / step) * step);
}
