export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

export function isInsideEditorDock(target: EventTarget | null): boolean {
  if (target instanceof Element && target.closest("[data-editor-dock]")) return true;
  if (typeof document === "undefined") return false;
  return Boolean(document.activeElement?.closest("[data-editor-dock]"));
}

export type EditHotkey =
  | { action: "undo" }
  | { action: "redo" }
  | { action: "cut" }
  | { action: "copy" }
  | { action: "paste" }
  | { action: "duplicate" }
  | { action: "delete" }
  | { action: "selectAll" }
  | { action: "deselect" }
  | { action: "move"; axis: "left" | "right" | "up" | "down"; fine: boolean };

export function editHotkeyFromEvent(event: {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
}): EditHotkey | null {
  const key = event.key;
  const lower = key.length === 1 ? key.toLowerCase() : key;
  const mod = event.metaKey || event.ctrlKey;

  if (mod && lower === "z") {
    return event.shiftKey ? { action: "redo" } : { action: "undo" };
  }
  if (mod && lower === "y") return { action: "redo" };
  if (mod && lower === "x") return { action: "cut" };
  if (mod && lower === "c") return { action: "copy" };
  if (mod && lower === "v") return { action: "paste" };
  if (mod && lower === "d") return { action: "duplicate" };
  if (mod && lower === "a") return { action: "selectAll" };
  if (key === "Delete" || key === "Backspace") return { action: "delete" };
  if (key === "Escape") return { action: "deselect" };
  if (lower === "d" && !mod) return { action: "duplicate" };

  if (mod) return null;
  if (key === "ArrowLeft") return { action: "move", axis: "left", fine: event.shiftKey };
  if (key === "ArrowRight") return { action: "move", axis: "right", fine: event.shiftKey };
  if (key === "ArrowUp") return { action: "move", axis: "up", fine: event.shiftKey };
  if (key === "ArrowDown") return { action: "move", axis: "down", fine: event.shiftKey };
  return null;
}
