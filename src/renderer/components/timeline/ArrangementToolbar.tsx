import type { ReactNode } from 'react';
import {
  ClipboardPaste,
  Copy,
  CopyPlus,
  MousePointer2,
  Redo2,
  Scissors,
  SquareDashedMousePointer,
  SquareSplitHorizontal,
  Trash2,
  Undo2
} from 'lucide-react';

import { getTrackClips } from '@common/tracks';
import { useAppStore } from '@/hooks/useAppStore';
import { useTimelineStore } from '@/hooks/useTimelineStore';
import { audioEngine } from '@/services/audioEngine';

interface ArrangementToolbarProps {
  onRequestClipAction: (
    action: 'copy' | 'cut' | 'delete' | 'duplicate' | 'paste' | 'makeUnique',
    trackId: string,
    clipId: string,
    barStart?: number
  ) => Promise<void>;
  onSplitSelectedAtPlayhead?: (() => Promise<void>) | undefined;
}

function firstSelectedClip(
  selectedClipIds: ReadonlySet<string>
): { trackId: string; clipId: string } | null {
  const project = useAppStore.getState().currentProject;
  if (!project || selectedClipIds.size === 0) {
    return null;
  }
  for (const track of project.tracks) {
    for (const clip of getTrackClips(track)) {
      if (selectedClipIds.has(clip.id)) {
        return { trackId: track.id, clipId: clip.id };
      }
    }
  }
  return null;
}

export function ArrangementToolbar({
  onRequestClipAction,
  onSplitSelectedAtPlayhead
}: ArrangementToolbarProps) {
  const undo = useAppStore((s) => s.undo);
  const redo = useAppStore((s) => s.redo);
  const canUndo = useAppStore((s) => s.canUndo);
  const canRedo = useAppStore((s) => s.canRedo);
  const selectedClipIds = useAppStore((s) => s.selectedClipIds);
  const selectAllClips = useAppStore((s) => s.selectAllClips);
  const removeTrack = useAppStore((s) => s.removeTrack);
  const clipboard = useTimelineStore((s) => s.clipboard);
  const editorTool = useTimelineStore((s) => s.editorTool);
  const setEditorTool = useTimelineStore((s) => s.setEditorTool);
  const selectedTrackId = useTimelineStore((s) => s.selectedTrackId);

  const hasSelection = selectedClipIds.size > 0;
  const canDelete = hasSelection || Boolean(selectedTrackId);
  const canPaste = Boolean(clipboard && clipboard.items.length > 0);

  const runOnSelection = (
    action: 'copy' | 'cut' | 'delete' | 'duplicate'
  ) => {
    const target = firstSelectedClip(selectedClipIds);
    if (!target) {
      return;
    }
    void onRequestClipAction(action, target.trackId, target.clipId);
  };

  const pasteAtPlayhead = () => {
    if (!clipboard || clipboard.items.length === 0) {
      return;
    }
    const playheadBar = audioEngine.getPlayheadBars() + 1;
    void onRequestClipAction('paste', clipboard.items[0]!.trackId, '', playheadBar);
  };

  return (
    <div className="flex min-w-0 items-center gap-0.5 overflow-x-auto scrollbar-none">
      <ToolButton
        title="Undo (Cmd/Ctrl+Z)"
        disabled={!canUndo}
        onClick={() => void undo()}
      >
        <Undo2 className="size-3.5" />
      </ToolButton>
      <ToolButton
        title="Redo (Cmd/Ctrl+Shift+Z)"
        disabled={!canRedo}
        onClick={() => void redo()}
      >
        <Redo2 className="size-3.5" />
      </ToolButton>
      <ToolDivider />
      <ToolButton
        title="Cut (Cmd/Ctrl+X)"
        disabled={!hasSelection}
        onClick={() => runOnSelection('cut')}
      >
        <Scissors className="size-3.5" />
      </ToolButton>
      <ToolButton
        title="Copy (Cmd/Ctrl+C)"
        disabled={!hasSelection}
        onClick={() => runOnSelection('copy')}
      >
        <Copy className="size-3.5" />
      </ToolButton>
      <ToolButton
        title="Paste (Cmd/Ctrl+V)"
        disabled={!canPaste}
        onClick={pasteAtPlayhead}
      >
        <ClipboardPaste className="size-3.5" />
      </ToolButton>
      <ToolButton
        title="Duplicate (D)"
        disabled={!hasSelection}
        onClick={() => runOnSelection('duplicate')}
      >
        <CopyPlus className="size-3.5" />
      </ToolButton>
      <ToolButton
        title={hasSelection ? 'Delete clips (Delete / Backspace)' : 'Delete track (Delete / Backspace)'}
        disabled={!canDelete}
        onClick={() => {
          if (hasSelection) {
            runOnSelection('delete');
            return;
          }
          if (selectedTrackId) {
            void removeTrack(selectedTrackId);
          }
        }}
      >
        <Trash2 className="size-3.5" />
      </ToolButton>
      <ToolButton
        title="Split at playhead (S)"
        disabled={!hasSelection || !onSplitSelectedAtPlayhead}
        onClick={() => {
          if (onSplitSelectedAtPlayhead) {
            void onSplitSelectedAtPlayhead();
          }
        }}
      >
        <SquareSplitHorizontal className="size-3.5" />
      </ToolButton>
      <ToolDivider />
      <ToolButton
        title="Select tool"
        active={editorTool === 'select'}
        onClick={() => setEditorTool('select')}
      >
        <MousePointer2 className="size-3.5" />
      </ToolButton>
      <ToolButton
        title="Select all clips (Cmd/Ctrl+A)"
        onClick={() => selectAllClips()}
      >
        <SquareDashedMousePointer className="size-3.5" />
      </ToolButton>
    </div>
  );
}

function ToolDivider() {
  return <div className="mx-0.5 h-3.5 w-px shrink-0 bg-white/10" />;
}

function ToolButton({
  title,
  disabled,
  active,
  onClick,
  children
}: {
  title: string;
  disabled?: boolean;
  active?: boolean;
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
      className={`flex size-6 shrink-0 items-center justify-center rounded-none border ${
        active
          ? 'border-white/20 bg-white/[0.1] text-white'
          : 'border-transparent text-white/55 hover:bg-white/[0.06] hover:text-white/90'
      } disabled:pointer-events-none disabled:opacity-35`}
    >
      {children}
    </button>
  );
}
