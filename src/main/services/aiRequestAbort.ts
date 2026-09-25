const controllers = new Map<string, AbortController>();
const cancelled = new Set<string>();

/** One controller per composer job, shared by every provider call in that job. */
export function signalForAiJob(jobId: string): AbortSignal {
  const existing = controllers.get(jobId);
  if (existing) {
    return existing.signal;
  }
  const controller = new AbortController();
  if (cancelled.has(jobId)) {
    controller.abort();
  }
  controllers.set(jobId, controller);
  return controller.signal;
}

export function cancelMainAiJob(jobId: string): void {
  cancelled.add(jobId);
  controllers.get(jobId)?.abort();
}

export function endMainAiJob(jobId: string): void {
  controllers.delete(jobId);
  cancelled.delete(jobId);
}
