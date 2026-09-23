import { completeChat } from './client';
import { plannerModelAttempts } from './config';
import { normalizePlannerFailure, plannerFailureStatusLabel, type PlannerFailureInfo } from './plannerAttempt';

export interface PlannerProbeResult {
  model: string;
  label: string;
  httpStatus: number | null;
  latencyMs: number;
  ok: boolean;
  code?: string;
  error?: string;
}

const PROBE_MESSAGES = [
  { role: 'system' as const, content: 'Return JSON only.' },
  { role: 'user' as const, content: '{"ok":true}' }
];

/** One tiny completion per planner model. No project JSON and no MIDI. */
export async function probePlannerModels(): Promise<PlannerProbeResult[]> {
  const results: PlannerProbeResult[] = [];
  const attempts = plannerModelAttempts();
  for (let index = 0; index < attempts.length; index += 1) {
    const attempt = attempts[index]!;
    const started = Date.now();
    try {
      await completeChat({
        provider: attempt.provider,
        model: attempt.model,
        maxTokens: 32,
        jsonObject: true,
        temperature: 0,
        maxAttempts: 1,
        planAttempt: index + 1,
        messages: PROBE_MESSAGES
      });
      results.push({
        model: attempt.model,
        label: attempt.label,
        httpStatus: 200,
        latencyMs: Date.now() - started,
        ok: true
      });
    } catch (error) {
      const info: PlannerFailureInfo = normalizePlannerFailure(error);
      results.push({
        model: attempt.model,
        label: attempt.label,
        httpStatus: info.status ?? null,
        latencyMs: Date.now() - started,
        ok: false,
        ...(info.code ? { code: info.code } : {}),
        error: plannerFailureStatusLabel(info)
      });
    }
  }
  return results;
}
