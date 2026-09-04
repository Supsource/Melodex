import { getDesktopApi, hasElectronBridge } from './ipc';
import { isBillableAiRoute } from '../../common/billableRoutes';

export { isBillableAiRoute };

export class ReportedGenerationError extends Error {
  override name = 'ReportedGenerationError';
}

/**
 * Reserve a server generation job, run local generation, then complete or fail.
 * No-ops outside Electron so local-first tests and browser fallback still run.
 */
export async function withServerGenerationJob(kind: string, run: () => Promise<void>): Promise<void> {
  if (!hasElectronBridge()) {
    await run();
    return;
  }

  const api = getDesktopApi();
  const started = await api.controlPlane.beginGeneration({
    kind,
    provider: 'local',
    idempotencyKey: crypto.randomUUID()
  });
  if (!started.ok) {
    throw new Error(started.message);
  }

  try {
    await run();
  } catch (error) {
    await api.controlPlane.failGeneration(started.data.id, 'generation_failed');
    throw error;
  }

  const completed = await api.controlPlane.completeGeneration(started.data.id);
  if (!completed.ok) {
    console.warn('[control-plane] generation complete deferred');
  }
}
