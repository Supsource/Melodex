import type { TimeCoord, ZoomLevel, ClipLayout } from '../types';

export const BEATS_PER_BAR = 4;
export const PX_PER_BEAT = 40;
export const PX_PER_BAR = PX_PER_BEAT * BEATS_PER_BAR;

export const ZOOM_LEVELS: ZoomLevel[] = [
  { pxPerBeat: 5, pxPerBar: 20, label: 'Structure', snapResolution: 'bar' },
  { pxPerBeat: 10, pxPerBar: 40, label: 'Section', snapResolution: 'bar' },
  { pxPerBeat: 20, pxPerBar: 80, label: 'Phrase', snapResolution: 'beat' },
  { pxPerBeat: 40, pxPerBar: 160, label: 'Beat', snapResolution: '1/4' },
  { pxPerBeat: 80, pxPerBar: 320, label: '1/8', snapResolution: '1/8' },
  { pxPerBeat: 160, pxPerBar: 640, label: '1/16', snapResolution: '1/16' },
  { pxPerBeat: 320, pxPerBar: 1280, label: '1/32', snapResolution: '1/32' },
];

export function barToX(bar: number, pxPerBar: number): number {
  return bar * pxPerBar;
}

export function xToBar(x: number, pxPerBar: number): number {
  return x / pxPerBar;
}

export function xToBarSnapped(x: number, pxPerBar: number, resolution: string): number {
  const rawBar = xToBar(x, pxPerBar);
  return snapBarToGrid(rawBar, resolution);
}

export function beatToX(beat: number, pxPerBeat: number): number {
  return beat * pxPerBeat;
}

export function xToBeat(x: number, pxPerBeat: number): number {
  return x / pxPerBeat;
}

export function barsToTimeCoord(bars: number): TimeCoord {
  const bar = Math.floor(bars);
  const beat = Math.floor((bars - bar) * BEATS_PER_BAR);
  const sixteenth = Math.floor(((bars - bar) * BEATS_PER_BAR - beat) * 4);
  return { bar, beat, sixteenth, tick: 0 };
}

export function timeCoordToBars(coord: TimeCoord): number {
  return coord.bar + coord.beat / BEATS_PER_BAR + coord.sixteenth / (BEATS_PER_BAR * 4);
}

export function barsToTransportPosition(bars: number, beatsPerBar = BEATS_PER_BAR): string {
  const bar = Math.floor(bars);
  const beat = Math.floor((bars - bar) * beatsPerBar) + 1;
  const sixteenth = Math.floor(((bars - bar) * beatsPerBar - (beat - 1)) * 4) + 1;
  return `${bar + 1}:${Math.min(beat, beatsPerBar)}:${Math.min(sixteenth, 4)}`;
}

export function transportPositionToBars(pos: string | null | undefined): number {
  if (!pos) return 0;
  const parts = pos.split(':').map(Number);
  if (parts.length < 2) return 0;
  const p0 = parts[0] ?? 1;
  const p1 = parts[1] ?? 1;
  const p2 = parts[2] ?? 1;
  return (p0 - 1) + (p1 - 1) / BEATS_PER_BAR + (p2 - 1) / (BEATS_PER_BAR * 4);
}

export function barsToSeconds(bars: number, bpm: number): number {
  return bars * (240 / bpm);
}

export function secondsToBars(seconds: number, bpm: number): number {
  return seconds / (240 / bpm);
}

export function snapBarToGrid(rawBar: number, resolution: string): number {
  switch (resolution) {
    case 'bar': return Math.round(rawBar);
    case 'beat': return Math.round(rawBar * BEATS_PER_BAR) / BEATS_PER_BAR;
    case '1/4': return Math.round(rawBar * 4) / 4;
    case '1/8': return Math.round(rawBar * 8) / 8;
    case '1/16': return Math.round(rawBar * 16) / 16;
    case '1/32': return Math.round(rawBar * 32) / 32;
    default: return rawBar;
  }
}

export function gridResolutionFromPxPerBar(pxPerBar: number): string {
  if (pxPerBar < 30) return 'bar';
  if (pxPerBar < 60) return 'beat';
  if (pxPerBar < 120) return '1/4';
  if (pxPerBar < 240) return '1/8';
  if (pxPerBar < 480) return '1/16';
  return '1/32';
}

export function visibleBarRange(scrollLeft: number, viewportWidth: number, pxPerBar: number): { startBar: number; endBar: number } {
  const startBar = Math.max(0, xToBar(scrollLeft, pxPerBar) - 1);
  const endBar = xToBar(scrollLeft + viewportWidth, pxPerBar) + 2;
  return { startBar, endBar };
}

export function clipLayout(clipStartBar: number, clipLength: number, pxPerBar: number, trackIndex: number, trackHeight: number): ClipLayout {
  return {
    leftPx: barToX(clipStartBar, pxPerBar),
    widthPx: barToX(clipLength, pxPerBar),
    topPx: trackIndex * trackHeight,
    heightPx: trackHeight - 2,
  };
}

export function playheadXPx(playheadBars: number, pxPerBar: number): number {
  return playheadBars * pxPerBar;
}

export function playheadBarsFromSeconds(seconds: number, bpm: number): number {
  return secondsToBars(seconds, bpm);
}

export function nearestZoomLevel(pxPerBar: number): ZoomLevel {
  const first = ZOOM_LEVELS[0];
  if (!first) return { pxPerBeat: 40, pxPerBar: 160, label: 'Beat', snapResolution: '1/4' };
  let closest = first;
  let minDist = Infinity;
  for (const level of ZOOM_LEVELS) {
    const dist = Math.abs(level.pxPerBar - pxPerBar);
    if (dist < minDist) {
      minDist = dist;
      closest = level;
    }
  }
  return closest;
}

export function barDurationSeconds(bpm: number): number {
  return 240 / bpm;
}
