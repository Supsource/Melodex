export type AiJobStatus =
  | 'idle'
  | 'running'
  | 'cancelling'
  | 'cancelled'
  | 'completed'
  | 'failed';

export type AiJob = {
  id: string;
  prompt: string;
  status: AiJobStatus;
  controller: AbortController;
};

export class AiJobAbortError extends Error {
  constructor(message = 'AI generation cancelled.') {
    super(message);
    this.name = 'AbortError';
  }
}

export function isAbortError(error: unknown): boolean {
  if (error instanceof AiJobAbortError) {
    return true;
  }
  if (!error || typeof error !== 'object') {
    return false;
  }
  return (error as { name?: string }).name === 'AbortError';
}

export function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new AiJobAbortError();
  }
}

/** Job id that is still allowed to mutate the project. Cancelled and aborted jobs are not. */
export function activeAiJobId(job: AiJob | null | undefined): string | null {
  if (!job || job.status !== 'running' || job.controller.signal.aborted) {
    return null;
  }
  return job.id;
}

export function canCommitAiJob(job: AiJob | null | undefined, jobId: string): boolean {
  return activeAiJobId(job) === jobId;
}

export function assertAiJobCurrent(job: AiJob | null | undefined, jobId: string): void {
  if (!canCommitAiJob(job, jobId)) {
    throw new AiJobAbortError();
  }
}

export function createAiJob(prompt: string, id = crypto.randomUUID()): AiJob {
  return {
    id,
    prompt,
    status: 'running',
    controller: new AbortController()
  };
}

/** Abort the controller and drop the job out of the active set. */
export function cancelAiJob(job: AiJob): AiJob {
  if (job.status === 'running' || job.status === 'cancelling') {
    job.controller.abort();
  }
  return {
    ...job,
    status: 'cancelled'
  };
}

/**
 * Apply a finished AI result only when that job is still the active one.
 * A cancelled or replaced job leaves the current project untouched.
 */
export function projectAfterAiJob<T>(
  job: AiJob | null,
  jobId: string,
  current: T,
  next: T
): { committed: boolean; project: T } {
  if (!canCommitAiJob(job, jobId)) {
    return { committed: false, project: current };
  }
  return { committed: true, project: next };
}
