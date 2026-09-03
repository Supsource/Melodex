import { PPQ } from './types';
import { BEATS_PER_BAR } from '../renderer/components/timeline/timelineMath';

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

/** Classic DAW bar.beat.tick readout (1-based). `bars` is 0-based continuous bar offset. Tick is MIDI PPQ per beat. */
export function formatBbt(bars: number, beatsPerBar = BEATS_PER_BAR, ppq = PPQ): string {
  const bpb = Math.max(1, beatsPerBar);
  const pulse = Math.max(1, Math.round(ppq));
  const safeBars = Math.max(0, bars);
  const wholeBars = Math.floor(safeBars);
  const beatsFloat = (safeBars - wholeBars) * bpb;
  const beatIndex = Math.min(bpb - 1, Math.floor(beatsFloat));
  const fracBeat = Math.max(0, beatsFloat - beatIndex);
  const tick = Math.min(pulse, Math.floor(fracBeat * pulse) + 1);
  const bar = String(wholeBars + 1).padStart(3, '0');
  return `${bar}.${beatIndex + 1}.${String(tick).padStart(3, '0')}`;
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

/** Wall-clock seconds for a 0-based bar offset at the given meter. */
export function musicalBarsToSeconds(bars: number, bpm: number, beatsPerBar = BEATS_PER_BAR): number {
  const bpb = Math.max(1, beatsPerBar);
  return Math.max(0, bars) * ((bpb * 60) / Math.max(bpm, 1));
}

/** Elapsed / length clock: `m:ss.t` or `h:mm:ss.t`. */
export function formatClockSeconds(totalSeconds: number): string {
  const s = Math.max(0, totalSeconds);
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const whole = Math.floor(secs);
  const tenths = Math.min(9, Math.floor((secs - whole) * 10));
  const mm = hours > 0 ? String(minutes).padStart(2, '0') : String(minutes);
  const ss = `${String(whole).padStart(2, '0')}.${tenths}`;
  if (hours > 0) {
    return `${hours}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}