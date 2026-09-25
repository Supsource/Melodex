import type { AiPlannerProvider } from '../../../common/types';
import { completeChat } from '../../airouter/client';
import { isAirouterConfigured, modelForProvider, PLANNER_MAX_TOKENS, plannerModelAttempts } from '../../airouter/config';
import {
  formatPlannerAttemptFailures,
  isRetryablePlannerFailure,
  normalizePlannerFailure,
  type PlannerAttemptFailure
} from '../../airouter/plannerAttempt';
import { formatEditContextForPlanner } from '../../../music-ops/context';
import { proposalFromPlannerText } from '../parse';
import { safeParseMusicalEditProposal } from '../../../music-ops/schema';
import { isAbortError } from '../../../services/aiJob';
import { PLANNER_SYSTEM_PROMPT, type PlannerProvider, type PlannerRequest, type PlannerResult } from '../types';

export function createAirouterPlanner(id: AiPlannerProvider, label: string): PlannerProvider {
  return {
    id,
    label,
    get defaultModel() {
      return modelForProvider(id);
    },
    capabilities: { structuredOutput: true },
    isConfigured() {
      return isAirouterConfigured();
    },
    async plan(request: PlannerRequest): Promise<PlannerResult> {
      if (!isAirouterConfigured()) {
        throw new Error(`${label} is not configured.`);
      }
      const attempts = plannerModelAttempts();
      const userText = `${formatEditContextForPlanner(request.context)}\n\n${request.prompt}`;
      const messages = [
        { role: 'system' as const, content: PLANNER_SYSTEM_PROMPT },
        { role: 'user' as const, content: userText }
      ];
      const failures: PlannerAttemptFailure[] = [];
      for (let index = 0; index < attempts.length; index += 1) {
        const attempt = attempts[index]!;
        const started = Date.now();
        try {
          const result = await completeChat({
            provider: attempt.provider,
            model: attempt.model,
            maxTokens: PLANNER_MAX_TOKENS,
            jsonObject: true,
            temperature: 0.2,
            maxAttempts: 1,
            planAttempt: index + 1,
            messages,
            ...(request.signal ? { signal: request.signal } : {})
          });
          const text = result.text.trim();
          const plannerModel = result.model || attempt.model;
          const plannerLatencyMs = Date.now() - started;
          if (!text) {
            console.info(`planner model: ${plannerModel}`);
            console.info(`planner latency: ${plannerLatencyMs}ms`);
            console.info('schema validation: FAIL');
            console.info('project mutation: FAIL');
            throw new Error(`${label} planner returned an empty response.`);
          }
          const planned = proposalFromPlannerText(text);
          const schema = safeParseMusicalEditProposal(planned.rawPlannerJson);
          const actionType = schema.success && schema.data
            ? schema.data.changes.map((change) => change.kind).join(', ') || '(none)'
            : '(none)';
          console.info(`planner model: ${plannerModel}`);
          console.info(`planner latency: ${plannerLatencyMs}ms`);
          console.info(`action type: ${actionType}`);
          console.info(`schema validation: ${schema.success ? 'PASS' : 'FAIL'}`);
          console.info('project mutation: PENDING');
          return planned;
        } catch (error) {
          if (isAbortError(error) || request.signal?.aborted) {
            throw error;
          }
          const info = normalizePlannerFailure(error);
          failures.push({ model: attempt.model, label: attempt.label, ...info });
          const retryable = isRetryablePlannerFailure(info) && index < attempts.length - 1;
          if (retryable) {
            continue;
          }
          throw new Error(formatPlannerAttemptFailures(failures));
        }
      }
      throw new Error(formatPlannerAttemptFailures(failures));
    }
  };
}
