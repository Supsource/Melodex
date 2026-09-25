import type { MusicProject, Track } from './types';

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

/**
 * Inverse of `barsToTransportTime` under Tone’s default 4/4 `bars:beats:sixteenths`.
 * Live playback/export schedule MIDI with those Transport strings, not raw `attackSeconds`.
 */
export function transportTimeToSeconds(transport: string, bpm: number): number {
  const parts = transport.split(':');
  const bars = Number(parts[0]);
  const beats = Number(parts[1]);
  const sixteenths = Number(parts[2]);
  const quantizedBars =
    (Number.isFinite(bars) ? bars : 0) +
    (Number.isFinite(beats) ? beats : 0) / 4 +
    (Number.isFinite(sixteenths) ? sixteenths : 0) / 16;
  return barsToSeconds(quantizedBars, bpm);
}

/**
 * Tone `Transport.position` string for fractional bar offsets with an arbitrary meter.
 * Uses sixteenth subdivisions within each beat (same convention as `barsToTransportTime`).
 */
export function barsToTransportTimeWithMeter(bars: number, beatsPerBar: number): string {
  const b = Math.max(1, Math.round(beatsPerBar));
  const safeBars = Math.max(0, bars);
  const wholeBars = Math.floor(safeBars);
  const beatRemainder = (safeBars - wholeBars) * b;
  const beats = Math.min(b - 1, Math.floor(beatRemainder));
  const fracBeat = beatRemainder - beats;
  const sixteenths = Math.round(clamp(fracBeat * 4, 0, 3));
  return `${wholeBars}:${beats}:${sixteenths}`;
}

export function dbToGain(db: number): number {
  return Math.pow(10, db / 20);
}

/**
 * File-backed clip gain. `volumeDb` is a fader, not a linear amplitude.
 * `routeGain` is 0 when the track is muted or excluded by solo, otherwise 1.
 */
export function audioClipPlaybackGain(volumeDb: number, routeGain: number, clipGainDb?: number): number {
  const volumeGain = dbToGain(volumeDb);
  const clipGain = clipGainDb != null ? dbToGain(clipGainDb) : 1;
  return routeGain * volumeGain * clipGain;
}

export function gainToDb(linear: number): number {
  const g = Math.max(1e-8, linear);
  return (20 * Math.log10(g));
}

export function beatsPerBarFromProject(project: Pick<MusicProject, 'timeSignature'> | null | undefined): number {
  const raw = project?.timeSignature?.trim();
  const m = raw?.match(/^(\d+)\s*\/\s*(\d+)$/);
  const n = Number(m?.[1] ?? 4);
  return Number.isFinite(n) && n > 0 ? n : 4;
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

/** Safe `{project}_{track}` base filename for stems (excluding extension). */
export function exportStemFileBase(projectName: string, trackName: string): string {
  const p = sanitizeExportName(projectName || 'project');
  const t = sanitizeExportName(trackName || 'track');
  return `${p}_${t}`;
}
