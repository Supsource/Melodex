import { createAirouterPlanner } from './airouterPlanner';

export function createOpenAIPlanner() {
  return createAirouterPlanner('openai', 'GPT');
}
