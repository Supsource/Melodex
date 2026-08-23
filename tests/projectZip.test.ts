import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import JSZip from 'jszip';
import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  app: {
    getPath: (name: string) => join(tmpdir(), `melodex-test-${name}`)
  }
}));

import type { Clip } from '../src/common/types';
import {
  createDefaultTrack,
  createNewProject,
  HISTORY_LIMIT,
  loadProject,
  PROJECT_JSON,
  saveProject
} from '../src/services/projectService';

describe('project ZIP layout', () => {
  it('writes project.json, midi/, state/mixer.json and round-trips notes', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'melodex-zip-'));

    try {
      const base = await createNewProject('Zip Test');
      let track = createDefaultTrack('bass');
      const clipId = randomUUID();
      const clip: Clip = {
        id: clipId,
        trackId: track.id,
        section: 'verse',
        startBar: 1,
        lengthBars: 2,
        pattern: 'test',
        notes: [
          {
            id: randomUUID(),
            pitch: 60,
            startTick: 0,
            durationTicks: 480,
            velocity: 100,
            channel: 0
          }
        ],
        updatedAt: new Date().toISOString()
      };

      track = {
        ...track,
        clips: [clip],
        midiData: {
          ...(track.midiData ?? { clips: [], template: 'lofi' }),
          clips: [clip]
        }
      };

      const project = { ...base, tracks: [track] };
      const outPath = join(dir, 'test.musicproj');

      await saveProject(project, outPath, { appendHistorySnapshot: false });
      const loaded = await loadProject(outPath);

      expect(loaded.name).toBe('Zip Test');
      expect(loaded.tracks).toHaveLength(1);
      const clipsOut = loaded.tracks[0]?.midiData?.clips ?? [];
      expect(clipsOut).toHaveLength(1);
      expect(clipsOut[0]?.notes).toHaveLength(1);
      expect(clipsOut[0]?.notes[0]?.pitch).toBe(60);

      const buf = await readFile(outPath);
      const zip = await JSZip.loadAsync(buf);
      expect(zip.file(PROJECT_JSON)).toBeTruthy();
      expect(zip.file(`midi/${clipId}.json`)).toBeTruthy();
      expect(zip.file('state/mixer.json')).toBeTruthy();
      expect(zip.file(`tracks/${track.id}.json`)).toBeTruthy();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('round-trips pluginChain, sends, auxBuses and automationLanes', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'melodex-p2-'));
    try {
      const base = await createNewProject('P2');
      let track = createDefaultTrack('bass');
      track = {
        ...track,
        pluginChain: [
          {
            id: 'slot-1',
            pluginId: 'vst3:/tmp/Fake.vst3',
            format: 'vst3',
            path: '/tmp/Fake.vst3',
            params: { gain: 0.4 },
            bypass: false,
            name: 'Fake',
            stateBlob: 'YQ=='
          }
        ],
        sends: [{ busId: 'aux-reverb', level: 0.3 }]
      };
      const project = {
        ...base,
        tracks: [track],
        automationLanes: [
          {
            id: 'lane-1',
            trackId: track.id,
            target: 'volume' as const,
            interpolation: 'linear' as const,
            points: [
              { tick: 0, value: 0.8 },
              { tick: 960, value: 0.2 }
            ]
          }
        ]
      };
      const outPath = join(dir, 'p2.musicproj');
      await saveProject(project, outPath, { appendHistorySnapshot: false });
      const loaded = await loadProject(outPath);
      expect(loaded.tracks[0]?.pluginChain?.[0]?.pluginId).toBe('vst3:/tmp/Fake.vst3');
      expect(loaded.tracks[0]?.sends?.[0]?.level).toBeCloseTo(0.3);
      expect(loaded.auxBuses?.length).toBeGreaterThan(0);
      expect(loaded.automationLanes?.[0]?.points[1]?.value).toBeCloseTo(0.2);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('appends at most HISTORY_LIMIT snapshots on manual save', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'melodex-hist-'));

    try {
      let project = await createNewProject('Hist');
      const outPath = join(dir, 'h.musicproj');

      for (let i = 0; i < HISTORY_LIMIT + 3; i += 1) {
        project = {
          ...project,
          name: `Hist-${i}`,
          updatedAt: new Date().toISOString()
        };
        await saveProject(project, outPath, { appendHistorySnapshot: true });
        project = await loadProject(outPath);
      }

      const buf = await readFile(outPath);
      const zip = await JSZip.loadAsync(buf);
      const historyFiles = Object.keys(zip.files).filter(
        (name) => name.startsWith('history/') && name.endsWith('.json') && !zip.files[name]!.dir
      );
      expect(historyFiles.length).toBeLessThanOrEqual(HISTORY_LIMIT);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
