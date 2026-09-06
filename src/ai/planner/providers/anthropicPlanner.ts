import Anthropic from '@anthropic-ai/sdk';

import { PLANNER_SYSTEM_PROMPT, type PlannerProvider, type PlannerRequest, type PlannerResult } from '../types';
import { proposalFromPlannerText, readEnvValue } from '../parse';
import { formatEditContextForPlanner } from '../../../music-ops/context';

const ANTHROPIC_MODEL = 'claude-3-5-haiku-latest';

export function createAnthropicPlanner(): PlannerProvider {
  return {
    id: 'anthropic',
    label: 'Claude',
    defaultModel: ANTHROPIC_MODEL,
    capabilities: { structuredOutput: true },
    isConfigured() {
      return Boolean(readEnvValue('ANTHROPIC_API_KEY'));
    },
    async plan(request: PlannerRequest, model?: string): Promise<PlannerResult> {
      const apiKey = readEnvValue('ANTHROPIC_API_KEY');
      if (!apiKey) {
        throw new Error('Anthropic is not configured.');
      }
      const client = new Anthropic({ apiKey });
      const chosen = model && model.trim().length > 0 ? model : ANTHROPIC_MODEL;
      const userText = `${formatEditContextForPlanner(request.context)}\n\n${request.prompt}`;
      const message = await client.messages.create({
        model: chosen,
        max_tokens: 2048,
        system: PLANNER_SYSTEM_PROMPT,
        messages: [{ role: 'user', content: userText }]
      });
      const text = message.content
        .map((block) => (block.type === 'text' ? block.text : ''))
        .join('\n')
        .trim();
      if (!text) {
        throw new Error('Anthropic planner returned an empty response.');
      }
      return proposalFromPlannerText(text);
    }
  };
}
