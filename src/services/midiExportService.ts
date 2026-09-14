import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { Midi } from '@tonejs/midi';

import { getTrackClips } from '../common/tracks';
import { resolveClipNotes } from '../common/patterns';
import { PPQ, type Clip, type MusicProject, type Track } from '../common/types';
import { logLaunchExport } from './launchGenerationBaseline';

export interface MidiExportResult {
  files: string[];
}

export function beatsPerBarFromTimeSignature(timeSignature: string | undefined): number {
  const [numerator, denominator] = (timeSignature ?? '4/4').split('/').map(Number);
  if (!numerator || !denominator) {
    return 4;
  }
  return numerator * (4 / denominator);
}

function sanitizeFileName(name: string): string {
  return name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim() || 'track';
}

/** Convert clip-relative PPQ ticks to absolute beats from project start (bar 1 = beat 0). */
function absoluteBeats(clip: Clip, startTick: number, beatsPerBar: number): number {
  const clipStartBars0 = Math.max(0, clip.startBar - 1);
  return clipStartBars0 * beatsPerBar + startTick / PPQ;
}

function trackHasMidiNotes(track: Track, project: MusicProject): boolean {
  return getTrackClips(track).some(
    (clip) => (clip.kind !== 'audio') && resolveClipNotes(clip, project).length > 0
  );
}

function addTrackToMidi(midi: Midi, track: Track, project: MusicProject): void {
  const midiTrack = midi.addTrack();
  const role = track.role ? ` [${track.role}]` : '';
  midiTrack.name = `${track.name}${role}`;
  if (typeof track.gmProgram === 'number') {
    midiTrack.instrument.number = track.gmProgram;
  }

  const isDrums = track.type === 'drums' || track.type === 'percussion';
  if (isDrums) {
    midiTrack.channel = 9;
  }

  for (const clip of getTrackClips(track)) {
    if (clip.kind === 'audio' || clip.muted) continue;
    for (const note of resolveClipNotes(clip, project)) {
      const pitch = typeof note.pitch === 'number' ? note.pitch : note.midi;
      const startTick = typeof note.startTick === 'number' ? note.startTick : 0;
      const durationTicks =
        typeof note.durationTicks === 'number' && note.durationTicks > 0
          ? note.durationTicks
          : PPQ / 4;
      const velocity =
        typeof note.velocity === 'number'
          ? Math.min(1, Math.max(0, note.velocity / 127))
          : 0.8;

      if (typeof pitch !== 'number' || !Number.isFinite(pitch)) continue;

      midiTrack.addNote({
        midi: Math.round(pitch),
        time: absoluteBeats(clip, startTick, beatsPerBarFromTimeSignature(project.timeSignature)) *
          (60 / Math.max(1, project.bpm)),
        duration: (durationTicks / PPQ) * (60 / Math.max(1, project.bpm)),
        velocity
      });
    }
  }
}

function stampArrangementMarkers(midi: Midi, project: MusicProject): void {
  const beatsPerBar = beatsPerBarFromTimeSignature(project.timeSignature);
  const meta = midi.header.meta ?? [];
  for (const section of project.arrangement) {
    const ticks = Math.max(0, (section.startBar - 1) * beatsPerBar * PPQ);
    meta.push({
      type: 'marker',
      text: `${section.type}${section.id ? `:${section.id}` : ''}`,
      ticks
    } as (typeof meta)[number]);
  }
  midi.header.meta = meta;
}

function buildCombinedMidi(project: MusicProject, tracks: Track[]): Midi {
  const midi = new Midi();
  midi.header.setTempo(project.bpm);
  const [num, den] = (project.timeSignature ?? '4/4').split('/').map(Number);
  if (num && den) {
    midi.header.timeSignatures.push({
      ticks: 0,
      timeSignature: [num, den],
      measures: 0
    });
  }

  for (const track of tracks) {
    addTrackToMidi(midi, track, project);
  }
  stampArrangementMarkers(midi, project);
  return midi;
}

function buildSingleTrackMidi(project: MusicProject, track: Track): Midi {
  return buildCombinedMidi(project, [track]);
}

/**
 * Write one `.mid` per MIDI track plus a combined multitrack file into `outputDir`.
 */
export async function exportProjectMidi(
  project: MusicProject,
  outputDir: string,
  selectedTrackIds?: string[]
): Promise<MidiExportResult> {
  await mkdir(outputDir, { recursive: true });

  const midiTracks = project.tracks.filter((track) => {
    if (!trackHasMidiNotes(track, project)) return false;
    if (selectedTrackIds && selectedTrackIds.length > 0) {
      return selectedTrackIds.includes(track.id);
    }
    return true;
  });

  const files: string[] = [];
  const projectSlug = sanitizeFileName(project.name || 'project');

  for (const track of midiTracks) {
    const midi = buildSingleTrackMidi(project, track);
    const filePath = join(outputDir, `${projectSlug} - ${sanitizeFileName(track.name)}.mid`);
    await writeFile(filePath, Buffer.from(midi.toArray()));
    files.push(filePath);
  }

  if (midiTracks.length > 0) {
    const combined = buildCombinedMidi(project, midiTracks);
    const combinedPath = join(outputDir, `${projectSlug} - all tracks.mid`);
    await writeFile(combinedPath, Buffer.from(combined.toArray()));
    files.push(combinedPath);
  }

  const noteCount = midiTracks.reduce(
    (sum, track) =>
      sum +
      getTrackClips(track).reduce((clipSum, clip) => {
        if (clip.kind === 'audio' || clip.muted) return clipSum;
        return clipSum + resolveClipNotes(clip, project).length;
      }, 0),
    0
  );
  const beatsPerBar = beatsPerBarFromTimeSignature(project.timeSignature);
  const durationSeconds =
    ((project.durationBars ?? 0) * beatsPerBar * 60) / Math.max(1, project.bpm);
  logLaunchExport(files, noteCount, durationSeconds);

  return { files };
}
