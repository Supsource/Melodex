import { beforeEach, describe, expect, it, vi } from 'vitest';

const beginGeneration = vi.fn();
const completeGeneration = vi.fn();
const failGeneration = vi.fn();

vi.mock('@/lib/ipc', () => ({
  hasElectronBridge: () => true,
  getDesktopApi: () => ({
    controlPlane: {
      beginGeneration,
      completeGeneration,
      failGeneration
    }
  })
}));

import { shouldBillAiTurn, shouldReserveServerGeneration, withServerGenerationJob, generationJobProvider } from '../src/renderer/lib/billableGeneration';
import { GENERATION_NO_MUSIC_ERROR } from '../src/services/generationOutput';
import { PROJECT_VERSION, type MusicProject } from '../src/common/types';

function emptyProject(): MusicProject {
  return {
    version: PROJECT_VERSION,
    id: 'p-empty',
    name: 'Untitled',
    createdAt: '2020-01-01T00:00:00.000Z',
    updatedAt: '2020-01-01T00:00:00.000Z',
    bpm: 85,
    key: 'A Minor',
    timeSignature: '4/4',
    tracks: [],
    arrangement: [{ id: 's1', type: 'verse', startBar: 1, length: 8 }],
    metadata: {}
  };
}

describe('generation job consume vs release', () => {
  beforeEach(() => {
    beginGeneration.mockReset();
    completeGeneration.mockReset();
    failGeneration.mockReset();
    beginGeneration.mockResolvedValue({ ok: true, data: { id: 'job-1' } });
    completeGeneration.mockResolvedValue({ ok: true, data: { id: 'job-1' } });
    failGeneration.mockResolvedValue({ ok: true, data: { id: 'job-1' } });
  });

  it('successful generation completes the reservation once', async () => {
    const project = emptyProject();
    expect(shouldBillAiTurn('delegate_llm', 0, 'generate a lo fi beat')).toBe(true);
    await withServerGenerationJob(
      { prompt: 'generate a lo fi beat', project, idempotencyKey: 'ok' },
      async () => undefined
    );
    expect(beginGeneration).toHaveBeenCalledTimes(1);
    expect(completeGeneration).toHaveBeenCalledTimes(1);
    expect(failGeneration).not.toHaveBeenCalled();
  });

  it('failed generation releases the reservation and does not complete', async () => {
    const project = emptyProject();
    await expect(
      withServerGenerationJob(
        { prompt: 'generate a lo fi beat', project, idempotencyKey: 'fail' },
        async () => {
          throw new Error(GENERATION_NO_MUSIC_ERROR);
        }
      )
    ).rejects.toThrow(GENERATION_NO_MUSIC_ERROR);
    expect(beginGeneration).toHaveBeenCalledTimes(1);
    expect(failGeneration).toHaveBeenCalledWith('job-1', 'generation_failed');
    expect(completeGeneration).not.toHaveBeenCalled();
  });

  it('metadata-only empty prompts never begin a generation job', async () => {
    expect(shouldBillAiTurn('delegate_llm', 0, 'set the key to D minor')).toBe(false);
    expect(beginGeneration).not.toHaveBeenCalled();
    expect(completeGeneration).not.toHaveBeenCalled();
  });

  it('isolated instrument prompts bill with provider lyria', async () => {
    const project = emptyProject();
    const prompt = 'Generate an 8-bar dark syncopated bassline in F minor at 95 BPM';
    expect(shouldBillAiTurn('delegate_llm', 0, prompt)).toBe(true);
    await withServerGenerationJob(
      { prompt, project, idempotencyKey: 'lyria' },
      async () => undefined
    );
    expect(beginGeneration).toHaveBeenCalledWith(expect.objectContaining({
      prompt,
      provider: 'lyria'
    }));
  });

  it('reserves MIDI generations and leaves audio song generations to the audio endpoint', async () => {
    const prompt = 'generate a chill lofi beat';
    expect(shouldReserveServerGeneration('delegate_llm', 0, prompt, 'midi')).toBe(true);
    expect(shouldReserveServerGeneration('delegate_llm', 0, prompt, 'wav')).toBe(false);
    expect(shouldReserveServerGeneration('delegate_llm', 0, prompt, 'instrument_only')).toBe(false);
    expect(shouldReserveServerGeneration('delegate_llm', 0, prompt, 'instrument_vocals')).toBe(false);
    expect(shouldReserveServerGeneration('delegate_llm', 0, prompt, 'stems')).toBe(false);
    expect(shouldReserveServerGeneration('delegate_llm', 1, 'make the bass quieter', 'wav')).toBe(true);
    expect(generationJobProvider(prompt, 'wav')).toBe('lyria');
    expect(generationJobProvider(prompt, 'midi')).toBe('local');
    expect(beginGeneration).not.toHaveBeenCalled();
  });
});
