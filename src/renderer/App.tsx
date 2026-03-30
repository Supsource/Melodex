import { useEffect, useState } from 'react';
import {
  AudioLines,
  Download,
  FolderOpen,
  Pause,
  Play,
  Save,
  Sparkles,
  Square
} from 'lucide-react';
import { Group, Panel, Separator as ResizeSeparator, type Layout } from 'react-resizable-panels';

import { hasPlayableContent } from '@common/playback';
import type { MenuAction, MidiClip } from '@common/types';
import { AppHeader } from '@/components/layout/AppHeader';
import { PanelHandle } from '@/components/layout/PanelHandle';
import { PanelSurface } from '@/components/layout/PanelSurface';
import { ChatPanel } from '@/components/chat/ChatPanel';
import { TimelinePanel } from '@/components/timeline/TimelinePanel';
import { TrackManagerPanel } from '@/components/tracks/TrackManagerPanel';
import { Button } from '@/components/ui/button';
import { useAppStore } from '@/hooks/useAppStore';
import { createManualMidiClip, resizeMidiClip } from '../services/clipEditor';

const QUICK_ACTIONS: Array<{
  action: MenuAction;
  label: string;
  icon: typeof Sparkles;
}> = [
  { action: 'project:new', label: 'New', icon: Sparkles },
  { action: 'project:open', label: 'Open', icon: FolderOpen },
  { action: 'project:save', label: 'Save', icon: Save },
  { action: 'project:export-stems', label: 'Export', icon: Download }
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
const LAYOUT_STORAGE_KEY = 'ai-music-os.layout.v2';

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
  const [clipClipboard, setClipClipboard] = useState<{ clip: MidiClip; trackId: string } | null>(null);
  const addTrack = useAppStore((state) => state.addTrack);
  const appInfo = useAppStore((state) => state.appInfo);
  const audioState = useAppStore((state) => state.audioState);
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
  const statusLine = useAppStore((state) => state.statusLine);
  const stopPlayback = useAppStore((state) => state.stopPlayback);
  const subscribeToMenu = useAppStore((state) => state.subscribeToMenu);
  const togglePlayback = useAppStore((state) => state.togglePlayback);
  const updateProject = useAppStore((state) => state.updateProject);
  const updateTrack = useAppStore((state) => state.updateTrack);
  const layout = readLayout();

  const isBusy = isInitializing || isLoading || isSaving || isExporting || isGenerating;
  const canPlayProject = hasPlayableContent(currentProject);
  const audioStatusLabel = audioState.isInitializing
    ? 'Initializing audio'
    : audioState.isLoadingVoices
      ? 'Loading soundfonts'
      : audioState.isReady
        ? audioState.engineMode === 'mixed'
          ? 'Soundfonts + synth fallback ready'
          : audioState.engineMode === 'soundfont'
            ? 'Soundfonts ready'
            : 'Tone synth fallback ready'
        : 'Secure preload bridge active';
  const playbackHint = currentProject && !canPlayProject
    ? 'No clips yet. Generate music or add MIDI to hear playback.'
    : null;

  const handleAddClip = async (trackId: string, barStart: number) => {
    await updateProject((project) => {
      const targetTrack = project.tracks.find((track) => track.id === trackId);

      if (!targetTrack) {
        return project;
      }

      const clips = [...(targetTrack.midiData?.clips ?? [])].sort((a, b) => a.barStart - b.barStart);
      const overlapsExistingClip = clips.some(
        (clip) => barStart >= clip.barStart && barStart < clip.barStart + clip.barLength
      );

      if (overlapsExistingClip) {
        return project;
      }

      const nextClip = clips.find((clip) => clip.barStart > barStart);
      const maxBarLength = nextClip
        ? Math.max(1, nextClip.barStart - barStart)
        : Math.max(1, project.durationBars - barStart + 1);
      const nextClipDraft = createManualMidiClip(project, targetTrack, barStart, Math.min(2, maxBarLength));

      return {
        ...project,
        tracks: project.tracks.map((track) =>
          track.id !== trackId
            ? track
            : {
                ...track,
                midiData: {
                  ...(track.midiData ?? {}),
                  clips: [...clips, nextClipDraft].sort((a, b) => a.barStart - b.barStart)
                }
              }
        )
      };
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

      const clips = [...(targetTrack.midiData?.clips ?? [])].sort((a, b) => a.barStart - b.barStart);
      const nextClip = clips.find((clip) => clip.barStart > barStart);
      const availableLength = nextClip
        ? Math.max(1, nextClip.barStart - barStart)
        : Math.max(1, project.durationBars - barStart + 1);
      const baseClip = clipClipboard.clip;
      const pastedClip: MidiClip = {
        ...baseClip,
        id: crypto.randomUUID(),
        barStart,
        barLength: Math.min(baseClip.barLength, availableLength),
        updatedAt: new Date().toISOString(),
        notes: baseClip.notes.map((note) => ({
          ...note,
          id: crypto.randomUUID(),
          time: note.time - (baseClip.barStart - 1) + (barStart - 1)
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
                  clips: [...clips, pastedClip].sort((a, b) => a.barStart - b.barStart)
                }
              }
        )
      };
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

      const clips = [...(targetTrack.midiData?.clips ?? [])].sort((a, b) => a.barStart - b.barStart);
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
        previousClip ? previousClip.barStart + previousClip.barLength : 1,
        Math.min(nextBarStart, nextClip ? nextClip.barStart - 1 : project.durationBars)
      );
      const maxBarLength = (nextClip ? nextClip.barStart : project.durationBars + 1) - safeBarStart;
      const resizedClip = resizeMidiClip(
        project,
        targetTrack,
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
    });
  };

  const handleMoveClip = async (trackId: string, clipId: string, nextBarStart: number) => {
    await updateProject((project) => {
      const targetTrack = project.tracks.find((track) => track.id === trackId);

      if (!targetTrack) {
        return project;
      }

      const clips = [...(targetTrack.midiData?.clips ?? [])].sort((a, b) => a.barStart - b.barStart);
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
        previousClip ? previousClip.barStart + previousClip.barLength : 1,
        Math.min(
          nextBarStart,
          Math.max(1, (nextClip ? nextClip.barStart : project.durationBars + 1) - clip.barLength)
        )
      );
      const movedClip = resizeMidiClip(project, targetTrack, clip, safeBarStart, clip.barLength);

      return {
        ...project,
        tracks: project.tracks.map((track) =>
          track.id !== trackId
            ? track
            : {
                ...track,
                midiData: {
                  ...(track.midiData ?? {}),
                  clips: clips.map((currentClip) => (currentClip.id === clipId ? movedClip : currentClip))
                }
              }
        )
      };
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
      setClipClipboard({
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
      await handlePasteClip(trackId, Math.min((currentProject?.durationBars ?? clip.barStart) as number, clip.barStart + clip.barLength));
      return;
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
    }));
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

      if (event.code !== 'Space') {
        return;
      }

      if (
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLInputElement ||
        target?.isContentEditable
      ) {
        return;
      }

      event.preventDefault();
      void togglePlayback();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [togglePlayback]);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background text-foreground">
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(255,255,255,0.02),transparent_14%)]" />
      <AppHeader
        appInfo={appInfo}
        project={currentProject}
        statusLine={statusLine}
        quickActions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant={audioState.isPlaying ? 'default' : 'secondary'}
              size="sm"
              onClick={() => void togglePlayback()}
              disabled={!currentProject || isGenerating || (!audioState.isPlaying && !canPlayProject)}
              className="border-border/80 bg-surface/85 text-[12px] uppercase tracking-[0.24em] text-foreground/88"
              title={playbackHint ?? undefined}
            >
              {audioState.isPlaying ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
              {audioState.isPlaying ? 'Pause' : 'Play'}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={stopPlayback}
              disabled={!audioState.isReady}
              className="border-border/80 bg-surface/85 text-[12px] uppercase tracking-[0.24em] text-foreground/88"
            >
              <Square className="size-3.5" />
              Stop
            </Button>
            {QUICK_ACTIONS.map(({ action, icon: Icon, label }) => (
              <Button
                key={action}
                variant="secondary"
                size="sm"
                onClick={() => void runProjectAction(action)}
                disabled={isBusy}
                className="border-border/80 bg-surface/85 text-[12px] uppercase tracking-[0.24em] text-foreground/88"
              >
                <Icon className="size-3.5" />
                {label}
              </Button>
            ))}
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
                  <TimelinePanel
                    currentPlayhead={audioState.currentPlayhead}
                    isPlaying={audioState.isPlaying}
                    onAddClip={handleAddClip}
                    onPasteClip={handlePasteClip}
                    onPlayPause={() => void togglePlayback()}
                    onMoveClip={handleMoveClip}
                    onRequestClipAction={handleClipAction}
                    onResizeClip={handleResizeClip}
                    onSeek={seekPlayback}
                    onStartFromPrompt={() => void sendChatMessage()}
                    project={currentProject}
                  />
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
                    onRemoveTrack={removeTrack}
                    onTrackChange={updateTrack}
                    tracks={currentProject?.tracks ?? []}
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
      <div className="pointer-events-none absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-md border border-white/8 bg-black/38 px-3 py-1 text-[10px] uppercase tracking-[0.18em] text-muted-foreground backdrop-blur-xl">
        <AudioLines className="size-3.5 text-foreground/55" />
        {audioStatusLabel}
      </div>
    </div>
  );
}
