import { describe, expect, it } from 'vitest';

import type { ArrangementSection, Clip, MusicProject, Track } from '../src/common/types';
import { createProjectFromArrangement } from '../src/music/generators/arrangementMidiGenerator';
import { generateProjectMidi } from '../src/services/midiGenerator';

const BEATS_PER_BAR = 4;
const TARGET_SECTIONS: ArrangementSection[] = ['intro', 'verse', 'chorus'];
const MAX_ACCEPTABLE_GAP = 2.25;

type SectionWindow = {
  section: ArrangementSection;
  startBeat: number;
  endBeatExclusive: number;
};

type TrackGapReport = {
  trackId: string;
  trackName: string;
  trackType: Track['type'];
  maxGap: number;
  bySection: Record<ArrangementSection, number>;
  largeGaps: Array<{ section: ArrangementSection; gap: number; from: number; to: number }>;
};

function sectionWindows(project: MusicProject): SectionWindow[] {
  return project.arrangement.map((section) => {
    const startBeat = section.startBeat ?? (section.startBar - 1) * BEATS_PER_BAR;
    const lengthBeats = section.lengthBeats ?? section.length * BEATS_PER_BAR;
    return {
      section: section.type,
      startBeat,
      endBeatExclusive: startBeat + lengthBeats
    };
  });
}

function clipBounds(clip: Clip): { start: number; end: number } {
  const start = clip.startBeat ?? (clip.startBar - 1) * BEATS_PER_BAR;
  const length = clip.lengthBeats ?? clip.lengthBars * BEATS_PER_BAR;
  return { start, end: start + length };
}

function noteTimesForTrack(track: Track): number[] {
  const times: number[] = [];
  for (const clip of track.midiData?.clips ?? []) {
    const bounds = clipBounds(clip);
    for (const note of clip.notes) {
      const noteBeat = note.time * BEATS_PER_BAR;
      if (noteBeat >= bounds.start - 0.01 && noteBeat < bounds.end + 0.01) {
        times.push(noteBeat);
      }
    }
  }
  return times.sort((a, b) => a - b);
}

function analyzeTrackGaps(track: Track, windows: SectionWindow[]): TrackGapReport {
  const allTimes = noteTimesForTrack(track);
  let maxGap = 0;
  for (let i = 1; i < allTimes.length; i += 1) {
    maxGap = Math.max(maxGap, allTimes[i]! - allTimes[i - 1]!);
  }

  const bySection = {
    intro: 0,
    verse: 0,
    chorus: 0,
    bridge: 0,
    outro: 0,
    build: 0,
    break: 0
  } satisfies Record<ArrangementSection, number>;
  const largeGaps: Array<{ section: ArrangementSection; gap: number; from: number; to: number }> = [];

  for (const window of windows) {
    const sectionTimes = allTimes.filter((time) => time >= window.startBeat && time < window.endBeatExclusive);
    let sectionMaxGap = 0;
    for (let i = 1; i < sectionTimes.length; i += 1) {
      const gap = sectionTimes[i]! - sectionTimes[i - 1]!;
      sectionMaxGap = Math.max(sectionMaxGap, gap);
      if (gap > MAX_ACCEPTABLE_GAP) {
        largeGaps.push({ section: window.section, gap, from: sectionTimes[i - 1]!, to: sectionTimes[i]! });
      }
    }
    bySection[window.section] = sectionMaxGap;
  }

  return {
    trackId: track.id,
    trackName: track.name,
    trackType: track.type,
    maxGap,
    bySection,
    largeGaps
  };
}

function isSectionSilent(project: MusicProject, window: SectionWindow): boolean {
  for (const track of project.tracks) {
    const times = noteTimesForTrack(track);
    if (times.some((time) => time >= window.startBeat && time < window.endBeatExclusive)) {
      return false;
    }
  }
  return true;
}

function introEmptyBars(project: MusicProject, intro: SectionWindow): number {
  const totalBars = Math.ceil((intro.endBeatExclusive - intro.startBeat) / BEATS_PER_BAR);
  let emptyBars = 0;
  for (let bar = 0; bar < totalBars; bar += 1) {
    const start = intro.startBeat + bar * BEATS_PER_BAR;
    const end = start + BEATS_PER_BAR;
    const hasAnyNote = project.tracks.some((track) => {
      const times = noteTimesForTrack(track);
      return times.some((time) => time >= start && time < end);
    });
    if (!hasAnyNote) {
      emptyBars += 1;
    }
  }
  return emptyBars;
}

function averageDensityBySection(project: MusicProject, windows: SectionWindow[]): Record<ArrangementSection, number> {
  const density = {
    intro: 0,
    verse: 0,
    chorus: 0,
    bridge: 0,
    outro: 0,
    build: 0,
    break: 0
  } satisfies Record<ArrangementSection, number>;

  for (const window of windows) {
    let noteCount = 0;
    for (const track of project.tracks) {
      noteCount += noteTimesForTrack(track).filter((time) => time >= window.startBeat && time < window.endBeatExclusive).length;
    }
    const length = Math.max(1, window.endBeatExclusive - window.startBeat);
    density[window.section] = Number((noteCount / length).toFixed(3));
  }

  return density;
}

function rhythmIntervals(track: Track): number[] {
  const times = noteTimesForTrack(track);
  const intervals: number[] = [];
  for (let i = 1; i < times.length; i += 1) {
    intervals.push(times[i]! - times[i - 1]!);
  }
  return intervals;
}

describe('Timing continuity runtime pass', () => {
  const seeds = ['continuity-a', 'continuity-b', 'continuity-c'];

  for (const seed of seeds) {
    it(`checks timing continuity metrics for ${seed}`, () => {
      const base = createProjectFromArrangement('lofi', 'medium', 85, 'A Minor', ['drums', 'bass', 'lead', 'pads'], seed);
      const project = generateProjectMidi(base, { style: 'lofi', mood: 'chill', generationToken: `runtime-${seed}` });
      const windows = sectionWindows(project);

      const introWindow = windows.find((w) => w.section === 'intro');
      const verseWindow = windows.find((w) => w.section === 'verse');
      const chorusWindow = windows.find((w) => w.section === 'chorus');
      expect(introWindow).toBeDefined();
      expect(verseWindow).toBeDefined();
      expect(chorusWindow).toBeDefined();

      const reports = project.tracks.map((track) => analyzeTrackGaps(track, windows));
      const largeGapFindings = reports.flatMap((r) => r.largeGaps.map((gap) => ({ track: r.trackName, trackType: r.trackType, ...gap })));
      const coreLargeGapFindings = largeGapFindings.filter((finding) =>
        ['drums', 'bass', 'sub_bass', 'synth_bass'].includes(finding.trackType)
      );

      const introLeadActive = project.tracks
        .filter((track) => ['lead', 'synth_lead', 'pluck'].includes(track.type))
        .some((track) => noteTimesForTrack(track).some((time) => time >= introWindow!.startBeat && time < introWindow!.endBeatExclusive));

      const silentSections = windows
        .filter((w) => TARGET_SECTIONS.includes(w.section))
        .filter((w) => isSectionSilent(project, w))
        .map((w) => w.section);

      const introEmpty = introEmptyBars(project, introWindow!);
      const density = averageDensityBySection(project, windows);

      const drumTrack = project.tracks.find((track) => track.type === 'drums');
      const bassTrack = project.tracks.find((track) => track.type === 'bass');
      // Note times are beat positions; allow sixteenth-note grid + light humanization (not raw integer beats).
      const sixteenth = 0.25;
      const swingSlop = 0.14;
      const drumOffGridCount = (drumTrack ? noteTimesForTrack(drumTrack) : []).filter((time) => {
        const q = Math.round(time / sixteenth) * sixteenth;
        return Math.abs(time - q) > swingSlop;
      }).length;
      const bassSyncRatio = (() => {
        if (!drumTrack || !bassTrack) return 1;
        const drumTimes = noteTimesForTrack(drumTrack);
        const bassTimes = noteTimesForTrack(bassTrack);
        if (drumTimes.length === 0 || bassTimes.length === 0) return 1;
        let synced = 0;
        for (const bassTime of bassTimes) {
          const near = drumTimes.some((drumTime) => Math.abs(drumTime - bassTime) <= 1);
          if (near) synced += 1;
        }
        return synced / bassTimes.length;
      })();

      const rhythmicResolutionIssues = project.tracks.flatMap((track) => {
        const intervals = rhythmIntervals(track);
        const jumps4plus = intervals.filter((interval) => interval >= 4).length;
        const oneOrTwo = intervals.filter((interval) => interval === 1 || interval === 2).length;
        return [{ track: track.name, jumps4plus, oneOrTwo, intervalCount: intervals.length }];
      });

      console.log(`\n[ContinuitySummary:${seed}]`);
      for (const report of reports) {
        console.log(`track=${report.trackName} type=${report.trackType} maxGap=${report.maxGap} intro=${report.bySection.intro} verse=${report.bySection.verse} chorus=${report.bySection.chorus}`);
      }
      console.log(`[ContinuitySummary:${seed}] emptyBarsIntro=${introEmpty}`);
      console.log(`[ContinuitySummary:${seed}] avgDensity intro=${density.intro} verse=${density.verse} chorus=${density.chorus}`);
      console.log(`[ContinuitySummary:${seed}] largeGaps=${largeGapFindings.length}`);
      console.log(`[ContinuitySummary:${seed}] coreLargeGaps=${coreLargeGapFindings.length}`);
      for (const finding of largeGapFindings.slice(0, 12)) {
        console.log(`[LargeGap:${seed}] track=${finding.track} section=${finding.section} gap=${finding.gap} from=${finding.from} to=${finding.to}`);
      }
      console.log(`[Groove:${seed}] drumOffGrid=${drumOffGridCount} bassSyncRatio=${Number(bassSyncRatio.toFixed(3))}`);
      for (const item of rhythmicResolutionIssues) {
        console.log(`[Resolution:${seed}] track=${item.track} oneOrTwo=${item.oneOrTwo}/${item.intervalCount} jumps4plus=${item.jumps4plus}`);
      }

      expect(introLeadActive).toBe(true);
      expect(silentSections).toEqual([]);
      expect(introEmpty).toBe(0);
      expect(drumOffGridCount).toBe(0);
      expect(bassSyncRatio).toBeGreaterThanOrEqual(0.7);
      expect(coreLargeGapFindings.length).toBe(0);
      for (const item of rhythmicResolutionIssues.filter((entry) => ['Drums', 'Bass'].includes(entry.track))) {
        expect(item.jumps4plus).toBe(0);
      }

      // No visible timeline clip should be empty for bass/lead/harmony — those
      // are clips the user can click on to open the piano roll.
      const audibleTrackTypes: Track['type'][] = [
        'bass', 'sub_bass', 'synth_bass',
        'lead', 'synth_lead', 'pluck',
        'piano', 'electric_piano', 'organ',
        'pads', 'strings', 'choir_pad', 'synth'
      ];
      const emptyVisibleClips: Array<{ track: string; pattern: string; section: string }> = [];
      for (const track of project.tracks) {
        if (!audibleTrackTypes.includes(track.type)) continue;
        const clips = track.midiData?.clips ?? [];
        for (const clip of clips) {
          if (clip.pattern === 'enforced-global') continue;
          if (clip.notes.length === 0) {
            emptyVisibleClips.push({ track: track.name, pattern: clip.pattern, section: clip.section });
          }
        }
      }
      if (emptyVisibleClips.length > 0) {
        console.log(`[EmptyVisibleClips:${seed}]`, emptyVisibleClips);
      }
      expect(emptyVisibleClips).toEqual([]);
    });
  }
});

