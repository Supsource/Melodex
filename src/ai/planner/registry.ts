import type { AiPlannerProvider } from '../../common/types';
import { createAnthropicPlanner } from './providers/anthropicPlanner';
import { createGeminiPlanner } from './providers/geminiPlanner';
import { createOpenAIPlanner } from './providers/openaiPlanner';
import type { PlannerProvider, PlannerRequest, PlannerResult } from './types';

const providers: PlannerProvider[] = [
  createGeminiPlanner(),
  createOpenAIPlanner(),
  createAnthropicPlanner()
];

export function listPlannerProviders(): PlannerProvider[] {
  return providers;
}

export function getPlanner(id: AiPlannerProvider): PlannerProvider {
  const found = providers.find((provider) => provider.id === id);
  if (!found) {
    throw new Error(`Unknown planner provider: ${id}`);
  }
  return found;
}

export function configuredPlannerIds(): AiPlannerProvider[] {
  return providers.filter((provider) => provider.isConfigured()).map((provider) => provider.id);
}

export async function planMusicalEdit(
  providerId: AiPlannerProvider,
  request: PlannerRequest,
  model?: string
): Promise<PlannerResult> {
  const planner = getPlanner(providerId);
  if (!planner.isConfigured()) {
    throw new Error(`${planner.label} is not configured.`);
  }
  return planner.plan(request, model);
}

export type { PlannerProvider, PlannerRequest, PlannerResult };
export { PLANNER_SYSTEM_PROMPT } from './types';
export { buildPlannerRequest, formatPlannerUserMessage } from './userPayload';
