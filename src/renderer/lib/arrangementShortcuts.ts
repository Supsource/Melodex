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
