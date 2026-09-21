"use client";

import { useEffect, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ClipboardPaste,
  Copy,
  CopyPlus,
  Redo2,
  Scissors,
  SquareDashedMousePointer,
  Trash2,
  Undo2,
  X,
} from "lucide-react";

import { canCopy, canDelete, canMove, canPaste } from "@/daw/edit-commands";
import { editHotkeyFromEvent, isInsideEditorDock, isTypingTarget } from "@/daw/edit-keymap";
import { playheadBarsFromSeconds, projectBeatsPerBar } from "@/daw/math/timeline-math";
import { playgroundPlayer } from "@/playback/player";
import { useProjectStore } from "@/store/project-store";
import { cn } from "@/lib/utils";

function pasteBarStart(): number {
  const project = useProjectStore.getState().project;
  if (!project) return 1;
  const beats = projectBeatsPerBar(project);
  return Math.max(1, playheadBarsFromSeconds(playgroundPlayer.getArrangementPosition(), project.bpm, beats) + 1);
}

function workspaceCanRun(action: NonNullable<ReturnType<typeof editHotkeyFromEvent>>): boolean {
  const state = useProjectStore.getState();
  switch (action.action) {
    case "undo":
      return state.past.length > 0;
    case "redo":
      return state.future.length > 0;
    case "paste":
      return canPaste(state);
    case "selectAll":
      return Boolean(state.project);
    case "delete":
      return canDelete(state);
    case "copy":
    case "cut":
    case "duplicate":
    case "deselect":
    case "move":
      return canCopy(state);
  }
}

function dispatchHotkey(action: NonNullable<ReturnType<typeof editHotkeyFromEvent>>) {
  const store = useProjectStore.getState();
  switch (action.action) {
    case "undo":
      store.undo();
      return;
    case "redo":
      store.redo();
      return;
    case "cut":
      store.cutSelection();
      return;
    case "copy":
      store.copySelection();
      return;
    case "paste":
      store.pasteSelection(pasteBarStart());
      return;
    case "duplicate":
      store.duplicateSelection();
      return;
    case "delete":
      store.deleteSelection();
      return;
    case "selectAll":
      store.selectAll();
      return;
    case "deselect":
      store.clearEditSelection();
      return;
    case "move":
      store.moveSelection(action.axis, action.fine);
  }
}

export function EditToolbar() {
  const project = useProjectStore((state) => state.project);
  const past = useProjectStore((state) => state.past);
  const future = useProjectStore((state) => state.future);
  const selectedClipIds = useProjectStore((state) => state.selectedClipIds);
  const selectedClipId = useProjectStore((state) => state.selectedClipId);
  const selectedNoteIds = useProjectStore((state) => state.selectedNoteIds);
  const editorFocus = useProjectStore((state) => state.editorFocus);
  const clipClipboard = useProjectStore((state) => state.clipClipboard);
  const noteClipboard = useProjectStore((state) => state.noteClipboard);
  const pianoRollOpen = useProjectStore((state) => state.pianoRollOpen);
  const gridSize = useProjectStore((state) => state.gridSize);
  const selectedTrackId = useProjectStore((state) => state.selectedTrackId);
  const undo = useProjectStore((state) => state.undo);
  const redo = useProjectStore((state) => state.redo);
  const copySelection = useProjectStore((state) => state.copySelection);
  const cutSelection = useProjectStore((state) => state.cutSelection);
  const pasteSelection = useProjectStore((state) => state.pasteSelection);
  const duplicateSelection = useProjectStore((state) => state.duplicateSelection);
  const deleteSelection = useProjectStore((state) => state.deleteSelection);
  const selectAll = useProjectStore((state) => state.selectAll);
  const clearEditSelection = useProjectStore((state) => state.clearEditSelection);
  const moveSelection = useProjectStore((state) => state.moveSelection);
  const setEditorFocus = useProjectStore((state) => state.setEditorFocus);

  const workspace = {
    project,
    selectedTrackId,
    selectedClipId,
    selectedClipIds,
    selectedNoteIds,
    gridSize,
    editorFocus,
    clipClipboard,
    noteClipboard,
    pianoRollOpen,
  };
  const hasProject = Boolean(project);
  const copyEnabled = canCopy(workspace);
  const pasteEnabled = canPaste(workspace);
  const deleteEnabled = canDelete(workspace);
  const moveEnabled = canMove(workspace);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (isTypingTarget(event.target)) return;
      const hotkey = editHotkeyFromEvent(event);
      if (!hotkey) return;
      if (isInsideEditorDock(event.target)) {
        setEditorFocus("piano-roll");
      }
      if (hotkey.action === "delete") {
        event.preventDefault();
        if (workspaceCanRun(hotkey)) dispatchHotkey(hotkey);
        return;
      }
      if (!workspaceCanRun(hotkey)) return;
      event.preventDefault();
      dispatchHotkey(hotkey);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [setEditorFocus]);

  return (
    <div
      data-edit-toolbar="true"
      className="flex h-8 shrink-0 items-center gap-0.5 overflow-x-auto border-b border-[var(--panel-divider)] bg-[var(--studio-chrome)] px-2"
    >
      <ToolButton title="Undo (Cmd/Ctrl+Z)" disabled={past.length === 0} onClick={() => undo()}>
        <Undo2 className="size-3.5" />
      </ToolButton>
      <ToolButton title="Redo (Cmd/Ctrl+Shift+Z)" disabled={future.length === 0} onClick={() => redo()}>
        <Redo2 className="size-3.5" />
      </ToolButton>
      <ToolDivider />
      <ToolButton title="Cut (Cmd/Ctrl+X)" disabled={!copyEnabled} onClick={() => cutSelection()}>
        <Scissors className="size-3.5" />
      </ToolButton>
      <ToolButton title="Copy (Cmd/Ctrl+C)" disabled={!copyEnabled} onClick={() => copySelection()}>
        <Copy className="size-3.5" />
      </ToolButton>
      <ToolButton
        title="Paste (Cmd/Ctrl+V)"
        disabled={!pasteEnabled}
        onClick={() => pasteSelection(pasteBarStart())}
      >
        <ClipboardPaste className="size-3.5" />
      </ToolButton>
      <ToolButton title="Duplicate (Cmd/Ctrl+D)" disabled={!copyEnabled} onClick={() => duplicateSelection()}>
        <CopyPlus className="size-3.5" />
      </ToolButton>
      <ToolButton title="Delete (Delete / Backspace)" disabled={!deleteEnabled} onClick={() => deleteSelection()}>
        <Trash2 className="size-3.5" />
      </ToolButton>
      <ToolDivider />
      <ToolButton title="Select all (Cmd/Ctrl+A)" disabled={!hasProject} onClick={() => selectAll()}>
        <SquareDashedMousePointer className="size-3.5" />
      </ToolButton>
      <ToolButton title="Deselect (Esc)" disabled={!copyEnabled} onClick={() => clearEditSelection()}>
        <X className="size-3.5" />
      </ToolButton>
      <ToolDivider />
      <ToolButton title="Move left (Left arrow)" disabled={!moveEnabled} onClick={() => moveSelection("left")}>
        <ArrowLeft className="size-3.5" />
      </ToolButton>
      <ToolButton title="Move right (Right arrow)" disabled={!moveEnabled} onClick={() => moveSelection("right")}>
        <ArrowRight className="size-3.5" />
      </ToolButton>
      <ToolButton title="Move up (Up arrow)" disabled={!moveEnabled} onClick={() => moveSelection("up")}>
        <ArrowUp className="size-3.5" />
      </ToolButton>
      <ToolButton title="Move down (Down arrow)" disabled={!moveEnabled} onClick={() => moveSelection("down")}>
        <ArrowDown className="size-3.5" />
      </ToolButton>
      <span className="ml-2 truncate font-mono text-[10px] uppercase tracking-[0.12em] text-white/35">
        {editorFocus === "piano-roll" ? "Notes" : "Clips"}
      </span>
    </div>
  );
}

function ToolDivider() {
  return <div className="mx-0.5 h-3.5 w-px shrink-0 bg-white/10" />;
}

function ToolButton({
  title,
  disabled,
  onClick,
  children,
}: {
  title: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex size-7 shrink-0 items-center justify-center rounded-none border border-transparent text-white/55 hover:bg-white/[0.06] hover:text-white/90",
        "disabled:pointer-events-none disabled:opacity-35"
      )}
    >
      {children}
    </button>
  );
}
