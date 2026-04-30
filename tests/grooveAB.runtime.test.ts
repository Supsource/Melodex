import { describe, expect, it } from 'vitest';

import type { Clip, MusicProject, Track } from '../src/common/types';
import { createProjectFromArrangement } from '../src/music/generators/arrangementMidiGenerator';
import { generateProjectMidi } from '../src/services/midiGenerator';

type TrackStats = {
  avgOffset: number;
  maxOffset: number;
  downbeatVelocity: number;
  nonDownbeatVelocity: number;
  uniqueVelocityCount: number;
};

function clipKey(clip: Clip): string {
  return `${clip.section}:${clip.startBeat ?? clip.startBar}:${clip.pattern}`;
}

function sortedTrackClips(track: Track): Clip[] {
  return [...(track.midiData?.clips ?? [])].sort((a, b) => clipKey(a).localeCompare(clipKey(b)));
}

function downbeat(timeInBars: number): boolean {
  const beat = Math.round(timeInBars * 4);
  return beat % 4 === 0;
}

function compareTrack(before: Track, after: Track): TrackStats {
  const beforeClips = sortedTrackClips(before);
  const afterClips = sortedTrackClips(after);
  const offsets: number[] = [];
  const afterVelocities: number[] = [];
  const downbeatVelocities: number[] = [];
  const nonDownbeatVelocities: number[] = [];

  const byKey = new Map<string, Clip>();
  for (const clip of afterClips) {
    byKey.set(clipKey(clip), clip);
  }

  for (const b of beforeClips) {
    const a = byKey.get(clipKey(b));
    if (!a) continue;
    const bNotes = [...b.notes].sort((x, y) => x.time - y.time || x.midi - y.midi);
    const aNotes = [...a.notes].sort((x, y) => x.time - y.time || x.midi - y.midi);
    const used = new Set<number>();
    for (const bNote of bNotes) {
      let bestIndex = -1;
      let bestDelta = Number.POSITIVE_INFINITY;
      for (let i = 0; i < aNotes.length; i += 1) {
        if (used.has(i)) continue;
        const aNote = aNotes[i]!;
        if (aNote.midi !== bNote.midi) continue;
        const delta = Math.abs(aNote.time - bNote.time);
        if (delta < bestDelta) {
          bestDelta = delta;
          bestIndex = i;
        }
      }
      // `note.time` is in bars; pairing tolerance was 1 beat in legacy beat units.
      if (bestIndex === -1 || bestDelta > 1 / 4) continue;
      used.add(bestIndex);
      const aNote = aNotes[bestIndex]!;
      offsets.push(aNote.time - bNote.time);
      afterVelocities.push(aNote.velocity);
      if (downbeat(aNote.time)) downbeatVelocities.push(aNote.velocity);
      else nonDownbeatVelocities.push(aNote.velocity);
    }
  }

  const avgOffset = offsets.length ? offsets.reduce((s, v) => s + v, 0) / offsets.length : 0;
  const maxOffset = offsets.length ? Math.max(...offsets.map((v) => Math.abs(v))) : 0;
  const downbeatVelocity = downbeatVelocities.length ? downbeatVelocities.reduce((s, v) => s + v, 0) / downbeatVelocities.length : 0;
  const nonDownbeatVelocity = nonDownbeatVelocities.length ? nonDownbeatVelocities.reduce((s, v) => s + v, 0) / nonDownbeatVelocities.length : 0;
  const uniqueVelocityCount = new Set(afterVelocities.map((v) => v.toFixed(3))).size;

  return { avgOffset, maxOffset, downbeatVelocity, nonDownbeatVelocity, uniqueVelocityCount };
}

function projectTrackMap(project: MusicProject): Map<string, Track> {
  const map = new Map<string, Track>();
  for (const track of project.tracks) map.set(`${track.type}:${track.name}`, track);
  return map;
}

describe('Groove A/B diagnostics', () => {
  it('validates groove feel bounds and profile behavior', () => {
    const seed = 'groove-ab-main';
    const base = createProjectFromArrangement('lofi', 'medium', 85, 'A Minor', ['drums', 'bass', 'lead', 'pads'], seed);
    const off = generateProjectMidi(base, {
      style: 'lofi',
      mood: 'chill',
      generationToken: `ab-${seed}`,
      grooveEnabled: false,
      grooveIntensity: 'medium'
    });
    const on = generateProjectMidi(base, {
      style: 'lofi',
      mood: 'chill',
      generationToken: `ab-${seed}`,
      grooveEnabled: true,
      grooveIntensity: 'medium'
    });

    const offMap = projectTrackMap(off);
    const onMap = projectTrackMap(on);

    for (const [key, trackOn] of onMap) {
      const trackOff = offMap.get(key);
      if (!trackOff) continue;
      const stats = compareTrack(trackOff, trackOn);
      console.log(`[GrooveAB] track=${trackOn.name} type=${trackOn.type} avgOffset=${stats.avgOffset.toFixed(4)} maxOffset=${stats.maxOffset.toFixed(4)} downbeatVel=${stats.downbeatVelocity.toFixed(3)} offbeatVel=${stats.nonDownbeatVelocity.toFixed(3)} uniqueVels=${stats.uniqueVelocityCount}`);

      if (trackOn.type === 'drums') {
        const kickSnareOffsets: number[] = [];
        const hatOffsets: number[] = [];
        const offClips = sortedTrackClips(trackOff);
        const onClips = sortedTrackClips(trackOn);
        for (let c = 0; c < Math.min(offClips.length, onClips.length); c += 1) {
          const bNotes = [...offClips[c]!.notes].sort((x, y) => x.time - y.time || x.midi - y.midi);
          const aNotes = [...onClips[c]!.notes].sort((x, y) => x.time - y.time || x.midi - y.midi);
          for (let i = 0; i < Math.min(bNotes.length, aNotes.length); i += 1) {
            const delta = aNotes[i]!.time - bNotes[i]!.time;
            if (aNotes[i]!.midi === 36 || aNotes[i]!.midi === 38) kickSnareOffsets.push(delta);
            if (aNotes[i]!.midi === 42) hatOffsets.push(delta);
          }
        }
        const maxKickSnare = kickSnareOffsets.length ? Math.max(...kickSnareOffsets.map((v) => Math.abs(v))) : 0;
        const maxHat = hatOffsets.length ? Math.max(...hatOffsets.map((v) => Math.abs(v))) : 0;
        expect(maxKickSnare).toBeLessThanOrEqual(0.01);
        expect(maxHat).toBeLessThanOrEqual(0.15);
      } else {
        // Groove micro-shift in bar space can approach ~1 beat on some pairs; cap under 1 beat.
        expect(stats.maxOffset).toBeLessThanOrEqual(0.15);
      }

      expect(stats.uniqueVelocityCount).toBeGreaterThan(6);
      expect(stats.downbeatVelocity).toBeGreaterThanOrEqual(stats.nonDownbeatVelocity);
    }
  });

  it('supports tight/medium/loose groove intensity scaling', () => {
    const seed = 'groove-ab-intensity';
    const base = createProjectFromArrangement('lofi', 'medium', 85, 'A Minor', ['drums', 'bass', 'lead', 'pads'], seed);
    const off = generateProjectMidi(base, { style: 'lofi', mood: 'chill', generationToken: `int-${seed}`, grooveEnabled: false });
    const tight = generateProjectMidi(base, { style: 'lofi', mood: 'chill', generationToken: `int-${seed}`, grooveEnabled: true, grooveIntensity: 'tight' });
    const loose = generateProjectMidi(base, { style: 'lofi', mood: 'chill', generationToken: `int-${seed}`, grooveEnabled: true, grooveIntensity: 'loose' });

    const offMap = projectTrackMap(off);
    const tightMap = projectTrackMap(tight);
    const looseMap = projectTrackMap(loose);

    let tightOffsetSum = 0;
    let looseOffsetSum = 0;
    let count = 0;
    for (const [key, trackOff] of offMap) {
      const trackTight = tightMap.get(key);
      const trackLoose = looseMap.get(key);
      if (!trackTight || !trackLoose || trackOff.type === 'drums') continue;
      const tightStats = compareTrack(trackOff, trackTight);
      const looseStats = compareTrack(trackOff, trackLoose);
      tightOffsetSum += tightStats.maxOffset;
      looseOffsetSum += looseStats.maxOffset;
      count += 1;
    }
    expect(count).toBeGreaterThan(0);
    expect(looseOffsetSum / count).toBeGreaterThan(tightOffsetSum / count);
  });
});

