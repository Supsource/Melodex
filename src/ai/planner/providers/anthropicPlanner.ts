import { createAirouterPlanner } from './airouterPlanner';

export function createAnthropicPlanner() {
  return createAirouterPlanner('anthropic', 'Claude');
}
