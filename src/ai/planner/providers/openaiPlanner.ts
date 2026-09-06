import { PLANNER_SYSTEM_PROMPT, type PlannerProvider, type PlannerRequest, type PlannerResult } from '../types';
import { proposalFromPlannerText, readEnvValue } from '../parse';
import { formatEditContextForPlanner } from '../../../music-ops/context';

const DEFAULT_OPENAI_BASE_URL = 'https://api.openai.com/v1';
const EXPERIENTIAL_BASE_URL = 'https://api.experientiallabs.ai/v1';

function apiKey(): string | undefined {
  return readEnvValue('EXPLABS_API_KEY') || readEnvValue('OPENAI_API_KEY');
}

function baseUrl(): string {
  const configured = readEnvValue('OPENAI_BASE_URL') || readEnvValue('EXPLABS_BASE_URL');
  if (configured?.trim()) {
    return configured.trim().replace(/\/$/, '');
  }
  if (apiKey()?.startsWith('xpl_')) {
    return EXPERIENTIAL_BASE_URL;
  }
  return DEFAULT_OPENAI_BASE_URL;
}

function defaultModel(url: string): string {
  const configured = readEnvValue('OPENAI_MODELS') || readEnvValue('OPENAI_MODEL');
  if (configured?.trim()) {
    return configured.split(',')[0]!.trim();
  }
  return url.includes('experientiallabs.ai') ? 'gpt-6-astra' : 'gpt-4o-mini';
}

export function createOpenAIPlanner(): PlannerProvider {
  return {
    id: 'openai',
    label: 'GPT',
    defaultModel: defaultModel(baseUrl()),
    capabilities: { structuredOutput: true },
    isConfigured() {
      return Boolean(apiKey());
    },
    async plan(request: PlannerRequest, model?: string): Promise<PlannerResult> {
      const key = apiKey();
      if (!key) {
        throw new Error('OpenAI is not configured.');
      }
      const url = baseUrl();
      const chosen = model && model.trim().length > 0 ? model : defaultModel(url);
      const userText = `${formatEditContextForPlanner(request.context)}\n\n${request.prompt}`;
      const response = await fetch(`${url}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${key}`
        },
        body: JSON.stringify({
          model: chosen,
          temperature: 0.2,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: PLANNER_SYSTEM_PROMPT },
            { role: 'user', content: userText }
          ]
        })
      });
      if (!response.ok) {
        throw new Error(`OpenAI planner failed with ${response.status}.`);
      }
      const payload = await response.json() as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = payload.choices?.[0]?.message?.content?.trim();
      if (!text) {
        throw new Error('OpenAI planner returned an empty response.');
      }
      return proposalFromPlannerText(text);
    }
  };
}
