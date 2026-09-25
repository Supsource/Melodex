import type { AiPlannerProvider } from '../../../common/types';
import { completeChat } from '../../airouter/client';
import { isAirouterConfigured, modelForProvider, PLANNER_MAX_TOKENS } from '../../airouter/config';
import { formatEditContextForPlanner } from '../../../music-ops/context';
import { proposalFromPlannerText } from '../parse';
import { safeParseMusicalEditProposal } from '../../../music-ops/schema';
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
      const started = Date.now();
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
      const plannerModel = result.model || chosen;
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
    }
  };
}
