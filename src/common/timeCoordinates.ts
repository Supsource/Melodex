export const BEATS_PER_BAR = 4;
export const STEPS_PER_BEAT = 1;
export const TIME_UNIT = 'beat' as const;

export interface TimeCoord {
  bar: number;
  beat: number;
  sixteenth: number;
}

export function barsToTimeCoord(bars: number): TimeCoord {
  const safeBars = Math.max(0, bars);
  const wholeBars = Math.floor(safeBars);
  const beatsFloat = (safeBars - wholeBars) * BEATS_PER_BAR;
  const beats = Math.floor(beatsFloat);
  const sixteenth = Math.round((beatsFloat - beats) * 4);
  
  return {
    bar: wholeBars + 1,
    beat: beats,
    sixteenth
  };
}

export function timeCoordToBars(coord: TimeCoord): number {
  return (coord.bar - 1) + coord.beat / BEATS_PER_BAR + coord.sixteenth / (BEATS_PER_BAR * 4);
}

export function barsToTransportPosition(bars: number, beatsPerBar = BEATS_PER_BAR): string {
  const safeBars = Math.max(0, bars);
  const wholeBars = Math.floor(safeBars);
  const beatsFloat = (safeBars - wholeBars) * beatsPerBar;
  const beats = Math.floor(beatsFloat);
  const sixteenth = Math.round((beatsFloat - beats) * 4);
  return `${wholeBars}:${beats}:${sixteenth}`;
}

export function transportPositionToBars(pos: string | null | undefined): number {
  if (!pos || typeof pos !== 'string') return 0;
  
  const parts = pos.split(':');
  if (parts.length < 2) return 0;
  
  const bars = parseInt(parts[0] ?? '0', 10) || 0;
  const beats = parseInt(parts[1] ?? '0', 10) || 0;
  const sixteenth = parts.length >= 3 ? parseInt(parts[2] ?? '0', 10) || 0 : 0;
  
  return bars + beats / BEATS_PER_BAR + sixteenth / (BEATS_PER_BAR * 4);
}

export function barsToSeconds(bars: number, bpm: number): number {
  return bars * (240 / Math.max(bpm, 1));
}

export function secondsToBars(seconds: number, bpm: number): number {
  return seconds / (240 / Math.max(bpm, 1));
}

export function transportSecondsToBars(seconds: number, bpm: number): number {
  return secondsToBars(seconds, bpm);
}

export function barsToTransportSeconds(bars: number, bpm: number): number {
  return barsToSeconds(bars, bpm);
}