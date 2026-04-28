import type { MusicProject, Track } from './types';
const BEATS_PER_BAR = 4;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function barsToSeconds(bars: number, bpm: number): number {
  return bars * (240 / Math.max(bpm, 1));
}

export function barsToTransportTime(bars: number): string {
  const safeBars = Math.max(0, bars);
  const wholeBars = Math.floor(safeBars);
  const beatsFloat = (safeBars - wholeBars) * 4;
  const beats = Math.floor(beatsFloat);
  const sixteenths = Math.round((beatsFloat - beats) * 4);
  return `${wholeBars}:${beats}:${sixteenths}`;
}

export function beatsToTransportTime(beats: number): string {
  return barsToTransportTime(beats / BEATS_PER_BAR);
}

export function dbToGain(db: number): number {
  return Math.pow(10, db / 20);
}

export function getAudibleTracks(project: MusicProject): Track[] {
  const hasSolo = project.tracks.some((track) => track.solo);

  return project.tracks.filter((track) => {
    if (track.muted) {
      return false;
    }

    return !hasSolo || track.solo;
  });
}

export function sanitizeExportName(value: string): string {
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return normalized || 'track';
}
