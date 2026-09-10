import type { AiPlannerProvider } from '../../../common/types';
import { completeChat } from '../../airouter/client';
import { isAirouterConfigured, modelForProvider, PLANNER_MAX_TOKENS } from '../../airouter/config';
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
    async plan(request: PlannerRequest, model?: string): Promise<PlannerResult> {
      if (!isAirouterConfigured()) {
        throw new Error(`${label} is not configured.`);
      }
      const chosen = model && model.trim().length > 0 ? model.trim() : modelForProvider(id);
      const userText = `${formatEditContextForPlanner(request.context)}\n\n${request.prompt}`;
      const result = await completeChat({
        provider: id,
        model: chosen,
        maxTokens: PLANNER_MAX_TOKENS,
        jsonObject: true,
        temperature: 0.2,
        messages: [
          { role: 'system', content: PLANNER_SYSTEM_PROMPT },
          { role: 'user', content: userText }
        ]
      });
      const text = result.text.trim();
      if (!text) {
        throw new Error(`${label} planner returned an empty response.`);
      }
      return proposalFromPlannerText(text);
    }
  };
}
