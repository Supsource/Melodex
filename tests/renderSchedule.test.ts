import { describe, expect, it } from 'vitest';

import { barsToTransportTime, beatsPerBarFromProject, getAudibleTracks } from '../src/common/audioRender';
import { barsToTicks } from '../src/common/clips';
import { attackReleaseBarsInClipWindow, shouldScheduleClip } from '../src/common/midiSchedule';
import { filterValidNotes } from '../src/common/midiViewLayout';
import { resolveClipNotes } from '../src/common/patterns';
import {
  hasPlayableContent,
  isFileAudioSource,
  isLegacyStemAudioTrack,
  trackHasAudioClips
} from '../src/common/playback';
import { getProjectContentEndBar0 } from '../src/common/project';
import { buildRenderSchedule, getProjectContentDurationSeconds } from '../src/common/renderSchedule';
import { getTrackClips } from '../src/common/tracks';
import { PROJECT_VERSION, type MusicProject, type Track } from '../src/common/types';

function noteAt(startTick: number, durationTicks: number, id = 'n1') {
  return {
    id,
    pitch: 60,
    startTick,
    durationTicks,
    velocity: 96,
    channel: 0
  };
}

function midiTrack(partial: Partial<Track> & Pick<Track, 'id' | 'clips'>): Track {
  return {
    name: partial.name ?? partial.id,
    type: 'piano',
    color: '#fff',
    volume: 0,
    pan: 0,
    muted: false,
    solo: false,
    midiData: { clips: partial.clips },
    ...partial
  };
}

function makeProject(tracks: Track[], extra?: Partial<MusicProject>): MusicProject {
  const now = new Date().toISOString();
  return {
    version: PROJECT_VERSION,
    id: 'p',
    name: 'Sched',
    createdAt: now,
    updatedAt: now,
    bpm: 85,
    key: 'C Major',
    timeSignature: '4/4',
    arrangement: [{ id: 's1', type: 'verse', startBar: 1, length: 8 }],
    tracks,
    metadata: {},
    ...extra
  };
}

/**
 * Golden copy of the MIDI window loop that lived in AudioEngine.scheduleProject
 * before extraction. Do not "improve" (no meter-aware Transport strings, no
 * skipping clip-window clamping / heal). Mute/solo stands in for
 * `calculateTrackGain === 0`; voice existence is applied by the engine/export
 * consumers, not this pure event list.
 */
function legacyScheduleProjectMidiWindows(project: MusicProject) {
  const beatsPerBar = beatsPerBarFromProject(project);
  const events: Array<{
    trackId: string;
    clipId: string;
    attackBars: number;
    releaseBars: number;
    transportAttack: string;
    transportRelease: string;
    pitch: number;
  }> = [];

  const hasSolo = project.tracks.some((t) => t.solo);

  for (const track of project.tracks) {
    if (trackHasAudioClips(track) || isLegacyStemAudioTrack(track)) {
      continue;
    }
    if (track.muted || (hasSolo && !track.solo)) {
      continue;
    }
    for (const clip of getTrackClips(track)) {
      if (!shouldScheduleClip(clip)) {
        continue;
      }
      for (const noteEvent of filterValidNotes(resolveClipNotes(clip, project))) {
        const windowed = attackReleaseBarsInClipWindow(clip, noteEvent, beatsPerBar);
        if (!windowed) {
          continue;
        }
        const { attackBars, releaseBars } = windowed;
        events.push({
          trackId: track.id,
          clipId: clip.id,
          attackBars,
          releaseBars,
          transportAttack: barsToTransportTime(attackBars),
          transportRelease: barsToTransportTime(releaseBars),
          pitch: noteEvent.pitch
        });
      }
    }
  }
  return events;
}

describe('buildRenderSchedule matches AudioEngine.scheduleProject MIDI', () => {
  const clip = {
    id: 'c1',
    trackId: 't1',
    startBar: 1,
    lengthBars: 8,
    length: 8,
    section: 'verse' as const,
    pattern: 'x',
    updatedAt: 't',
    notes: [noteAt(0, barsToTicks(1)), noteAt(barsToTicks(2), barsToTicks(0.5), 'n2')]
  };

  it('produces the same attack/release bars and Transport strings', () => {
    const project = makeProject([midiTrack({ id: 't1', clips: [clip] })]);
    const schedule = buildRenderSchedule(project);
    const legacy = legacyScheduleProjectMidiWindows(project);
    expect(schedule.notes.map((n) => ({
      trackId: n.trackId,
      clipId: n.clipId,
      attackBars: n.attackBars,
      releaseBars: n.releaseBars,
      transportAttack: n.transportAttack,
      transportRelease: n.transportRelease,
      pitch: n.note.pitch
    }))).toEqual(legacy);
  });

  it('clip-relative tick 0 at startBar 1 attacks at bar 0', () => {
    const project = makeProject([midiTrack({ id: 't1', clips: [clip] })]);
    const first = buildRenderSchedule(project).notes[0];
    expect(first?.attackBars).toBe(0);
    expect(first?.transportAttack).toBe(barsToTransportTime(0));
  });

  it('heals absolute ticks the same way as playback (no +clipStart shift)', () => {
    const t0 = 4;
    const abs = {
      id: 'n_abs',
      pitch: 60,
      startTick: barsToTicks(t0 + 0.5),
      durationTicks: barsToTicks(0.25),
      time: t0 + 0.5,
      duration: 0.25,
      velocity: 96,
      channel: 0
    };
    const lateClip = {
      id: 'c5',
      trackId: 't1',
      startBar: 5,
      lengthBars: 4,
      length: 4,
      section: 'verse' as const,
      pattern: 'x',
      updatedAt: 't',
      notes: [abs]
    };
    const project = makeProject([midiTrack({ id: 't1', clips: [lateClip] })]);
    const schedule = buildRenderSchedule(project);
    const legacy = legacyScheduleProjectMidiWindows(project);
    expect(schedule.notes).toHaveLength(1);
    expect(schedule.notes[0]?.attackBars).toBe(t0 + 0.5);
    expect(schedule.notes[0]?.releaseBars).toBe(t0 + 0.75);
    expect(schedule.notes.map((n) => n.attackBars)).toEqual(legacy.map((n) => n.attackBars));
  });

  it('clamps release to the clip window and does not schedule out-of-window notes', () => {
    const long = {
      id: 'n_long',
      pitch: 64,
      startTick: barsToTicks(3.5),
      durationTicks: barsToTicks(2),
      time: 3.5,
      duration: 2,
      velocity: 96,
      channel: 0
    };
    const outside = {
      id: 'n_out',
      pitch: 67,
      startTick: barsToTicks(10),
      durationTicks: barsToTicks(1),
      velocity: 96,
      channel: 0
    };
    const windowClip = {
      id: 'c1',
      trackId: 't1',
      startBar: 1,
      lengthBars: 4,
      length: 4,
      section: 'verse' as const,
      pattern: 'x',
      updatedAt: 't',
      notes: [long, outside]
    };
    const project = makeProject([midiTrack({ id: 't1', clips: [windowClip] })]);
    const schedule = buildRenderSchedule(project);
    expect(schedule.notes).toHaveLength(1);
    expect(schedule.notes[0]?.releaseBars).toBe(4);
    expect(legacyScheduleProjectMidiWindows(project)).toHaveLength(1);
    expect(legacyScheduleProjectMidiWindows(project)[0]?.releaseBars).toBe(4);
  });

  it('skips muted clips and muted tracks', () => {
    const mutedClip = { ...clip, id: 'cm', muted: true };
    const project = makeProject([
      midiTrack({ id: 't-mute', muted: true, clips: [clip] }),
      midiTrack({ id: 't-ok', clips: [mutedClip] })
    ]);
    expect(buildRenderSchedule(project).notes).toEqual([]);
    expect(legacyScheduleProjectMidiWindows(project)).toEqual([]);
    expect(getAudibleTracks(project).map((t) => t.id)).toEqual(['t-ok']);
  });

  it('uses meter for tick→bar conversion while Transport strings stay barsToTransportTime', () => {
    const project = makeProject([midiTrack({ id: 't1', clips: [clip] })], { timeSignature: '3/4' });
    const schedule = buildRenderSchedule(project);
    const legacy = legacyScheduleProjectMidiWindows(project);
    expect(schedule.beatsPerBar).toBe(3);
    expect(schedule.notes.map((n) => n.attackBars)).toEqual(legacy.map((n) => n.attackBars));
    expect(schedule.notes[0]?.transportAttack).toBe(barsToTransportTime(schedule.notes[0]!.attackBars));
  });

  it('content duration seconds is meter-aware and uses content end, not getProjectLength', () => {
    const fourFour = makeProject([midiTrack({ id: 't1', clips: [clip] })]);
    expect(getProjectContentDurationSeconds(fourFour)).toBeCloseTo((8 * 4 * 60) / 85, 5);
    const threeFour = makeProject([midiTrack({ id: 't1', clips: [clip] })], { timeSignature: '3/4' });
    expect(getProjectContentDurationSeconds(threeFour)).toBeCloseTo((8 * 3 * 60) / 85, 5);
  });

  it('contentEndBar0 is 8 for an 8-bar song starting at bar 1', () => {
    const project = makeProject([midiTrack({ id: 't1', clips: [clip] })]);
    expect(buildRenderSchedule(project).contentEndBar0).toBe(8);
    expect(getProjectContentEndBar0(project)).toBe(8);
  });

  it('still schedules MIDI when Track.source is a PFM provenance token', () => {
    for (const source of ['recipe', 'model_generated', 'fallback_template', 'absent'] as const) {
      const project = makeProject([midiTrack({ id: 't1', clips: [clip], source })]);
      const schedule = buildRenderSchedule(project);
      expect(isFileAudioSource(source), source).toBe(false);
      expect(isLegacyStemAudioTrack(project.tracks[0]!), source).toBe(false);
      expect(schedule.notes.length, source).toBeGreaterThan(0);
      expect(legacyScheduleProjectMidiWindows(project).length, source).toBe(schedule.notes.length);
      expect(hasPlayableContent(project), source).toBe(true);
    }
  });

  it('skips MIDI for remix-style filesystem stem paths', () => {
    const project = makeProject([
      midiTrack({ id: 't-stem', clips: [clip], source: '/tmp/drums.wav', type: 'drums' })
    ]);
    expect(isFileAudioSource('/tmp/drums.wav')).toBe(true);
    expect(isLegacyStemAudioTrack(project.tracks[0]!)).toBe(true);
    expect(buildRenderSchedule(project).notes).toEqual([]);
    expect(legacyScheduleProjectMidiWindows(project)).toEqual([]);
  });
});

describe('isFileAudioSource', () => {
  it('allowlists path-like audio identifiers', () => {
    expect(isFileAudioSource('file:///Users/me/stems/drums.wav')).toBe(true);
    expect(isFileAudioSource('audio/drums.wav')).toBe(true);
    expect(isFileAudioSource('C:\\stems\\bass.wav')).toBe(true);
    expect(isFileAudioSource('kick.mp3')).toBe(true);
  });

  it('does not treat provenance tokens as files', () => {
    expect(isFileAudioSource('recipe')).toBe(false);
    expect(isFileAudioSource('model_generated')).toBe(false);
    expect(isFileAudioSource('')).toBe(false);
    expect(isFileAudioSource(undefined)).toBe(false);
  });
});
