import { describe, expect, it } from 'vitest';

import { PROJECT_VERSION, type MusicProject } from '../src/common/types';
import { generateSong } from '../src/core-music/generator/SongGenerator';
import { executeAIPlan } from '../src/services/aiPlan';
import {
  AiJobAbortError,
  activeAiJobId,
  canCommitAiJob,
  cancelAiJob,
  createAiJob,
  isAbortError,
  projectAfterAiJob
} from '../src/services/aiJob';

function emptyProject(): MusicProject {
  return {
    version: PROJECT_VERSION,
    id: 'cancel-project',
    name: 'Cancel',
    createdAt: '2020-01-01T00:00:00.000Z',
    updatedAt: '2020-01-01T00:00:00.000Z',
    bpm: 90,
    key: 'C Major',
    timeSignature: '4/4',
    durationBars: 8,
    arrangement: [],
    tracks: []
  };
}

describe('AI job cancellation', () => {
  it('cancels an active job and aborts its controller', () => {
    const job = createAiJob('make a chill beat');
    expect(activeAiJobId(job)).toBe(job.id);
    expect(job.controller.signal.aborted).toBe(false);

    const cancelled = cancelAiJob(job);

    expect(cancelled.status).toBe('cancelled');
    expect(job.controller.signal.aborted).toBe(true);
    expect(activeAiJobId(cancelled)).toBeNull();
    expect(canCommitAiJob(cancelled, job.id)).toBe(false);
  });

  it('does not apply a project when the job was cancelled', () => {
    const job = cancelAiJob(createAiJob('too busy'));
    const decision = projectAfterAiJob(job, job.id, 'current', 'generated');
    expect(decision).toEqual({ committed: false, project: 'current' });
  });

  it('ignores a stale job id even if that controller is still running', () => {
    const stale = createAiJob('prompt A');
    const current = createAiJob('prompt B');
    const decision = projectAfterAiJob(current, stale.id, 'live', 'from A');
    expect(decision).toEqual({ committed: false, project: 'live' });
    expect(canCommitAiJob(current, current.id)).toBe(true);
  });

  it('still commits a successful job', () => {
    const job = createAiJob('prompt A');
    expect(projectAfterAiJob(job, job.id, 'before', 'after')).toEqual({
      committed: true,
      project: 'after'
    });
  });

  it('treats a provider failure as a real error and an abort as cancellation', () => {
    expect(isAbortError(new Error('The model returned 500.'))).toBe(false);
    expect(isAbortError(new AiJobAbortError())).toBe(true);
    expect(isAbortError(new DOMException('The operation was aborted.', 'AbortError'))).toBe(true);
  });

  it('lets the next job commit after the previous one was cancelled', () => {
    const first = cancelAiJob(createAiJob('prompt A'));
    const second = createAiJob('prompt B');
    expect(projectAfterAiJob(first, first.id, 'live', 'from A').committed).toBe(false);
    expect(projectAfterAiJob(second, second.id, 'live', 'from B')).toEqual({
      committed: true,
      project: 'from B'
    });
  });

  it('does not mutate the project when local generation is aborted', () => {
    const project = emptyProject();
    const signal = AbortSignal.abort();
    expect(() => executeAIPlan(
      project,
      [{ type: 'change_tempo', parameters: { bpm: 140 }, reasoning: 'test' }],
      { recordHistory: false, signal }
    )).toThrow(AiJobAbortError);
    expect(project.bpm).toBe(90);
    expect(project.tracks).toEqual([]);
  });

  it('stops song generation before the section loop when the signal is already aborted', () => {
    expect(() => generateSong({
      tempo: 96,
      key: 'A Minor',
      genre: 'lofi',
      mood: 'calm',
      signal: AbortSignal.abort()
    })).toThrow(AiJobAbortError);
  });
});
