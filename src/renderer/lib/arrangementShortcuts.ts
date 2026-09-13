import { useAppStore } from '@/hooks/useAppStore';
import { useTimelineStore } from '@/hooks/useTimelineStore';

/** True when the event originated (or focus lives) inside the piano-roll / editor dock. */
export function isInsideEditorDock(target: EventTarget | null): boolean {
  const fromEvent = target instanceof Element ? target.closest('[data-editor-dock]') : null;
  if (fromEvent) {
    return true;
  }
  if (typeof document === 'undefined') {
    return false;
  }
  return Boolean(document.activeElement?.closest('[data-editor-dock]'));
}

/** Arrangement clip shortcuts (delete/split/copy) when the piano roll is not focused. */
export function shouldHandleArrangementClipShortcuts(event: KeyboardEvent): boolean {
  return !isInsideEditorDock(event.target);
}

/** Drop AI/section exclusive dimming so every clip looks normal again. */
export function dismissExclusiveArrangementHighlight(): void {
  const timeline = useTimelineStore.getState();
  if (
    timeline.aiAffectedClipIds.length === 0 &&
    timeline.focusedSectionId == null &&
    timeline.aiGhostLayers.length === 0
  ) {
    return;
  }
  timeline.clearAiHighlight();
  timeline.setFocusedSection(null);
  timeline.clearAiGhostLayers();
}

/** Clear track/clip focus and stop isolated clip preview so the full mix can play. */
export function clearArrangementSelection(): void {
  useAppStore.getState().clearClipSelection();
  useTimelineStore.getState().clearArrangementFocus();
  if (useAppStore.getState().audioState.clipPreviewClipId) {
    void useAppStore.getState().stopPlayback();
  }
}
