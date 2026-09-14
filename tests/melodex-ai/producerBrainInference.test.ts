import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { spawn } from 'node:child_process';

import {
  isHarmonyCheckpointPath,
  looksLikePfmCheckpointPath,
  looksLikeTansenCheckpointPath,
  resolvePfmCheckpointPath,
  resolveProducerBrainPython,
  resolveTansenCheckpointPath,
} from '../../src/services/producerBrainResolve';
import { buildProductionPlanFromCreateSong } from '../../src/melodex-ai/production-plan';
import { validateGeneratedProject } from '../../src/melodex-ai/generation-validation';
import { corpusDocumentToMusicProject } from '../../src/melodex-ai/studio-bridge';
import { generateFromProductionPlan } from '../../src/services/projectFoundationGeneration';
import type { MusicAction } from '../../src/common/types';

const ROOT = join(__dirname, '..', '..');

describe('Producer Brain resolve', () => {
  it('rejects harmony checkpoint paths', () => {
    expect(
      isHarmonyCheckpointPath(
        '/x/training/outputs/harmony_smoke/checkpoints/best_validation_loss.pt',
      ),
    ).toBe(true);
    expect(
      looksLikePfmCheckpointPath(
        '/x/training/outputs/harmony_smoke/checkpoints/best_validation_loss.pt',
      ),
    ).toBe(false);
  });

  it('accepts project_foundation and experiment PFM paths', () => {
    expect(
      looksLikePfmCheckpointPath(
        '/x/training/fixtures/project_foundation_smoke/checkpoints/last.pt',
      ),
    ).toBe(true);
    expect(
      looksLikePfmCheckpointPath(
        '/x/training/outputs/experiments/exp001_pop909_baseline/20260725T143320Z/checkpoints/best_validation_loss.pt',
      ),
    ).toBe(true);
    expect(
      looksLikePfmCheckpointPath(
        '/x/training/outputs/project_foundation/released/checkpoints/best_validation_loss.pt',
      ),
    ).toBe(true);
  });

  it('resolves training/.venv python when present', () => {
    const { pythonPath, source } = resolveProducerBrainPython(ROOT);
    const venvPy = join(ROOT, 'training', '.venv', 'bin', 'python');
    if (existsSync(venvPy)) {
      expect(source).toBe('venv');
      expect(pythonPath).toContain('.venv');
    }
  });

  it('does not resolve harmony_smoke as PFM checkpoint', () => {
    const prev = process.env.MELODEX_PFM_CHECKPOINT;
    delete process.env.MELODEX_PFM_CHECKPOINT;
    try {
      const result = resolvePfmCheckpointPath(ROOT);
      if (result.path) {
        expect(isHarmonyCheckpointPath(result.path)).toBe(false);
        expect(result.path.includes('harmony_smoke')).toBe(false);
      }
    } finally {
      if (prev !== undefined) process.env.MELODEX_PFM_CHECKPOINT = prev;
    }
  });

  it('prefers released or experiment checkpoints over smoke fixture', () => {
    const prev = process.env.MELODEX_PFM_CHECKPOINT;
    delete process.env.MELODEX_PFM_CHECKPOINT;
    try {
      const result = resolvePfmCheckpointPath(ROOT);
      const smoke = join(
        ROOT,
        'training',
        'fixtures',
        'project_foundation_smoke',
        'checkpoints',
        'last.pt',
      );
      const released = join(
        ROOT,
        'training',
        'outputs',
        'project_foundation',
        'released',
        'checkpoints',
        'best_validation_loss.pt',
      );
      const exp001 = join(
        ROOT,
        'training',
        'outputs',
        'experiments',
        'exp001_pop909_baseline',
        '20260725T143320Z',
        'checkpoints',
        'best_validation_loss.pt',
      );
      if (!result.path) return;
      if (existsSync(released) || existsSync(exp001)) {
        expect(result.path).not.toBe(smoke);
        expect(
          result.path.includes('released') ||
            result.path.includes('experiments') ||
            result.path.includes('exp00'),
        ).toBe(true);
      }
    } finally {
      if (prev !== undefined) process.env.MELODEX_PFM_CHECKPOINT = prev;
    }
  });

  it('recognizes Tansen checkpoint paths and rejects harmony as Tansen', () => {
    expect(
      looksLikeTansenCheckpointPath(
        '/x/training/outputs/tansen/released/tansen-1.0.0.pt',
      ),
    ).toBe(true);
    expect(
      looksLikeTansenCheckpointPath(
        '/x/training/outputs/harmony_smoke/checkpoints/best_validation_loss.pt',
      ),
    ).toBe(false);
  });

  it('resolves frozen Tansen v2 pack when present', () => {
    const prevT = process.env.MELODEX_TANSEN_CHECKPOINT;
    const prevP = process.env.MELODEX_PFM_CHECKPOINT;
    delete process.env.MELODEX_TANSEN_CHECKPOINT;
    delete process.env.MELODEX_PFM_CHECKPOINT;
    try {
      const result = resolveTansenCheckpointPath(ROOT);
      const v2Safe = join(
        ROOT,
        'training',
        'outputs',
        'tansen',
        'exp_real_v2_local_pitch',
        'tansen-1.0.0.safetensors',
      );
      const v2Pt = join(
        ROOT,
        'training',
        'outputs',
        'tansen',
        'exp_real_v2_local_pitch',
        'tansen-1.0.0.pt',
      );
      const released = join(ROOT, 'training', 'outputs', 'tansen', 'released', 'tansen-1.0.0.pt');
      if (existsSync(v2Safe)) {
        expect(result.path).toBe(v2Safe);
      } else if (existsSync(v2Pt)) {
        expect(result.path).toBe(v2Pt);
      } else if (existsSync(released)) {
        expect(result.path).toBe(released);
      } else if (result.path) {
        expect(looksLikeTansenCheckpointPath(result.path) || result.path.includes('tansen')).toBe(
          true,
        );
      }
    } finally {
      if (prevT !== undefined) process.env.MELODEX_TANSEN_CHECKPOINT = prevT;
      if (prevP !== undefined) process.env.MELODEX_PFM_CHECKPOINT = prevP;
    }
  });

  it('rejects MELODEX_PFM_CHECKPOINT when it points at harmony', () => {
    const harmony = join(
      ROOT,
      'training',
      'outputs',
      'harmony_smoke',
      'checkpoints',
      'best_validation_loss.pt',
    );
    if (!existsSync(harmony)) return;
    const prev = process.env.MELODEX_PFM_CHECKPOINT;
    process.env.MELODEX_PFM_CHECKPOINT = harmony;
    try {
      const result = resolvePfmCheckpointPath(ROOT);
      expect(result.path).toBeNull();
      expect(result.error).toMatch(/Harmony/i);
    } finally {
      if (prev !== undefined) process.env.MELODEX_PFM_CHECKPOINT = prev;
      else delete process.env.MELODEX_PFM_CHECKPOINT;
    }
  });
});

function createSongAction(): MusicAction {
  return {
    type: 'create_song',
    parameters: {
      genre: 'lofi',
      mood: 'chill',
      bpm: 85,
      key: 'A minor',
      musicPlan: {
        tempo: 85,
        key: 'A minor',
        genre: 'lofi',
        mood: 'chill',
        structure: [{ section: 'verse', bars: 8 }],
        harmony: {
          progression: ['Am7', 'Gmaj7', 'Cmaj7', 'Fmaj7'],
          rhythmPattern: 'slow pad',
        },
        tracks: [
          { type: 'drums', density: 0.4 },
          { type: 'bass', style: 'sub' },
          { type: 'chords', voicing: 'wide' },
          { type: 'melody', presence: 'sparse' },
        ],
      },
    },
  };
}

function runSidecar(
  pythonPath: string,
  scriptPath: string,
  payload: unknown,
  timeoutMs = 120_000,
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const proc = spawn(pythonPath, [scriptPath], {
      cwd: ROOT,
      env: { ...process.env, PYTHONUNBUFFERED: '1' },
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      proc.kill('SIGTERM');
      reject(new Error('sidecar timeout'));
    }, timeoutMs);
    proc.stdout.on('data', (c: Buffer) => {
      stdout += c.toString();
    });
    proc.stderr.on('data', (c: Buffer) => {
      stderr += c.toString();
    });
    proc.on('error', reject);
    proc.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
    proc.stdin.write(JSON.stringify(payload));
    proc.stdin.end();
  });
}

describe('Producer Brain live sidecar (PFM → CorpusDocument → MusicProject)', () => {
  it(
    'runs Prompt→PFM→CorpusDocument→timeline project without rule-composer fallback',
    async () => {
      const { pythonPath, source } = resolveProducerBrainPython(ROOT);
      const checkpoint = join(
        ROOT,
        'training',
        'fixtures',
        'project_foundation_smoke',
        'checkpoints',
        'last.pt',
      );
      const script = join(
        ROOT,
        'src',
        'sidecars',
        'projectFoundation',
        'generate.py',
      );
      if (!existsSync(pythonPath) && source === 'system') {
        console.warn('skip: training/.venv missing');
        return;
      }
      if (!existsSync(checkpoint) || !existsSync(script)) {
        console.warn('skip: smoke checkpoint or sidecar missing');
        return;
      }

      const plan = buildProductionPlanFromCreateSong(
        createSongAction(),
        'Create a chill lo-fi beat',
        { id: 'deterministic' },
      );

      const { code, stdout, stderr } = await runSidecar(pythonPath, script, {
        productionPlan: plan,
        checkpoint,
        vocab_size: 15000,
      });

      expect(stderr).toMatch(/Torch version:/);
      expect(stderr).toMatch(/ProjectFoundationModel/);
      expect(stderr).not.toMatch(/ModuleNotFoundError: No module named 'torch'/);

      const parsed = JSON.parse(stdout) as {
        ok: boolean;
        error?: string;
        document?: Record<string, unknown>;
        metrics?: {
          trackCount: number;
          noteCount: number;
          clipCount: number;
          usedCheckpoint: boolean;
          inferenceMs: number;
        };
      };

      expect(parsed.ok, parsed.error ?? 'sidecar failed').toBe(true);
      expect(parsed.document).toBeTruthy();
      expect(parsed.metrics?.usedCheckpoint).toBe(true);
      expect(parsed.metrics!.noteCount).toBeGreaterThan(0);
      expect(parsed.metrics!.trackCount).toBeGreaterThanOrEqual(4);

      const music = corpusDocumentToMusicProject(parsed.document as never);
      const validation = validateGeneratedProject(music);
      expect(validation.healthy).toBe(true);
      expect(validation.score).toBeGreaterThanOrEqual(70);

      // Orchestration layer must also accept this as PFM (not fallback)
      const orch = await generateFromProductionPlan(plan, {
        allowTansen: true,
        checkpoint,
        generate: async () => ({
          success: true,
          data: {
            ok: true,
            document: parsed.document as never,
            metrics: {
              inferenceMs: parsed.metrics!.inferenceMs,
              trackCount: parsed.metrics!.trackCount,
              noteCount: parsed.metrics!.noteCount,
              clipCount: parsed.metrics!.clipCount,
              usedCheckpoint: true,
              checkpointType: 'ProjectFoundationModel',
              checkpointPath: checkpoint,
            },
          },
          message: 'ok',
        }),
      });
      expect(orch.source).toBe('pfm');
      expect(orch.project).not.toBeNull();
      expect(orch.fallbackReason).toBeUndefined();
      expect(code).toBe(0);
    },
    180_000,
  );
});
