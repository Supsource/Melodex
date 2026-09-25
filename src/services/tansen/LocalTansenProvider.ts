import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, delimiter as pathDelimiter } from 'node:path';
import { fileURLToPath } from 'node:url';

import type {
  ProjectFoundationGenerateRequest,
  ProjectFoundationGenerateResult,
} from '../../common/types';
import {
  resolvePfmCheckpointPath,
  resolveProducerBrainPython,
  resolveTansenCheckpointPath,
} from '../producerBrainResolve';
import {
  TANSEN_RESEARCH_MODEL_VERSION,
  emptyTansenMetrics,
  type TansenProvider,
} from './TansenProvider';

const LOCAL_TIMEOUT_MS = 60_000;

export function resolveProjectFoundationScript(): string {
  const mainDir = dirname(fileURLToPath(import.meta.url));
  const sibling = join(mainDir, '..', '..', 'sidecars', 'projectFoundation', 'generate.py');
  if (existsSync(sibling)) {
    return sibling;
  }
  const fromSrc = join(process.cwd(), 'src', 'sidecars', 'projectFoundation', 'generate.py');
  if (existsSync(fromSrc)) {
    return fromSrc;
  }
  if (process.resourcesPath) {
    const packaged = join(process.resourcesPath, 'sidecars', 'projectFoundation', 'generate.py');
    if (existsSync(packaged)) {
      return packaged;
    }
  }
  return fromSrc;
}

export class LocalTansenProvider implements TansenProvider {
  readonly kind = 'local' as const;

  generate(request: ProjectFoundationGenerateRequest, signal?: AbortSignal): Promise<ProjectFoundationGenerateResult> {
    return new Promise((resolve, reject) => {
      const scriptPath = resolveProjectFoundationScript();
      if (!existsSync(scriptPath)) {
        console.error('[ProducerBrain] Missing generate script:', scriptPath);
        resolve({ ok: false, error: 'missing_sidecar', metrics: emptyTansenMetrics() });
        return;
      }

      const { pythonPath, source: pythonSource, trainingRoot } = resolveProducerBrainPython(
        process.cwd(),
      );
      console.log('[ProducerBrain] === Producer Brain ===');
      console.log('[ProducerBrain] Python executable:', pythonPath, `(${pythonSource})`);
      console.log('[ProducerBrain] Training root:', trainingRoot);
      console.log('[ProducerBrain] Tansen provider: local');

      if (pythonSource === 'system') {
        console.warn(
          '[ProducerBrain] WARNING: training/.venv not found — torch import will likely fail. ' +
            'Create it with: cd training && python3.12 -m venv .venv && pip install -e ".[dev]"',
        );
      }

      let checkpoint: string | null | undefined = request.checkpoint;
      if (checkpoint === undefined) {
        const ablation = process.env.MELODEX_PFM_V0_ABLATION?.trim();
        if (!ablation || ablation === '0' || ablation.toLowerCase() === 'false') {
          const tansen = resolveTansenCheckpointPath(process.cwd());
          if (tansen.path) {
            checkpoint = tansen.path;
          }
        }
        if (!checkpoint) {
          const resolved = resolvePfmCheckpointPath(process.cwd());
          if (resolved.error) {
            console.error('[ProducerBrain]', resolved.error);
            if (resolved.rejected && resolved.rejected.length > 0) {
              console.error(
                '[ProducerBrain] Rejected non-PFM paths:',
                resolved.rejected.slice(0, 5).join(', '),
              );
            }
          }
          checkpoint = resolved.path;
        }
      }

      if (!checkpoint) {
        console.error(
          '[ProducerBrain] No valid Project Foundation Model checkpoint. Aborting PFM inference.',
        );
        resolve({
          ok: false,
          error:
            'no_pfm_checkpoint: Train with model=project_foundation or set MELODEX_PFM_CHECKPOINT. Harmony checkpoints are rejected.',
          metrics: emptyTansenMetrics(),
        });
        return;
      }

      console.log('[ProducerBrain] Checkpoint path:', checkpoint);

      const proc = spawn(pythonPath, [scriptPath], {
        env: {
          ...process.env,
          PYTHONUNBUFFERED: '1',
          VIRTUAL_ENV: join(trainingRoot, '.venv'),
          PATH:
            process.platform === 'win32'
              ? `${join(trainingRoot, '.venv', 'Scripts')}${pathDelimiter}${process.env.PATH ?? ''}`
              : `${join(trainingRoot, '.venv', 'bin')}${pathDelimiter}${process.env.PATH ?? ''}`,
        },
        cwd: process.cwd(),
      });
      let out = '';
      let errChunk = '';
      let settled = false;
      let timer: ReturnType<typeof setTimeout> | undefined;

      const abortLocal = () => {
        if (settled) {
          return;
        }
        settled = true;
        if (timer) {
          clearTimeout(timer);
        }
        signal?.removeEventListener('abort', abortLocal);
        proc.kill('SIGTERM');
        reject(new DOMException('The operation was aborted.', 'AbortError'));
      };
      if (signal?.aborted) {
        abortLocal();
        return;
      }
      signal?.addEventListener('abort', abortLocal, { once: true });

      timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        proc.kill('SIGTERM');
        console.warn('[ProducerBrain] Timeout after', LOCAL_TIMEOUT_MS, 'ms');
        resolve({
          ok: false,
          error: 'timeout',
          metrics: emptyTansenMetrics({
            inferenceMs: LOCAL_TIMEOUT_MS,
            usedCheckpoint: Boolean(checkpoint),
          }),
        });
      }, LOCAL_TIMEOUT_MS);

      const finish = (result: ProjectFoundationGenerateResult) => {
        if (settled) return;
        settled = true;
        if (timer) {
          clearTimeout(timer);
        }
        signal?.removeEventListener('abort', abortLocal);
        resolve(result);
      };

      proc.stdout.on('data', (chunk: Buffer) => {
        out += chunk.toString();
      });

      proc.stderr.on('data', (chunk: Buffer) => {
        const text = chunk.toString();
        errChunk += text;
        for (const line of text.split('\n')) {
          if (line.trim()) console.log('[ProducerBrain]', line.trim());
        }
      });

      proc.on('error', (err) => {
        console.warn('[ProducerBrain] spawn error:', err);
        finish({
          ok: false,
          error: err.message,
          metrics: emptyTansenMetrics({ usedCheckpoint: Boolean(checkpoint) }),
        });
      });

      const body: ProjectFoundationGenerateRequest = {
        productionPlan: request.productionPlan,
        checkpoint,
        tansenVersion: request.tansenVersion ?? TANSEN_RESEARCH_MODEL_VERSION,
        ...(request.engine !== undefined ? { engine: request.engine } : {}),
        ...(request.vocabSize !== undefined ? { vocabSize: request.vocabSize } : {}),
        ...(request.seed !== undefined ? { seed: request.seed } : {}),
        ...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
      };

      try {
        proc.stdin.write(JSON.stringify(body));
        proc.stdin.end();
      } catch (e) {
        console.warn('[ProducerBrain] stdin error:', e);
        finish({
          ok: false,
          error: e instanceof Error ? e.message : 'stdin_error',
          metrics: emptyTansenMetrics({ usedCheckpoint: Boolean(checkpoint) }),
        });
      }

      proc.on('close', (code) => {
        try {
          const parsed = JSON.parse(out) as ProjectFoundationGenerateResult;
          if (parsed.ok) {
            console.log(
              `[ProducerBrain] Sidecar ok — tracks=${parsed.metrics?.trackCount ?? 0} notes=${parsed.metrics?.noteCount ?? 0} clips=${parsed.metrics?.clipCount ?? 0}`,
            );
          } else {
            console.error('[ProducerBrain] Sidecar error:', parsed.error);
          }
          finish(parsed);
        } catch {
          console.warn('[ProducerBrain] exit code:', code, 'invalid JSON stdout');
          if (errChunk.trim()) {
            console.warn('[ProducerBrain] stderr:', errChunk.trim().slice(-800));
          }
          finish({
            ok: false,
            error: 'invalid_sidecar_output',
            metrics: emptyTansenMetrics({ usedCheckpoint: Boolean(checkpoint) }),
          });
        }
      });
    });
  }
}
