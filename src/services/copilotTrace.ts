const TRACE_PREFIX = '[COPILOT_TRACE]';

function readTraceFlag(): string | undefined {
  // Renderer/browser has no Node `process`. `typeof` is safe for an undeclared binding.
  if (typeof process === 'undefined' || process.env == null) {
    return undefined;
  }
  return process.env.MELODEX_COPILOT_TRACE;
}

export function copilotTraceEnabled(): boolean {
  return readTraceFlag() === '1';
}

export function copilotTrace(label: string, payload?: unknown): void {
  if (!copilotTraceEnabled()) {
    return;
  }
  if (payload === undefined) {
    console.log(`${TRACE_PREFIX} ${label}`);
    return;
  }
  console.log(`${TRACE_PREFIX} ${label}`, payload);
}
