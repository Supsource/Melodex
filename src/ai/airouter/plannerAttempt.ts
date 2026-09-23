export interface PlannerFailureInfo {
  status?: number;
  code?: string;
  message: string;
}

export interface PlannerAttemptFailure extends PlannerFailureInfo {
  model: string;
  label: string;
}

function numericStatus(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && /^\d{3}$/.test(value)) {
    return Number(value);
  }
  return undefined;
}

function statusFromRecord(value: unknown): number | undefined {
  if (!value || typeof value !== 'object') {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  return (
    numericStatus(record.status) ??
    numericStatus(record.statusCode) ??
    statusFromRecord(record.response) ??
    statusFromRecord(record.error) ??
    statusFromRecord(record.cause)
  );
}

function codeFromRecord(value: unknown): string | undefined {
  if (!value || typeof value !== 'object') {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  if (typeof record.code === 'string' && record.code.trim()) {
    return record.code.trim();
  }
  return codeFromRecord(record.cause);
}

export function safePlannerErrorText(value: string): string {
  return value
    .replace(/sk-[A-Za-z0-9_-]+/g, '[redacted]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
}

export function normalizePlannerFailure(error: unknown): PlannerFailureInfo {
  const message =
    error instanceof Error
      ? safePlannerErrorText(error.message)
      : safePlannerErrorText(typeof error === 'string' ? error : 'Planner request failed.');
  const status = statusFromRecord(error) ?? (/\b524\b/.test(message) ? 524 : undefined);
  const code = codeFromRecord(error);
  return {
    message: message || 'Planner request failed.',
    ...(status !== undefined ? { status } : {}),
    ...(code ? { code } : {})
  };
}

const RETRYABLE_STATUS = new Set([400, 404, 408, 429, 500, 502, 503, 504, 524]);
const AUTH_STATUS = new Set([401, 402, 403]);

export function isRetryablePlannerFailure(info: PlannerFailureInfo): boolean {
  if (info.status !== undefined && AUTH_STATUS.has(info.status)) {
    return false;
  }
  if (info.status !== undefined && RETRYABLE_STATUS.has(info.status)) {
    return true;
  }
  const code = (info.code ?? '').toUpperCase();
  if (code === 'ETIMEDOUT' || code === 'ECONNRESET' || code === 'ABORT_ERR' || code === 'UND_ERR_HEADERS_TIMEOUT') {
    return true;
  }
  if (/empty response/i.test(info.message)) {
    return true;
  }
  if (/\b524\b|timeout|timed out|ECONNRESET|network/i.test(info.message)) {
    return true;
  }
  return false;
}

export function plannerFailureStatusLabel(info: PlannerFailureInfo): string {
  if (info.status === 524) {
    return '524';
  }
  if (info.status === 504 || info.code === 'ETIMEDOUT' || info.code === 'ABORT_ERR' || /timeout|timed out/i.test(info.message)) {
    return 'timeout';
  }
  if (info.status !== undefined) {
    return String(info.status);
  }
  if (info.code) {
    return info.code;
  }
  return info.message || 'failed';
}

export function formatPlannerAttemptFailures(failures: PlannerAttemptFailure[]): string {
  const lines = failures.map((failure) => `${failure.label}: ${plannerFailureStatusLabel(failure)}`);
  return `AI request failed after ${failures.length} ${failures.length === 1 ? 'attempt' : 'attempts'}.\n${lines.join('\n')}`;
}
