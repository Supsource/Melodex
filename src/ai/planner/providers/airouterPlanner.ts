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
        try {
          const result = await completeChat({
            provider: attempt.provider,
            model: attempt.model,
            maxTokens: PLANNER_MAX_TOKENS,
            jsonObject: true,
            temperature: 0.2,
            maxAttempts: 1,
            planAttempt: index + 1,
            messages
          });
          const text = result.text.trim();
          if (!text) {
            throw new Error(`${label} planner returned an empty response.`);
          }
          return proposalFromPlannerText(text);
        } catch (error) {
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
