import { PLANNER_SYSTEM_PROMPT, type PlannerProvider, type PlannerRequest, type PlannerResult } from '../types';
import { proposalFromPlannerText, readEnvValue } from '../parse';
import { formatEditContextForPlanner } from '../../../music-ops/context';

const GEMINI_MODELS = ['gemini-3.6-flash', 'gemini-3.5-flash-lite'] as const;
const TRANSIENT_STATUS = new Set([429, 500, 502, 503, 504]);
const PRIMARY_ATTEMPTS = 3;
const BACKOFF_MS = [400, 800];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function generateContent(
  apiKey: string,
  model: string,
  userText: string
): Promise<Response> {
  return fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: PLANNER_SYSTEM_PROMPT }] },
        generationConfig: {
          maxOutputTokens: 2048,
          responseMimeType: 'application/json'
        },
        contents: [{ role: 'user', parts: [{ text: userText }] }]
      })
    }
  );
}

async function generateWithRetries(
  apiKey: string,
  model: string,
  userText: string,
  attempts: number
): Promise<Response> {
  let last: Response | undefined;
  for (let index = 0; index < attempts; index += 1) {
    last = await generateContent(apiKey, model, userText);
    if (last.ok || !TRANSIENT_STATUS.has(last.status)) {
      return last;
    }
    const wait = BACKOFF_MS[Math.min(index, BACKOFF_MS.length - 1)] ?? 800;
    if (index < attempts - 1) {
      await sleep(wait);
    }
  }
  return last!;
}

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
      const chosen = model && model.trim().length > 0 ? model.trim() : GEMINI_MODELS[0];
      const userText = `${formatEditContextForPlanner(request.context)}\n\n${request.prompt}`;
      let response = await generateWithRetries(apiKey, chosen, userText, PRIMARY_ATTEMPTS);
      const lite = GEMINI_MODELS[1];
      if (!response.ok && TRANSIENT_STATUS.has(response.status) && chosen !== lite) {
        response = await generateWithRetries(apiKey, lite, userText, 1);
      }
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
      try {
        return proposalFromPlannerText(text);
      } catch (parseError) {
        const retry = await generateContent(apiKey, chosen, `${userText}\n\nReturn a single valid JSON object. No trailing commas. Commas between every array element and object property.`);
        if (retry.ok) {
          const retryPayload = await retry.json() as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          };
          const retryText = retryPayload.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('\n').trim();
          if (retryText) {
            try {
              return proposalFromPlannerText(retryText);
            } catch {
              // Fall through to lite, then original error.
            }
          }
        }
        if (chosen !== lite) {
          const liteResponse = await generateWithRetries(
            apiKey,
            lite,
            `${userText}\n\nReturn a single valid JSON object. No trailing commas. Commas between every array element and object property.`,
            1
          );
          if (liteResponse.ok) {
            const litePayload = await liteResponse.json() as {
              candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
            };
            const liteText = litePayload.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('\n').trim();
            if (liteText) {
              return proposalFromPlannerText(liteText);
            }
          }
        }
        throw parseError;
      }
    }
  };
}
