import { useEffect } from 'react';
import {
  Clipboard,
  Circle,
  Copy,
  Download,
  FolderOpen,
  Pause,
  Scissors,
  Play,
  PlusSquare,
  Redo2,
  Save,
  Sparkles,
  Square,
  Undo2
} from 'lucide-react';
import { Group, Panel, Separator as ResizeSeparator, type Layout } from 'react-resizable-panels';

import { hasPlayableContent } from '@common/playback';
import { getProjectLength } from '@common/project';
import type { MenuAction, MidiClip } from '@common/types';
import { AppHeader } from '@/components/layout/AppHeader';
import { PanelHandle } from '@/components/layout/PanelHandle';
import { PanelSurface } from '@/components/layout/PanelSurface';
import { ChatPanel } from '@/components/chat/ChatPanel';
import { ClipEditorPanel } from '@/components/timeline/ClipEditorPanel';
import { TimelinePanel } from '@/components/timeline/TimelinePanel';
import { TrackManagerPanel } from '@/components/tracks/TrackManagerPanel';
import { Button } from '@/components/ui/button';
import { useAppStore } from '@/hooks/useAppStore';
import { useTimelineStore } from '@/hooks/useTimelineStore';
import { createManualMidiClip, moveMidiClip, resizeMidiClip, splitMidiClip } from '../services/clipEditor';

const QUICK_ACTIONS: Array<{
  action: MenuAction;
  label: string;
  icon: typeof Sparkles;
}> = [
  { action: 'project:new', label: 'New', icon: Sparkles },
  { action: 'project:open', label: 'Open', icon: FolderOpen },
  { action: 'project:save', label: 'Save', icon: Save },
  { action: 'project:export', label: 'Export', icon: Download }
];

interface DockedLayoutState {
  horizontal: Layout;
  vertical: Layout;
}

const DEFAULT_LAYOUT: DockedLayoutState = {
  horizontal: {
    timeline: 78,
    tracks: 22
  },
  vertical: {
    workspace: 74,
    chatDock: 26
  }
};
const LAYOUT_STORAGE_KEY = 'melodex-studio.layout.v2';

function isValidLayout(layout: unknown, keys: string[]): layout is Layout {
  return (
    typeof layout === 'object' &&
    layout !== null &&
    keys.every((key) => typeof (layout as Record<string, unknown>)[key] === 'number')
  );
}

function readLayout(): DockedLayoutState {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_LAYOUT };
  }

  try {
    const rawValue = window.localStorage.getItem(LAYOUT_STORAGE_KEY);

    if (!rawValue) {
      return { ...DEFAULT_LAYOUT };
    }

    const parsedValue = JSON.parse(rawValue);

    if (
      typeof parsedValue === 'object' &&
      parsedValue !== null &&
      isValidLayout((parsedValue as DockedLayoutState).horizontal, ['timeline', 'tracks']) &&
      isValidLayout((parsedValue as DockedLayoutState).vertical, ['workspace', 'chatDock'])
    ) {
      return parsedValue as DockedLayoutState;
    }
  } catch {
    return { ...DEFAULT_LAYOUT };
  }

  return { ...DEFAULT_LAYOUT };
}

function persistLayout(layout: DockedLayoutState): void {
  try {
    window.localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(layout));
  } catch {
    // Layout persistence is best-effort only.
  }
}

export default function App() {
  const addTrack = useAppStore((state) => state.addTrack);
  const appInfo = useAppStore((state) => state.appInfo);
  const audioState = useAppStore((state) => state.audioState);
  const canRedo = useAppStore((state) => state.canRedo);
  const canUndo = useAppStore((state) => state.canUndo);
  const currentProject = useAppStore((state) => state.currentProject);
  const draft = useAppStore((state) => state.draft);
  const generationStage = useAppStore((state) => state.generationStage);
  const initializeApp = useAppStore((state) => state.initializeApp);
  const isDirty = useAppStore((state) => state.isDirty);
  const isExporting = useAppStore((state) => state.isExporting);
  const isGenerating = useAppStore((state) => state.isGenerating);
  const isInitializing = useAppStore((state) => state.isInitializing);
  const isLoading = useAppStore((state) => state.isLoading);
  const isSaving = useAppStore((state) => state.isSaving);
  const messages = useAppStore((state) => state.messages);
  const removeTrack = useAppStore((state) => state.removeTrack);
  const regenerateLastPrompt = useAppStore((state) => state.regenerateLastPrompt);
  const runProjectAction = useAppStore((state) => state.runProjectAction);
  const saveCurrentProject = useAppStore((state) => state.saveCurrentProject);
  const seekPlayback = useAppStore((state) => state.seekPlayback);
  const sendChatMessage = useAppStore((state) => state.sendChatMessage);
  const setDraft = useAppStore((state) => state.setDraft);
  const setStatusLine = useAppStore((state) => state.setStatusLine);
  const statusLine = useAppStore((state) => state.statusLine);
  const stopPlayback = useAppStore((state) => state.stopPlayback);
  const subscribeToMenu = useAppStore((state) => state.subscribeToMenu);
  const togglePlayback = useAppStore((state) => state.togglePlayback);
  const undo = useAppStore((state) => state.undo);
  const moveTrack = useAppStore((state) => state.moveTrack);
  const updateProject = useAppStore((state) => state.updateProject);
  const updateTrack = useAppStore((state) => state.updateTrack);
  const redo = useAppStore((state) => state.redo);
  const clipClipboard = useTimelineStore((state) => state.clipboard);
  const selectedClipId = useTimelineStore((state) => state.selectedClipId);
  const activeClipId = useTimelineStore((state) => state.activeClipId);
  const activeClipTrackId = useTimelineStore((state) => state.activeClipTrackId);
  const editorHeight = useTimelineStore((state) => state.editorHeight);
  const closeClipEditor = useTimelineStore((state) => state.closeClipEditor);
  const setClipboard = useTimelineStore((state) => state.setClipboard);
  const setEditorHeight = useTimelineStore((state) => state.setEditorHeight);
  const setSelectedClip = useTimelineStore((state) => state.setSelectedClip);
  const layout = readLayout();
  const lastAIResponse = useAppStore((state) => state.lastAIResponse);

  const isBusy = isInitializing || isLoading || isSaving || isExporting || isGenerating;
  const canPlayProject = hasPlayableContent(currentProject);
  const playbackHint = currentProject && !canPlayProject
    ? 'No clips yet. Generate music or add MIDI to hear playback.'
    : null;
  const activeClipTrack = activeClipTrackId
    ? currentProject?.tracks.find((track) => track.id === activeClipTrackId) ?? null
    : null;
  const activeClip = activeClipId && activeClipTrack
    ? activeClipTrack.midiData?.clips.find((clip) => clip.id === activeClipId) ?? null
    : null;

  const handleAddClip = async (trackId: string, barStart: number) => {
    await updateProject((project) => {
      const targetTrack = project.tracks.find((track) => track.id === trackId);

      if (!targetTrack) {
        return project;
      }

      const clips = [...(targetTrack.midiData?.clips ?? [])].sort((a, b) => a.startBar - b.startBar);
      const overlapsExistingClip = clips.some(
        (clip) => barStart >= clip.startBar && barStart < clip.startBar + clip.lengthBars
      );

      if (overlapsExistingClip) {
        return project;
      }

      const nextClip = clips.find((clip) => clip.startBar > barStart);
      const maxBarLength = nextClip
        ? Math.max(1, nextClip.startBar - barStart)
        : Math.max(1, getProjectLength(project) - barStart + 1);
      const nextClipDraft = createManualMidiClip(project, targetTrack, barStart, Math.min(1, maxBarLength));

      return {
        ...project,
        tracks: project.tracks.map((track) =>
          track.id !== trackId
            ? track
            : {
                ...track,
                midiData: {
                  ...(track.midiData ?? {}),
                  clips: [...clips, nextClipDraft].sort((a, b) => a.startBar - b.startBar)
                }
              }
        )
      };
    }, {
      historyLabel: 'Added MIDI clip',
      statusLine: 'Added MIDI clip.'
    });
  };

  const handlePasteClip = async (trackId: string, barStart: number) => {
    if (!clipClipboard) {
      return;
    }

    await updateProject((project) => {
      const targetTrack = project.tracks.find((track) => track.id === trackId);

      if (!targetTrack) {
        return project;
      }

      const clips = [...(targetTrack.midiData?.clips ?? [])].sort((a, b) => a.startBar - b.startBar);
      const nextClip = clips.find((clip) => clip.startBar > barStart);
      const availableLength = nextClip
        ? Math.max(1, nextClip.startBar - barStart)
        : Math.max(1, getProjectLength(project) - barStart + 1);
      const baseClip = clipClipboard.clip;
      const pastedClip: MidiClip = {
        ...baseClip,
        id: crypto.randomUUID(),
        trackId,
        startBar: barStart,
        lengthBars: Math.min(baseClip.lengthBars, availableLength),
        barStart,
        barLength: Math.min(baseClip.lengthBars, availableLength),
        updatedAt: new Date().toISOString(),
        notes: baseClip.notes.map((note) => ({
          ...note,
          id: crypto.randomUUID(),
          time: note.time - (baseClip.startBar - 1) + (barStart - 1)
        }))
      };

      return {
        ...project,
        tracks: project.tracks.map((track) =>
          track.id !== trackId
            ? track
            : {
                ...track,
                midiData: {
                  ...(track.midiData ?? {}),
                  clips: [...clips, pastedClip].sort((a, b) => a.startBar - b.startBar)
                }
              }
        )
      };
    }, {
      historyLabel: 'Pasted MIDI clip',
      statusLine: 'Pasted MIDI clip.'
    });
  };

  const handleResizeClip = async (
    trackId: string,
    clipId: string,
    nextBarStart: number,
    nextBarLength: number
  ) => {
    await updateProject((project) => {
      const targetTrack = project.tracks.find((track) => track.id === trackId);

      if (!targetTrack) {
        return project;
      }

      const clips = [...(targetTrack.midiData?.clips ?? [])].sort((a, b) => a.startBar - b.startBar);
      const clipIndex = clips.findIndex((clip) => clip.id === clipId);

      if (clipIndex === -1) {
        return project;
      }

      const clip = clips[clipIndex];

      if (!clip) {
        return project;
      }

      const previousClip = clips[clipIndex - 1];
      const nextClip = clips[clipIndex + 1];
      const safeBarStart = Math.max(
        previousClip ? previousClip.startBar + previousClip.lengthBars : 1,
        Math.min(nextBarStart, nextClip ? nextClip.startBar - 1 : getProjectLength(project))
      );
      const maxBarLength = (nextClip ? nextClip.startBar : getProjectLength(project) + 1) - safeBarStart;
      const resizedClip = resizeMidiClip(
        project,
        clip,
        safeBarStart,
        Math.max(1, Math.min(nextBarLength, maxBarLength))
      );

      return {
        ...project,
        tracks: project.tracks.map((track) =>
          track.id !== trackId
            ? track
            : {
                ...track,
                midiData: {
                  ...(track.midiData ?? {}),
                  clips: clips.map((currentClip) => (currentClip.id === clipId ? resizedClip : currentClip))
                }
              }
        )
      };
    }, {
      historyLabel: 'Resized MIDI clip',
      statusLine: 'Resized MIDI clip.'
    });
  };

  const handleMoveClip = async (trackId: string, clipId: string, nextBarStart: number, destinationTrackId?: string) => {
    await updateProject((project) => {
      const sourceTrack = project.tracks.find((track) => track.id === trackId);
      const targetTrack = project.tracks.find((track) => track.id === (destinationTrackId ?? trackId));

      if (!sourceTrack || !targetTrack) {
        return project;
      }

      const sourceClips = [...(sourceTrack.midiData?.clips ?? [])].sort((a, b) => a.startBar - b.startBar);
      const targetClips = [...(targetTrack.midiData?.clips ?? [])]
        .filter((candidate) => candidate.id !== clipId)
        .sort((a, b) => a.startBar - b.startBar);
      const clipIndex = sourceClips.findIndex((clip) => clip.id === clipId);

      if (clipIndex === -1) {
        return project;
      }

      const clip = sourceClips[clipIndex];

      if (!clip) {
        return project;
      }

      const previousClip = [...targetClips].reverse().find((candidate) => candidate.startBar <= nextBarStart);
      const nextClip = targetClips.find((candidate) => candidate.startBar > nextBarStart);
      const safeBarStart = Math.max(
        previousClip ? previousClip.startBar + previousClip.lengthBars : 1,
        Math.min(
          nextBarStart,
          Math.max(1, (nextClip ? nextClip.startBar : getProjectLength(project) + 1) - clip.lengthBars)
        )
      );
      const movedClip = moveMidiClip(project, targetTrack, clip, safeBarStart);
      const isSameTrackMove = sourceTrack.id === targetTrack.id;

      return {
        ...project,
        tracks: project.tracks.map((track) =>
          isSameTrackMove && track.id === sourceTrack.id
            ? {
                ...track,
                midiData: {
                  ...(track.midiData ?? {}),
                  clips: [...targetClips, movedClip].sort((a, b) => a.startBar - b.startBar)
                }
              }
            : track.id === sourceTrack.id
            ? {
                ...track,
                midiData: {
                  ...(track.midiData ?? {}),
                  clips: (track.midiData?.clips ?? []).filter((currentClip) => currentClip.id !== clipId)
                }
              }
            : track.id === targetTrack.id
              ? {
                ...track,
                midiData: {
                  ...(track.midiData ?? {}),
                  clips: [...targetClips, movedClip].sort((a, b) => a.startBar - b.startBar)
                }
              }
              : track
        )
      };
    }, {
      historyLabel: 'Moved MIDI clip',
      statusLine: 'Moved MIDI clip.'
    });
  };

  const handleSplitClip = async (trackId: string, clipId: string, splitBar?: number) => {
    await updateProject((project) => {
      const targetTrack = project.tracks.find((track) => track.id === trackId);

      if (!targetTrack) {
        return project;
      }

      const clip = targetTrack.midiData?.clips.find((candidate) => candidate.id === clipId);

      if (!clip) {
        return project;
      }

      const defaultSplitBar = clip.startBar + Math.floor(clip.lengthBars / 2);
      const nextSplitBar = typeof splitBar === 'number' ? splitBar : defaultSplitBar;
      const splitClips = splitMidiClip(project, clip, nextSplitBar);

      if (!splitClips) {
        return project;
      }

      return {
        ...project,
        tracks: project.tracks.map((track) =>
          track.id !== trackId
            ? track
            : {
                ...track,
                midiData: {
                  ...(track.midiData ?? {}),
                  clips: [...(track.midiData?.clips ?? []).filter((candidate) => candidate.id !== clipId), ...splitClips]
                    .sort((a, b) => a.startBar - b.startBar)
                }
              }
        )
      };
    }, {
      historyLabel: 'Split MIDI clip',
      statusLine: 'Split MIDI clip.'
    });
  };

  const handleUpdateClipNotes = async (trackId: string, clipId: string, notes: MidiClip['notes']) => {
    await updateProject((project) => ({
      ...project,
      tracks: project.tracks.map((track) =>
        track.id !== trackId
          ? track
          : {
              ...track,
              midiData: {
                ...(track.midiData ?? {}),
                clips: (track.midiData?.clips ?? []).map((clip) =>
                  clip.id !== clipId
                    ? clip
                    : {
                        ...clip,
                        notes,
                        updatedAt: new Date().toISOString()
                      }
                )
              }
            }
      )
    }), {
      historyLabel: 'Updated clip notes',
      statusLine: 'Updated clip notes.'
    });
  };

  const handleClipAction = async (
    action: 'copy' | 'cut' | 'delete' | 'duplicate' | 'paste',
    trackId: string,
    clipId: string,
    barStart?: number
  ) => {
    if (action === 'paste') {
      if (typeof barStart === 'number') {
        await handlePasteClip(trackId, barStart);
      }
      return;
    }

    const track = currentProject?.tracks.find((candidate) => candidate.id === trackId);
    const clip = track?.midiData?.clips.find((candidate) => candidate.id === clipId);

    if ((action === 'copy' || action === 'cut') && clip) {
      setClipboard({
        clip: {
          ...clip,
          notes: clip.notes.map((note) => ({
            ...note,
            id: crypto.randomUUID()
          }))
        },
        trackId
      });
    }

    if (action === 'copy') {
      return;
    }

    if (action === 'duplicate' && clip) {
      await handlePasteClip(trackId, Math.min(currentProject ? getProjectLength(currentProject) : clip.startBar, clip.startBar + clip.lengthBars));
      return;
    }

    if (action === 'cut' || action === 'delete') {
      setSelectedClip(null);
    }

    await updateProject((project) => ({
      ...project,
      tracks: project.tracks.map((candidateTrack) =>
        candidateTrack.id !== trackId
          ? candidateTrack
          : {
              ...candidateTrack,
              midiData: {
                ...(candidateTrack.midiData ?? {}),
                clips: (candidateTrack.midiData?.clips ?? []).filter((candidateClip) => candidateClip.id !== clipId)
              }
          }
      )
    }), {
      historyLabel: action === 'cut' ? 'Cut MIDI clip' : 'Deleted MIDI clip',
      statusLine: action === 'cut' ? 'Cut MIDI clip.' : 'Deleted MIDI clip.'
    });
  };

  useEffect(() => {
    void initializeApp();
  }, [initializeApp]);

  useEffect(() => subscribeToMenu(), [subscribeToMenu]);

  useEffect(() => {
    if (!currentProject?.filePath || !isDirty) {
      return;
    }

    const timer = window.setInterval(() => {
      if (!useAppStore.getState().isDirty || useAppStore.getState().isSaving) {
        return;
      }

      void saveCurrentProject({ silent: true });
    }, 30_000);

    return () => {
      window.clearInterval(timer);
    };
  }, [currentProject?.filePath, isDirty, saveCurrentProject]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isEditingTarget =
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLInputElement ||
        target?.isContentEditable;

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z' && !isEditingTarget) {
        event.preventDefault();

        if (event.shiftKey) {
          void redo();
        } else {
          void undo();
        }

        return;
      }

      if ((event.key === 'Backspace' || event.key === 'Delete') && !isEditingTarget && selectedClipId && currentProject) {
        const owningTrack = currentProject.tracks.find((track) =>
          (track.midiData?.clips ?? []).some((clip) => clip.id === selectedClipId)
        );

        if (owningTrack) {
          event.preventDefault();
          void handleClipAction('delete', owningTrack.id, selectedClipId);
          return;
        }
      }

      if (event.code !== 'Space') {
        return;
      }

      if (isEditingTarget) {
        return;
      }

      event.preventDefault();
      void togglePlayback();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [currentProject, redo, selectedClipId, togglePlayback, undo]);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background text-foreground">
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(255,255,255,0.02),transparent_14%)]" />
      <AppHeader
        appInfo={appInfo}
        project={currentProject}
        statusLine={statusLine}
        quickActions={
          <div className="flex items-center gap-1.5 whitespace-nowrap">
            <div className="flex items-center gap-1 rounded-[10px] border border-white/6 bg-black/12 px-1.5 py-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.02)]">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setStatusLine('Record is stubbed for the MVP. Composition capture is coming next.')}
                title="Record"
                aria-label="Record"
                className="size-8 rounded-[8px] border-[#d46d6d]/20 bg-[#d46d6d]/10 px-0 text-[#f0b0b0] hover:bg-[#d46d6d]/16"
              >
                <Circle className="size-3 fill-current" />
              </Button>
              <Button
                variant={audioState.isPlaying ? 'default' : 'secondary'}
                size="sm"
                onClick={() => void togglePlayback()}
                disabled={!currentProject || isGenerating || (!audioState.isPlaying && !canPlayProject)}
                aria-label={audioState.isPlaying ? 'Pause' : 'Play'}
                title={playbackHint ?? undefined}
                className="size-8 rounded-[8px] border-white/8 bg-black/10 px-0 text-foreground/88 hover:bg-white/[0.08]"
              >
                {audioState.isPlaying ? <Pause className="size-3" /> : <Play className="size-3" />}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={stopPlayback}
                disabled={!audioState.isReady}
                title="Stop"
                aria-label="Stop"
                className="size-8 rounded-[8px] border-white/8 bg-black/10 px-0 text-foreground/88 hover:bg-white/[0.08]"
              >
                <Square className="size-3" />
              </Button>
            </div>
            <div className="flex items-center gap-1 rounded-[10px] border border-white/6 bg-black/12 px-1.5 py-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.02)]">
              {QUICK_ACTIONS.map(({ action, icon: Icon, label }) => (
                <Button
                  key={action}
                  variant="secondary"
                  size="sm"
                  onClick={() => void runProjectAction(action)}
                  disabled={isBusy}
                  title={label}
                  aria-label={label}
                  className="size-8 rounded-[8px] border-white/8 bg-black/10 px-0 text-foreground/88 hover:bg-white/[0.08]"
                >
                  <Icon className="size-3" />
                </Button>
              ))}
            </div>
          </div>
        }
      />

      <div className="relative flex min-h-0 flex-1 px-2 pb-2 pt-1">
        <div className="absolute inset-x-2 top-0 h-px bg-gradient-to-r from-transparent via-white/8 to-transparent" />
        <Group
          orientation="vertical"
          defaultLayout={layout.vertical}
          onLayoutChanged={(vertical) =>
            persistLayout({
              horizontal: readLayout().horizontal,
              vertical
            })
          }
          className="relative min-h-0 min-w-0 flex-1"
        >
          <Panel
            id="workspace"
            defaultSize={74}
            minSize={46}
          >
            <Group
              orientation="horizontal"
              defaultLayout={layout.horizontal}
              onLayoutChanged={(horizontal) =>
                persistLayout({
                  horizontal,
                  vertical: readLayout().vertical
                })
              }
              className="min-h-0 min-w-0 flex-1"
            >
              <Panel
                id="timeline"
                defaultSize={78}
                minSize={52}
                className="min-w-[560px]"
              >
                <PanelSurface className="overflow-hidden">
                  <div className="flex h-full min-h-0 flex-col">
                    <div className="min-h-0 flex-1">
                      <TimelinePanel
                        selectedClipId={selectedClipId}
                        currentPlayhead={audioState.currentPlayhead}
                        isPlaying={audioState.isPlaying}
                        onAddTrack={() => void addTrack()}
                        onAddClip={handleAddClip}
                        onPasteClip={handlePasteClip}
                        onPlayPause={() => void togglePlayback()}
                        onMoveClip={handleMoveClip}
                        onRequestClipAction={handleClipAction}
                        onResizeClip={handleResizeClip}
                        onSelectClip={setSelectedClip}
                        onSeek={seekPlayback}
                        onSplitClip={handleSplitClip}
                        onStartFromPrompt={() => void sendChatMessage()}
                        toolsRow={
                          <div className="inline-flex h-5 items-center gap-0.5 rounded-[6px] border border-white/6 bg-black/14 px-1 py-0.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => void undo()}
                              disabled={!canUndo || isBusy}
                              className="h-4 w-4 shrink-0 rounded-[3px] border border-[#7ea7ff]/18 bg-[#7ea7ff]/8 p-0 text-[#9bb8ff] hover:bg-[#7ea7ff]/14 hover:text-[#bfd0ff] disabled:border-white/6 disabled:bg-white/[0.02] disabled:text-muted-foreground"
                              title="Undo"
                            >
                              <Undo2 className="size-2.25" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => void redo()}
                              disabled={!canRedo || isBusy}
                              className="h-4 w-4 shrink-0 rounded-[3px] border border-[#7ea7ff]/18 bg-[#7ea7ff]/8 p-0 text-[#9bb8ff] hover:bg-[#7ea7ff]/14 hover:text-[#bfd0ff] disabled:border-white/6 disabled:bg-white/[0.02] disabled:text-muted-foreground"
                              title="Redo"
                            >
                              <Redo2 className="size-2.25" />
                            </Button>
                            <div className="mx-0.5 h-2.5 w-px shrink-0 bg-white/8" />
                            {[
                              { label: 'Cut', icon: Scissors },
                              { label: 'Copy', icon: Copy },
                              { label: 'Paste', icon: Clipboard },
                              { label: 'Duplicate', icon: PlusSquare }
                            ].map(({ label, icon: Icon }) => (
                              <Button
                                key={label}
                                variant="ghost"
                                size="sm"
                                disabled
                                className="h-4 w-4 shrink-0 rounded-[3px] border border-white/6 bg-white/[0.02] p-0 text-muted-foreground"
                                title={`${label} coming soon`}
                              >
                                <Icon className="size-2.25" />
                              </Button>
                            ))}
                          </div>
                        }
                      />
                    </div>
                    {activeClip && activeClipTrack ? (
                      <ClipEditorPanel
                        clip={activeClip}
                        height={editorHeight}
                        onClose={closeClipEditor}
                        onResize={setEditorHeight}
                        onUpdateNotes={(notes) => handleUpdateClipNotes(activeClipTrack.id, activeClip.id, notes)}
                        track={activeClipTrack}
                      />
                    ) : null}
                  </div>
                </PanelSurface>
              </Panel>

              <ResizeSeparator className="group mx-1 flex w-2 items-center justify-center bg-transparent outline-none">
                <PanelHandle />
              </ResizeSeparator>

              <Panel
                id="tracks"
                defaultSize={22}
                minSize={18}
                className="min-w-[300px]"
              >
                <PanelSurface>
                  <TrackManagerPanel
                    isDirty={isDirty}
                    onAddTrack={addTrack}
                    onMoveTrack={moveTrack}
                    onRemoveTrack={removeTrack}
                    onTrackChange={updateTrack}
                  />
                </PanelSurface>
              </Panel>
            </Group>
          </Panel>

          <ResizeSeparator className="group my-1 flex h-2 items-center justify-center bg-transparent outline-none">
            <PanelHandle orientation="vertical" />
          </ResizeSeparator>

          <Panel
            id="chatDock"
            defaultSize={26}
            minSize={18}
          >
            <PanelSurface tone="dock" className="overflow-hidden">
              <ChatPanel
                draft={draft}
                  generationStage={generationStage}
                  isBusy={isBusy}
                  lastAIResponse={lastAIResponse}
                  messages={messages}
                onDraftChange={setDraft}
                onRegenerate={regenerateLastPrompt}
                onSend={sendChatMessage}
                {...(currentProject?.name ? { projectName: currentProject.name } : {})}
              />
            </PanelSurface>
          </Panel>
        </Group>
      </div>

      {playbackHint ? (
        <div className="pointer-events-none absolute bottom-11 left-1/2 max-w-[min(88vw,36rem)] -translate-x-1/2 rounded-md border border-amber-200/12 bg-amber-400/10 px-3 py-1.5 text-center text-[10px] uppercase tracking-[0.16em] text-amber-100/82 backdrop-blur-xl">
          {playbackHint}
        </div>
      ) : null}
    </div>
  );
}
