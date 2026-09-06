import { PLANNER_SYSTEM_PROMPT, type PlannerProvider, type PlannerRequest, type PlannerResult } from '../types';
import { proposalFromPlannerText, readEnvValue } from '../parse';
import { formatEditContextForPlanner } from '../../../music-ops/context';

const GEMINI_MODELS = ['gemini-3.6-flash', 'gemini-3.5-flash-lite'] as const;

export function createGeminiPlanner(): PlannerProvider {
  return {
    id: 'gemini',
    label: 'Gemini',
    defaultModel: GEMINI_MODELS[0],
    capabilities: { structuredOutput: true },
    isConfigured() {
      return Boolean(readEnvValue('GEMINI_API_KEY'));
    },
    async plan(request: PlannerRequest, model?: string): Promise<PlannerResult> {
      const apiKey = readEnvValue('GEMINI_API_KEY');
      if (!apiKey) {
        throw new Error('Gemini is not configured.');
      }
      const chosen = model && model.trim().length > 0 ? model : GEMINI_MODELS[0];
      const userText = `${formatEditContextForPlanner(request.context)}\n\n${request.prompt}`;
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${chosen}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: PLANNER_SYSTEM_PROMPT }] },
            generationConfig: {
              maxOutputTokens: 2048,
              responseMimeType: 'application/json',
              thinkingConfig: { thinkingLevel: 'minimal' }
            },
            contents: [{ role: 'user', parts: [{ text: userText }] }]
          })
        }
      );
      if (!response.ok) {
        throw new Error(`Gemini planner failed with ${response.status}.`);
      }
      const payload = await response.json() as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = payload.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('\n').trim();
      if (!text) {
        throw new Error('Gemini planner returned an empty response.');
      }
      return proposalFromPlannerText(text);
    }
  };
}
