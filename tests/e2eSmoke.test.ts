/**
 * E2E smoke test — exercises the core DAW pipeline end-to-end:
 * generate → mutate (move, split, transpose) → verify integrity.
 *
 * This is a pure-logic test (no Electron/browser) that validates
 * the unified mutation layer works correctly with generated projects.
 */

import { describe, expect, it } from 'vitest';

import { generateSongFromParams } from '../src/core-music/bridge/generationService';
import type { MusicProject, Track, Clip } from '../src/common/types';
import {
  moveOneClipInProject,
  splitClipInProject,
  deleteClipsInProject,
  addSectionToProject,
  deleteSectionFromProject,
  transposeClipNotesInProject,
  setTrackMixerInProject,
} from '../src/services/projectMutation';

/**
 * The adapter returns a shape where clips are at track.clips directly.
 * Normalize into full MusicProject by populating track.midiData.clips.
 */
function makeProject(): MusicProject {
  const { project: raw } = generateSongFromParams({
    tempo: 120,
    key: 'C Major',
    genre: 'pop',
    mood: 'happy',
    seed: 42,
  });

  const rawAny = raw as Record<string, unknown>;
  const rawTracks = (rawAny.tracks ?? []) as Array<Record<string, unknown>>;

  const tracks: Track[] = rawTracks.map((t) => {
    const clips = (t.clips ?? []) as Clip[];
    return {
      ...t,
      midiData: { clips },
    } as unknown as Track;
  });

  return {
    ...rawAny,
    tracks,
  } as unknown as MusicProject;
}

describe('E2E smoke: generate → mutate → verify', () => {
  it('generates a project with tracks, clips, and notes', () => {
    const project = makeProject();
    expect(project.tracks.length).toBeGreaterThan(0);

    const allClips = project.tracks.flatMap(
      (t) => t.midiData?.clips ?? []
    );
    expect(allClips.length).toBeGreaterThan(0);

    const allNotes = allClips.flatMap((c) => c.notes);
    expect(allNotes.length).toBeGreaterThan(0);
  });

  it('moves a clip within the project', () => {
    const project = makeProject();
    const track = project.tracks.find(
      (t) => (t.midiData?.clips?.length ?? 0) > 0
    )!;
    const clip = track.midiData!.clips[0]!;
    const noteCount = clip.notes.length;

    const updated = moveOneClipInProject(
      project,
      track.id,
      clip.id,
      clip.startBar + 2,
      track.id
    );

    const movedClip = updated.tracks
      .flatMap((t) => t.midiData?.clips ?? [])
      .find((c) => c.id === clip.id)!;
    expect(movedClip).toBeDefined();
    expect(movedClip.notes.length).toBe(noteCount);
  });

  it('splits a clip into two', () => {
    const project = makeProject();
    const track = project.tracks.find((t) => {
      const clips = t.midiData?.clips ?? [];
      return clips.some((c) => c.lengthBars > 2);
    })!;
    expect(track).toBeDefined();
    const clip = track.midiData!.clips.find((c) => c.lengthBars > 2)!;

    const splitBar = clip.startBar + Math.floor(clip.lengthBars / 2);
    const updated = splitClipInProject(project, track.id, clip.id, splitBar);

    const trackAfter = updated.tracks.find((t) => t.id === track.id)!;
    const originalClipCount = track.midiData!.clips.length;
    expect(trackAfter.midiData!.clips.length).toBe(originalClipCount + 1);
  });

  it('deletes clips', () => {
    const project = makeProject();
    const track = project.tracks.find(
      (t) => (t.midiData?.clips?.length ?? 0) > 0
    )!;
    const clip = track.midiData!.clips[0]!;

    const updated = deleteClipsInProject(project, new Set([clip.id]));

    const remaining = updated.tracks
      .flatMap((t) => t.midiData?.clips ?? [])
      .filter((c) => c.id === clip.id);
    expect(remaining.length).toBe(0);
  });

  it('transposes clip notes by semitones', () => {
    const project = makeProject();
    const track = project.tracks.find(
      (t) =>
        t.type !== 'drums' &&
        (t.midiData?.clips ?? []).some((c) => c.notes.length > 0)
    )!;
    expect(track).toBeDefined();
    const clip = track.midiData!.clips.find((c) => c.notes.length > 0)!;
    const originalPitches = clip.notes.map((n) => n.pitch);

    const updated = transposeClipNotesInProject(
      project,
      track.id,
      clip.id,
      3
    );

    const transposed = updated.tracks
      .find((t) => t.id === track.id)!
      .midiData!.clips.find((c) => c.id === clip.id)!;
    transposed.notes.forEach((n, i) => {
      expect(n.pitch).toBe(originalPitches[i]! + 3);
    });
  });

  it('adds and removes a section', () => {
    const project = makeProject();
    const sectionCount = project.arrangement.length;

    const withSection = addSectionToProject(project, 'bridge' as any, 33, 8);
    expect(withSection.arrangement.length).toBe(sectionCount + 1);

    const addedSection = withSection.arrangement.find((s) => s.type === ('bridge' as any));
    expect(addedSection).toBeDefined();

    const withoutSection = deleteSectionFromProject(withSection, addedSection!.id);
    expect(withoutSection.arrangement.length).toBe(sectionCount);
  });

  it('sets track mixer params without losing clips', () => {
    const project = makeProject();
    const track = project.tracks.find(
      (t) => (t.midiData?.clips?.length ?? 0) > 0
    )!;
    const clipCount = track.midiData!.clips.length;

    const updated = setTrackMixerInProject(project, track.id, {
      volume: -6,
      pan: 0.5,
      muted: true,
    });

    const t = updated.tracks.find((tr) => tr.id === track.id)!;
    expect(t.volume).toBe(-6);
    expect(t.pan).toBe(0.5);
    expect(t.muted).toBe(true);
    expect(t.midiData!.clips.length).toBe(clipCount);
  });

  it('full pipeline: generate → transpose → split → delete → verify integrity', () => {
    let project = makeProject();
    const totalTracksBefore = project.tracks.length;

    const melTrack = project.tracks.find(
      (t) =>
        t.type !== 'drums' &&
        (t.midiData?.clips ?? []).some((c) => c.notes.length > 0)
    )!;
    expect(melTrack).toBeDefined();
    const melClip = melTrack.midiData!.clips.find(
      (c) => c.notes.length > 0
    )!;

    project = transposeClipNotesInProject(
      project,
      melTrack.id,
      melClip.id,
      -2
    );

    if (melClip.lengthBars > 2) {
      project = splitClipInProject(
        project,
        melTrack.id,
        melClip.id,
        melClip.startBar + Math.floor(melClip.lengthBars / 2)
      );
    }

    const otherTrack = project.tracks.find(
      (t) =>
        t.id !== melTrack.id &&
        (t.midiData?.clips?.length ?? 0) > 0
    );
    if (otherTrack) {
      const victimClip = otherTrack.midiData!.clips[0]!;
      project = deleteClipsInProject(project, new Set([victimClip.id]));
    }

    expect(project.tracks.length).toBe(totalTracksBefore);

    for (const track of project.tracks) {
      for (const clip of track.midiData?.clips ?? []) {
        expect(clip.startBar).toBeGreaterThanOrEqual(1);
        expect(clip.lengthBars).toBeGreaterThan(0);
        for (const note of clip.notes) {
          expect(note.pitch).toBeGreaterThanOrEqual(0);
          expect(note.pitch).toBeLessThanOrEqual(127);
        }
      }
    }
  });
});
