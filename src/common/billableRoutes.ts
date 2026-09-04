export function isBillableAiRoute(kind: string): boolean {
  return kind === 'delegate_llm' || kind === 'regenerate_bass' || kind === 'add_melody_instrument';
}
