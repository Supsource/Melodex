/**
 * Unified project mutation layer.
 *
 * Every clip/track/section edit — whether triggered by manual UI, Copilot tools,
 * or the legacy MusicAction pipeline — goes through these pure functions.
 * Each takes a MusicProject and returns a new MusicProject (immutable updates).
 */

import { getProjectLength } from '../common/project';
import type {
  ArrangementSection,
  Clip,
  MidiClip,
  MidiNoteEvent,
  MusicProject,
  Section,
  Track,
  TrackEffectsConfig,
} from '../common/types';
import { syncClipFields } from '../common/clips';
import {
  createManualMidiClip,
  moveMidiClip,
  resizeMidiClip,
  splitMidiClip,
} from './clipEditor';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function trackClips(track: Track): Clip[] {
  return track.midiData?.clips ?? [];
}

function sortedClips(clips: Clip[]): Clip[] {
  return [...clips].sort((a, b) => a.startBar - b.startBar);
}

function replaceTrackClips(project: MusicProject, trackId: string, clips: Clip[]): MusicProject {
  return {
    ...project,
    tracks: project.tracks.map((t) =>
      t.id !== trackId
        ? t
        : { ...t, midiData: { ...(t.midiData ?? {}), clips: sortedClips(clips) } }
    ),
  };
}

// ---------------------------------------------------------------------------
// Clip operations
// ---------------------------------------------------------------------------

export function addClipToProject(
  project: MusicProject,
  trackId: string,
  barStart: number
): MusicProject {
  const track = project.tracks.find((t) => t.id === trackId);
  if (!track) return project;

  const clips = sortedClips(trackClips(track));

  const overlaps = clips.some(
    (c) => barStart >= c.startBar && barStart < c.startBar + c.lengthBars
  );
  if (overlaps) return project;

  const nextClip = clips.find((c) => c.startBar > barStart);
  const maxLen = nextClip
    ? Math.max(1, nextClip.startBar - barStart)
    : Math.max(1, getProjectLength(project) - barStart + 1);
  const clipLength = Math.min(4, maxLen);

  const newClip = createManualMidiClip(project, track, barStart, clipLength);
  return replaceTrackClips(project, trackId, [...clips, newClip]);
}

export function moveOneClipInProject(
  project: MusicProject,
  trackId: string,
  clipId: string,
  nextBarStart: number,
  destinationTrackId?: string
): MusicProject {
  const sourceTrack = project.tracks.find((t) => t.id === trackId);
  const targetTrack = project.tracks.find((t) => t.id === (destinationTrackId ?? trackId));
  if (!sourceTrack || !targetTrack) return project;

  const sourceClips = sortedClips(trackClips(sourceTrack));
  const targetClips = sortedClips(trackClips(targetTrack)).filter((c) => c.id !== clipId);
  const clip = sourceClips.find((c) => c.id === clipId);
  if (!clip) return project;

  const prevClip = [...targetClips].reverse().find((c) => c.startBar <= nextBarStart);
  const nextClip = targetClips.find((c) => c.startBar > nextBarStart);
  const safeBarStart = Math.max(
    prevClip ? prevClip.startBar + prevClip.lengthBars : 1,
    Math.min(
      nextBarStart,
      Math.max(1, (nextClip ? nextClip.startBar : getProjectLength(project) + 1) - clip.lengthBars)
    )
  );

  const movedClip = moveMidiClip(project, targetTrack, clip, safeBarStart);
  const isSameTrack = sourceTrack.id === targetTrack.id;

  return {
    ...project,
    tracks: project.tracks.map((t) =>
      isSameTrack && t.id === sourceTrack.id
        ? { ...t, midiData: { ...(t.midiData ?? {}), clips: sortedClips([...targetClips, movedClip]) } }
        : t.id === sourceTrack.id
          ? { ...t, midiData: { ...(t.midiData ?? {}), clips: trackClips(t).filter((c) => c.id !== clipId) } }
          : t.id === targetTrack.id
            ? { ...t, midiData: { ...(t.midiData ?? {}), clips: sortedClips([...targetClips, movedClip]) } }
            : t
    ),
  };
}

export function moveClipGroupInProject(
  project: MusicProject,
  moves: Array<{ trackId: string; clipId: string; nextBarStart: number; destinationTrackId?: string }>
): MusicProject {
  const ordered = [...moves].sort((a, b) => b.nextBarStart - a.nextBarStart);
  let next = project;
  for (const m of ordered) {
    next = moveOneClipInProject(next, m.trackId, m.clipId, m.nextBarStart, m.destinationTrackId);
  }
  return next;
}

export function resizeClipInProject(
  project: MusicProject,
  trackId: string,
  clipId: string,
  nextBarStart: number,
  nextBarLength: number
): MusicProject {
  const track = project.tracks.find((t) => t.id === trackId);
  if (!track) return project;

  const clips = sortedClips(trackClips(track));
  const idx = clips.findIndex((c) => c.id === clipId);
  if (idx === -1) return project;

  const clip = clips[idx]!;
  const prevClip = clips[idx - 1];
  const nextClip = clips[idx + 1];
  const prevEnd = prevClip ? prevClip.startBar + prevClip.lengthBars : 1;
  const nextStart = nextClip ? nextClip.startBar : getProjectLength(project) + 1;
  const minLen = 1 / 1920;
  const safeBarStart = Math.max(prevEnd, Math.min(nextBarStart, nextStart - minLen));
  const maxLen = nextStart - safeBarStart;
  const resized = resizeMidiClip(
    project,
    clip,
    safeBarStart,
    Math.max(minLen, Math.min(nextBarLength, maxLen))
  );

  return replaceTrackClips(
    project,
    trackId,
    clips.map((c) => (c.id === clipId ? resized : c))
  );
}

export function splitClipInProject(
  project: MusicProject,
  trackId: string,
  clipId: string,
  splitBar?: number
): MusicProject {
  const track = project.tracks.find((t) => t.id === trackId);
  if (!track) return project;

  const clip = trackClips(track).find((c) => c.id === clipId);
  if (!clip) return project;

  const bar = typeof splitBar === 'number' ? splitBar : clip.startBar + Math.floor(clip.lengthBars / 2);
  const parts = splitMidiClip(project, clip, bar);
  if (!parts) return project;

  return replaceTrackClips(
    project,
    trackId,
    [...trackClips(track).filter((c) => c.id !== clipId), ...parts]
  );
}

export function splitClipsAtPlayheadInProject(
  project: MusicProject,
  clipIds: Iterable<string>,
  playheadBar: number
): MusicProject {
  let next = project;
  for (const clipId of clipIds) {
    const track = next.tracks.find((t) => trackClips(t).some((c) => c.id === clipId));
    if (!track) continue;
    const clip = trackClips(track).find((c) => c.id === clipId);
    if (!clip) continue;
    if (playheadBar <= clip.startBar || playheadBar >= clip.startBar + clip.lengthBars) continue;

    const parts = splitMidiClip(next, clip, playheadBar);
    if (!parts) continue;

    next = replaceTrackClips(
      next,
      track.id,
      [...trackClips(track).filter((c) => c.id !== clipId), ...parts]
    );
  }
  return next;
}

export function duplicateClipsDeltaInProject(
  project: MusicProject,
  specs: Array<{ trackId: string; clipId: string; originStartBar: number }>,
  deltaBars: number
): MusicProject {
  if (specs.length === 0 || deltaBars === 0) return project;

  let next = project;
  for (const { trackId, clipId, originStartBar } of specs) {
    const track = next.tracks.find((t) => t.id === trackId);
    if (!track) continue;
    const clips = sortedClips(trackClips(track));
    const clip = clips.find((c) => c.id === clipId);
    if (!clip) continue;

    const dup = syncClipFields({
      ...clip,
      id: crypto.randomUUID(),
      trackId,
      startBar: originStartBar + deltaBars,
      length: clip.lengthBars,
      notes: clip.notes.map((n) => ({ ...n, id: crypto.randomUUID() })),
      updatedAt: new Date().toISOString(),
    });

    next = replaceTrackClips(next, trackId, [...clips, dup]);
  }
  return next;
}

export function deleteClipsInProject(
  project: MusicProject,
  clipIds: Iterable<string>
): MusicProject {
  const idSet = new Set(clipIds);
  if (idSet.size === 0) return project;

  return {
    ...project,
    tracks: project.tracks.map((t) => ({
      ...t,
      midiData: {
        ...(t.midiData ?? {}),
        clips: trackClips(t).filter((c) => !idSet.has(c.id)),
      },
    })),
  };
}

export function deleteOneClipInProject(
  project: MusicProject,
  trackId: string,
  clipId: string
): MusicProject {
  return {
    ...project,
    tracks: project.tracks.map((t) =>
      t.id !== trackId
        ? t
        : { ...t, midiData: { ...(t.midiData ?? {}), clips: trackClips(t).filter((c) => c.id !== clipId) } }
    ),
  };
}

export function updateClipNotesInProject(
  project: MusicProject,
  trackId: string,
  clipId: string,
  notes: MidiNoteEvent[]
): MusicProject {
  const track = project.tracks.find((t) => t.id === trackId);
  const clip = track ? trackClips(track).find((c) => c.id === clipId) : undefined;

  // Linked pattern instances write into the pattern bank so every instance updates.
  if (clip?.patternRef && project.patterns?.some((p) => p.id === clip.patternRef)) {
    return {
      ...project,
      patterns: project.patterns.map((p) => {
        if (p.id !== clip.patternRef) return p;
        return p.swing === undefined
          ? { ...p, notes }
          : { ...p, notes, swing: p.swing };
      }),
      tracks: project.tracks.map((t) =>
        t.id !== trackId
          ? t
          : {
              ...t,
              midiData: {
                ...(t.midiData ?? {}),
                clips: trackClips(t).map((c) =>
                  c.id !== clipId ? c : { ...c, updatedAt: new Date().toISOString() }
                ),
              },
            }
      ),
    };
  }

  return {
    ...project,
    tracks: project.tracks.map((t) =>
      t.id !== trackId
        ? t
        : {
            ...t,
            midiData: {
              ...(t.midiData ?? {}),
              clips: trackClips(t).map((c) =>
                c.id !== clipId ? c : { ...c, notes, updatedAt: new Date().toISOString() }
              ),
            },
          }
    ),
  };
}

export type ClipMetaPatch = Partial<
  Pick<MidiClip, 'name' | 'muted' | 'loop' | 'gainDb' | 'transpose' | 'startBar' | 'lengthBars'>
>;

export function updateClipMetaInProject(
  project: MusicProject,
  trackId: string,
  clipId: string,
  patch: ClipMetaPatch
): MusicProject {
  return {
    ...project,
    tracks: project.tracks.map((t) =>
      t.id !== trackId
        ? t
        : {
            ...t,
            midiData: {
              ...(t.midiData ?? {}),
              clips: trackClips(t).map((c) =>
                c.id !== clipId
                  ? c
                  : {
                      ...c,
                      ...patch,
                      updatedAt: new Date().toISOString()
                    }
              )
            }
          }
    )
  };
}

export function pasteClipInProject(
  project: MusicProject,
  trackId: string,
  barStart: number,
  sourceClip: MidiClip
): MusicProject {
  const track = project.tracks.find((t) => t.id === trackId);
  if (!track) return project;

  const clips = sortedClips(trackClips(track));
  const nextClip = clips.find((c) => c.startBar > barStart);
  const availableLen = nextClip
    ? Math.max(1, nextClip.startBar - barStart)
    : Math.max(1, getProjectLength(project) - barStart + 1);

  const pastedClip: MidiClip = {
    ...sourceClip,
    id: crypto.randomUUID(),
    trackId,
    startBar: barStart,
    lengthBars: Math.min(sourceClip.lengthBars, availableLen),
    barStart,
    barLength: Math.min(sourceClip.lengthBars, availableLen),
    updatedAt: new Date().toISOString(),
    notes: sourceClip.notes.map((n) => ({
      ...n,
      id: crypto.randomUUID(),
      time: typeof n.time === 'number' ? n.time - (sourceClip.startBar - 1) + (barStart - 1) : n.time,
    })),
  };

  return replaceTrackClips(project, trackId, [...clips, pastedClip]);
}

export function pasteClipsBundleInProject(
  project: MusicProject,
  items: Array<{ clip: MidiClip; trackId: string }>,
  pasteBarStart: number,
  fallbackTrackId: string
): MusicProject {
  if (items.length === 0) {
    return project;
  }
  const minStart = Math.min(...items.map((item) => item.clip.startBar));
  let next = project;
  for (const item of items) {
    const destTrackId = next.tracks.some((t) => t.id === item.trackId) ? item.trackId : fallbackTrackId;
    next = pasteClipInProject(next, destTrackId, pasteBarStart + (item.clip.startBar - minStart), item.clip);
  }
  return next;
}

// ---------------------------------------------------------------------------
// Section operations
// ---------------------------------------------------------------------------

export function addSectionToProject(
  project: MusicProject,
  type: ArrangementSection,
  startBar: number,
  length: number
): MusicProject {
  const newSection: Section = {
    id: `section-${crypto.randomUUID().slice(0, 8)}-${type}`,
    type,
    startBar,
    length: Math.max(4, length),
  };
  return {
    ...project,
    arrangement: [...project.arrangement, newSection].sort((a, b) => a.startBar - b.startBar),
    updatedAt: new Date().toISOString(),
  };
}

export function deleteSectionFromProject(
  project: MusicProject,
  sectionId: string
): MusicProject {
  return {
    ...project,
    arrangement: project.arrangement.filter((s) => s.id !== sectionId),
    updatedAt: new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Track mixer operations
// ---------------------------------------------------------------------------

export function setTrackMixerInProject(
  project: MusicProject,
  trackId: string,
  changes: { volume?: number; pan?: number; muted?: boolean; solo?: boolean }
): MusicProject {
  return {
    ...project,
    tracks: project.tracks.map((t) =>
      t.id !== trackId
        ? t
        : {
            ...t,
            ...(changes.volume !== undefined ? { volume: changes.volume } : {}),
            ...(changes.pan !== undefined ? { pan: changes.pan } : {}),
            ...(changes.muted !== undefined ? { muted: changes.muted } : {}),
            ...(changes.solo !== undefined ? { solo: changes.solo } : {}),
          }
    ),
    updatedAt: new Date().toISOString(),
  };
}

export function removeTrackFromProject(
  project: MusicProject,
  trackId: string
): MusicProject {
  return {
    ...project,
    tracks: project.tracks.filter((t) => t.id !== trackId),
    updatedAt: new Date().toISOString(),
  };
}

export function setTrackEffectsInProject(
  project: MusicProject,
  trackId: string,
  effects: Partial<TrackEffectsConfig>
): MusicProject {
  return {
    ...project,
    tracks: project.tracks.map((t) =>
      t.id !== trackId
        ? t
        : { ...t, effects: { ...(t.effects ?? {}), ...effects } }
    ),
    updatedAt: new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Note-level operations (for AI copilot tools)
// ---------------------------------------------------------------------------

export function transposeClipNotesInProject(
  project: MusicProject,
  trackId: string,
  clipId: string,
  semitones: number
): MusicProject {
  return {
    ...project,
    tracks: project.tracks.map((t) =>
      t.id !== trackId
        ? t
        : {
            ...t,
            midiData: {
              ...(t.midiData ?? {}),
              clips: trackClips(t).map((c) =>
                c.id !== clipId
                  ? c
                  : {
                      ...c,
                      notes: c.notes.map((n) => ({
                        ...n,
                        pitch: Math.max(0, Math.min(127, n.pitch + semitones)),
                        midi: typeof n.midi === 'number' ? Math.max(0, Math.min(127, n.midi + semitones)) : n.midi,
                      })),
                      updatedAt: new Date().toISOString(),
                    }
              ),
            },
          }
    ),
  };
}

export function quantizeClipNotesInProject(
  project: MusicProject,
  trackId: string,
  clipId: string,
  gridTicks: number
): MusicProject {
  if (gridTicks <= 0) return project;

  return {
    ...project,
    tracks: project.tracks.map((t) =>
      t.id !== trackId
        ? t
        : {
            ...t,
            midiData: {
              ...(t.midiData ?? {}),
              clips: trackClips(t).map((c) =>
                c.id !== clipId
                  ? c
                  : {
                      ...c,
                      notes: c.notes.map((n) => ({
                        ...n,
                        startTick: Math.round(n.startTick / gridTicks) * gridTicks,
                      })),
                      updatedAt: new Date().toISOString(),
                    }
              ),
            },
          }
    ),
  };
}

export function deleteNoteRangeInProject(
  project: MusicProject,
  trackId: string,
  clipId: string,
  fromTick: number,
  toTick: number
): MusicProject {
  return {
    ...project,
    tracks: project.tracks.map((t) =>
      t.id !== trackId
        ? t
        : {
            ...t,
            midiData: {
              ...(t.midiData ?? {}),
              clips: trackClips(t).map((c) =>
                c.id !== clipId
                  ? c
                  : {
                      ...c,
                      notes: c.notes.filter(
                        (n) => n.startTick < fromTick || n.startTick >= toTick
                      ),
                      updatedAt: new Date().toISOString(),
                    }
              ),
            },
          }
    ),
  };
}
