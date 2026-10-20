import { barsToTicks, normalizeNoteVelocity } from './clips';
import { getPrimaryClipsUnmerged } from './project';
import type { MidiNoteEvent, MusicProject } from './types';

const CLIP_TICK_EPS = 2;

export type ReplaceClipNotesResult =
  | { ok: true; project: MusicProject }
  | { ok: false; error: string };

function mintNoteId(used: Set<string>, index: number): string {
  let n = 0;
  while (n < 10_000) {
    const id = `nte_${index.toString(36)}${n.toString(36)}`.slice(0, 16);
    if (!used.has(id)) {
      return id;
    }
    n += 1;
  }
  return `nte_${Date.now().toString(36)}`.slice(0, 16);
}

function sanitizeNoteId(raw: unknown, used: Set<string>, index: number): string {
  if (typeof raw === 'string') {
    const id = raw.trim().slice(0, 16);
    if (id.length > 0 && !used.has(id)) {
      return id;
    }
  }
  return mintNoteId(used, index);
}

export function replaceClipNotesInProject(
  project: MusicProject,
  trackId: string,
  clipId: string,
  notes: unknown
): ReplaceClipNotesResult {
  const track = project.tracks.find((row) => row.id === trackId);
  if (!track) {
    return { ok: false, error: `Unknown trackId ${trackId}` };
  }

  const clip = getPrimaryClipsUnmerged(track).find((row) => row.id === clipId);
  if (!clip) {
    return { ok: false, error: `Unknown clipId ${clipId} on track ${trackId}` };
  }

  if (!Array.isArray(notes)) {
    return { ok: false, error: 'notes must be an array' };
  }

  const clipTicks = barsToTicks(clip.lengthBars);
  const usedIds = new Set<string>();
  const nextNotes: MidiNoteEvent[] = [];

  for (let index = 0; index < notes.length; index += 1) {
    const raw = notes[index];
    if (typeof raw !== 'object' || raw === null) {
      return { ok: false, error: `Invalid note at index ${index}` };
    }
    const rec = raw as Record<string, unknown>;
    const pitch = typeof rec.pitch === 'number' ? rec.pitch : typeof rec.midi === 'number' ? rec.midi : NaN;
    if (!Number.isFinite(pitch) || pitch < 0 || pitch > 127) {
      return { ok: false, error: `Invalid pitch at index ${index}` };
    }
    const startTick = typeof rec.startTick === 'number' ? rec.startTick : NaN;
    const durationTicks = typeof rec.durationTicks === 'number' ? rec.durationTicks : NaN;
    if (!Number.isFinite(startTick) || startTick < 0) {
      return { ok: false, error: `Invalid startTick at index ${index}` };
    }
    if (!Number.isFinite(durationTicks) || durationTicks <= 0) {
      return { ok: false, error: `Invalid durationTicks at index ${index}` };
    }
    if (startTick >= clipTicks) {
      return { ok: false, error: `Note at index ${index} starts after the clip ends` };
    }
    // A note that starts inside the clip but rings past its end is trimmed to the clip boundary.
    const clampedDuration = Math.min(durationTicks, clipTicks - startTick);
    const velocity = normalizeNoteVelocity(rec.velocity);
    const channel =
      typeof rec.channel === 'number' && Number.isFinite(rec.channel)
        ? Math.max(0, Math.min(15, Math.round(rec.channel)))
        : 0;
    const id = sanitizeNoteId(rec.id, usedIds, index);
    usedIds.add(id);
    nextNotes.push({
      id,
      pitch: Math.round(pitch),
      startTick: Math.round(startTick),
      durationTicks: Math.max(1, Math.round(clampedDuration)),
      velocity,
      channel
    });
  }

  const nextClip = {
    ...clip,
    notes: nextNotes,
    startBar: clip.startBar,
    lengthBars: clip.lengthBars,
    barStart: clip.startBar,
    barLength: clip.lengthBars,
    updatedAt: new Date().toISOString()
  };

  return {
    ok: true,
    project: {
      ...project,
      tracks: project.tracks.map((row) => {
        if (row.id !== trackId) {
          return row;
        }
        const midiClips = row.midiData?.clips;
        if (midiClips) {
          return {
            ...row,
            midiData: {
              ...row.midiData,
              clips: midiClips.map((c) => (c.id === clipId ? nextClip : c))
            }
          };
        }
        return {
          ...row,
          clips: (row.clips ?? []).map((c) => (c.id === clipId ? nextClip : c))
        };
      }),
      updatedAt: new Date().toISOString()
    }
  };
}
