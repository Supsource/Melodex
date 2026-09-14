/**
 * Playhead in Zustand. 0 = do not broadcast while playing; clocks move via RAF/DOM.
 * Publishing every animation frame re-renders the timeline and underruns the worklet.
 */
export const PLAYHEAD_STORE_PUBLISH_MS = 0;

export function shouldPublishPlayheadToStore(nowMs: number, lastPublishMs: number): boolean {
  if (PLAYHEAD_STORE_PUBLISH_MS <= 0) {
    return false;
  }
  return !lastPublishMs || nowMs - lastPublishMs >= PLAYHEAD_STORE_PUBLISH_MS;
}
