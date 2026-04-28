import { describe, expect, it } from 'vitest';

import type { MusicProject, Track } from '../src/common/types';
import { createProjectFromArrangement } from '../src/music/generators/arrangementMidiGenerator';
import { generateProjectMidi } from '../src/services/midiGenerator';

function notesForTrack(track: Track | undefined): number {
  return (track?.midiData?.clips ?? []).reduce((count, clip) => count + clip.notes.length, 0);
}

function melodyIntervals(project: MusicProject): number[] {
  const lead = project.tracks.find((track) => ['lead', 'synth_lead', 'pluck', 'violin', 'cello'].includes(track.type));
  if (!lead) return [];
  const notes = (lead.midiData?.clips ?? [])
    .flatMap((clip) => clip.notes)
    .sort((a, b) => a.time - b.time || a.midi - b.midi);
  const intervals: number[] = [];
  for (let i = 1; i < notes.length; i += 1) {
    intervals.push(Math.abs(notes[i]!.midi - notes[i - 1]!.midi));
  }
  return intervals;
}

function avg(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function repeatedThreeNoteFragmentCount(project: MusicProject): number {
  const lead = project.tracks.find((track) => ['lead', 'synth_lead', 'pluck', 'violin', 'cello'].includes(track.type));
  if (!lead) return 0;
  const midi = (lead.midiData?.clips ?? []).flatMap((clip) => clip.notes).sort((a, b) => a.time - b.time || a.midi - b.midi).map((n) => n.midi);
  if (midi.length < 6) return 0;
  const fragment = midi.slice(0, 3);
  let repeats = 0;
  for (let i = 1; i + fragment.length <= midi.length; i += 1) {
    const candidate = midi.slice(i, i + fragment.length);
    if (candidate.length === fragment.length && candidate.every((value, index) => value === fragment[index])) {
      repeats += 1;
    }
  }
  return repeats;
}

describe('Genre behavior distinctness runtime', () => {
  it('separates lofi, bollywood, and punjabi generation behavior', () => {
    const seed = 'genre-separation-seed';
    const trackSet: Array<Track['type']> = ['drums', 'percussion', 'bass', 'lead', 'pads'];
    const baseLofi = createProjectFromArrangement('lofi', 'medium', 88, 'A Minor', trackSet, seed);
    const baseBollywood = createProjectFromArrangement('bollywood', 'medium', 88, 'A Minor', trackSet, seed);
    const basePunjabi = createProjectFromArrangement('punjabi', 'medium', 88, 'A Minor', trackSet, seed);

    const lofi = generateProjectMidi(baseLofi, { style: 'lofi', mood: 'chill', generationToken: `genre-${seed}`, grooveEnabled: true });
    const bollywood = generateProjectMidi(baseBollywood, { style: 'bollywood', mood: 'emotional', generationToken: `genre-${seed}`, grooveEnabled: true });
    const punjabi = generateProjectMidi(basePunjabi, { style: 'punjabi', mood: 'energetic', generationToken: `genre-${seed}`, grooveEnabled: true });

    const lofiDrums = notesForTrack(lofi.tracks.find((track) => track.type === 'drums'));
    const bollywoodDrums = notesForTrack(bollywood.tracks.find((track) => track.type === 'drums'));
    const punjabiDrums = notesForTrack(punjabi.tracks.find((track) => track.type === 'drums'));

    const lofiIntervalAvg = avg(melodyIntervals(lofi));
    const bollywoodIntervalAvg = avg(melodyIntervals(bollywood));
    const punjabiRepeats = repeatedThreeNoteFragmentCount(punjabi);
    const lofiRepeats = repeatedThreeNoteFragmentCount(lofi);

    console.log(`[GenreDistinctness] drums lofi=${lofiDrums} bollywood=${bollywoodDrums} punjabi=${punjabiDrums}`);
    console.log(`[GenreDistinctness] melodyIntervalAvg lofi=${lofiIntervalAvg.toFixed(3)} bollywood=${bollywoodIntervalAvg.toFixed(3)}`);
    console.log(`[GenreDistinctness] leadRepeats lofi=${lofiRepeats} punjabi=${punjabiRepeats}`);

    expect(Math.abs(punjabiDrums - lofiDrums)).toBeGreaterThan(20);
    expect(Math.abs(bollywoodDrums - lofiDrums)).toBeGreaterThan(20);
    expect(Math.abs(bollywoodIntervalAvg - lofiIntervalAvg)).toBeGreaterThan(0.03);
    expect(punjabiRepeats).toBeGreaterThanOrEqual(lofiRepeats);
  });
});
