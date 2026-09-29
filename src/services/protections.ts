import { getTrackClips } from '../common/tracks';
import type { MusicProject, Track } from '../common/types';
import { placeTrackNotes } from './midiAnalysis';

/**
 * A scope the agent has chosen to keep untouched (for example because the user asked it to).
 * The runtime enforces it mechanically on every tool call; it never decides what to protect.
 */
export interface Protection {
  id: string;
  trackId?: string;
  trackName?: string;
  /** 1-based, inclusive. When omitted the protection covers the whole track / whole timeline. */
  startBar?: number;
  endBar?: number;
  note?: string;
}

export function describeProtection(p: Protection): string {
  const who = p.trackName ? `track "${p.trackName}"` : p.trackId ? `track ${p.trackId}` : 'all tracks';
  const where = p.startBar !== undefined || p.endBar !== undefined ? ` bars ${p.startBar ?? 1}–${p.endBar ?? 'end'}` : '';
  return `${p.id}: ${who}${where}${p.note ? ` (${p.note})` : ''}`;
}

function trackSignature(project: MusicProject, track: Track, p: Protection): string {
  const notes = placeTrackNotes(project, track, {
    ...(p.startBar !== undefined ? { startBar: p.startBar } : {}),
    ...(p.endBar !== undefined ? { endBar: p.endBar } : {})
  })
    .map((n) => `${n.absTick}:${n.durationTicks}:${n.pitch}:${n.velocity}`)
    .sort()
    .join('|');
  const wholeTrack = p.startBar === undefined && p.endBar === undefined;
  const clips = wholeTrack
    ? getTrackClips(track).map((c) => `${c.id}@${c.startBar}+${c.lengthBars}${c.muted ? 'm' : ''}`).sort().join(',')
    : '';
  const settings = wholeTrack
    ? JSON.stringify([track.instrumentId ?? null, track.volume, track.pan, track.muted, track.solo, track.insertFx ?? null])
    : '';
  return `${notes}#${clips}#${settings}`;
}

/** Returns human-readable violations (empty when every protected scope is unchanged). */
export function protectionViolations(before: MusicProject, after: MusicProject, protections: readonly Protection[]): string[] {
  const out: string[] = [];
  for (const p of protections) {
    const targets = p.trackId ? before.tracks.filter((t) => t.id === p.trackId) : before.tracks;
    for (const t of targets) {
      const next = after.tracks.find((x) => x.id === t.id);
      const label = `${describeProtection(p)}`;
      if (!next) {
        if (p.startBar === undefined && p.endBar === undefined) out.push(`"${t.name}" was removed (${label})`);
        else if (placeTrackNotes(before, t, { startBar: p.startBar ?? 1, ...(p.endBar !== undefined ? { endBar: p.endBar } : {}) }).length > 0) {
          out.push(`"${t.name}" was removed (${label})`);
        }
        continue;
      }
      if (trackSignature(before, t, p) !== trackSignature(after, next, p)) out.push(`"${t.name}" changed within protected scope (${label})`);
    }
  }
  return out;
}
