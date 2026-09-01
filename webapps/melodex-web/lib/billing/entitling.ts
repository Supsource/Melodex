export function nextEntitlingSubscriptionId(
  currentEntitlingId: string | null,
  incomingId: string,
  incomingEntitled: boolean
): string | null {
  if (incomingEntitled) {
    return incomingId;
  }
  if (currentEntitlingId === incomingId) {
    return null;
  }
  return currentEntitlingId;
}
