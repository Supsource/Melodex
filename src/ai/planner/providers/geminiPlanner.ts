import { createAirouterPlanner } from './airouterPlanner';

export function createGeminiPlanner() {
  return createAirouterPlanner('gemini', 'Gemini');
}
