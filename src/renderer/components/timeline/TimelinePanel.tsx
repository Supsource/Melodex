import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Grid2X2, Pause, Play } from 'lucide-react';

import type { MidiClip, MusicProject, Track } from '@common/types';
import { Button } from '@/components/ui/button';
import { useTimelineStore } from '@/hooks/useTimelineStore';
import { TimeRuler } from './TimeRuler';
import { TimelineClipsLayer } from './TimelineClipsLayer';
import { TimelineGrid } from './TimelineGrid';
import { TimelinePlayhead } from './TimelinePlayhead';
import { TrackHeadersLayer } from './TrackHeadersLayer';
import { ZoomController } from './ZoomController';
import {
  RULER_HEIGHT_PX,
  snapBar,
  TIMELINE_MAX_ZOOM,
  TIMELINE_MIN_ZOOM,
  totalTimelineWidth,
  TRACK_HEADER_WIDTH,
  TRACK_ROW_HEIGHT_PX,
  visibleBarRange,
  visibleTrackRange,
  xToBarPosition
} from './timelineMath';

interface TimelinePanelProps {
  currentPlayhead: number;
  isPlaying: boolean;
  onAddClip: (trackId: string, barStart: number) => Promise<void>;
  onMoveClip: (trackId: string, clipId: string, barStart: number, destinationTrackId?: string) => Promise<void>;
  onPasteClip: (trackId: string, barStart: number) => Promise<void>;
  onPlayPause: () => void;
  onRequestClipAction: (
    action: 'copy' | 'cut' | 'delete' | 'duplicate' | 'paste',
    trackId: string,
    clipId: string,
    barStart?: number
  ) => Promise<void>;
  onResizeClip: (
    trackId: string,
    clipId: string,
    barStart: number,
    barLength: number
  ) => Promise<void>;
  onSelectClip: (clipId: string | null, trackId?: string | null) => void;
  onSeek: (bar: number) => void;
  onSplitClip: (trackId: string, clipId: string, splitBar?: number) => Promise<void>;
  onStartFromPrompt: () => void;
  project: MusicProject | null;
  selectedClipId: string | null;
  toolsRow?: ReactNode;
}

interface ResizeState {
  edge: 'start' | 'end';
  clipId: string;
  maxBarLength: number;
  maxBarStart: number;
  minBarStart: number;
  previewBarLength: number;
  previewBarStart: number;
  startBarLength: number;
  startBarStart: number;
  startPointerX: number;
  trackId: string;
}

interface MoveState {
  clipId: string;
  clipLength: number;
  maxBarStart: number;
  minBarStart: number;
  previewBarStart: number;
  previewTrackId: string;
  startBarStart: number;
  startPointerX: number;
  trackId: string;
}

interface ContextMenuState {
  clipId?: string;
  trackId: string;
  x: number;
  y: number;
  barStart?: number;
}

const TIMELINE_ZOOM_STORAGE_KEY = 'ai-music-os.timeline.zoom.v2';

function clampZoomLevel(value: number): number {
  return Math.max(TIMELINE_MIN_ZOOM, Math.min(TIMELINE_MAX_ZOOM, value));
}

function readZoomLevel(): number {
  if (typeof window === 'undefined') {
    return 1;
  }

  try {
    const value = Number(window.localStorage.getItem(TIMELINE_ZOOM_STORAGE_KEY));
    return Number.isFinite(value) ? clampZoomLevel(value) : 1;
  } catch {
    return 1;
  }
}

function persistZoomLevel(value: number): void {
  try {
    window.localStorage.setItem(TIMELINE_ZOOM_STORAGE_KEY, String(value));
  } catch {
    // Timeline zoom persistence is best-effort only.
  }
}

function trackClips(track: Track): MidiClip[] {
  return [...(track.midiData?.clips ?? [])].sort((a, b) => a.startBar - b.startBar);
}

export function TimelinePanel({
  currentPlayhead,
  isPlaying,
  onAddClip,
  onMoveClip,
  onPasteClip,
  onPlayPause,
  onRequestClipAction,
  onResizeClip,
  onSelectClip,
  onSeek,
  onSplitClip,
  onStartFromPrompt,
  project,
  selectedClipId,
  toolsRow
}: TimelinePanelProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [moveState, setMoveState] = useState<MoveState | null>(null);
  const [resizeState, setResizeState] = useState<ResizeState | null>(null);

  const zoomLevel = useTimelineStore((state) => state.zoomLevel);
  const setZoomLevel = useTimelineStore((state) => state.setZoomLevel);
  const scrollX = useTimelineStore((state) => state.scrollX);
  const scrollY = useTimelineStore((state) => state.scrollY);
  const viewportWidth = useTimelineStore((state) => state.viewportWidth);
  const viewportHeight = useTimelineStore((state) => state.viewportHeight);
  const openClipEditor = useTimelineStore((state) => state.openClipEditor);
  const setViewport = useTimelineStore((state) => state.setViewport);

  useEffect(() => {
    setZoomLevel(readZoomLevel());
  }, [setZoomLevel]);

  const applyZoom = (nextZoom: number) => {
    const safeZoom = clampZoomLevel(nextZoom);
    setZoomLevel(safeZoom);
    persistZoomLevel(safeZoom);
  };

  const tracks = project?.tracks ?? [];
  const hasTracks = tracks.length > 0;
  const timelineWidth = project ? totalTimelineWidth(project, zoomLevel) : 16 * 112;
  const trackContentHeight = tracks.length * TRACK_ROW_HEIGHT_PX;
  const visibleBars = useMemo(
    () =>
      project
        ? visibleBarRange(scrollX, viewportWidth, project, zoomLevel)
        : { startBar: 1, endBar: 16 },
    [project, scrollX, viewportWidth, zoomLevel]
  );
  const visibleTracks = useMemo(
    () => visibleTrackRange(scrollY, Math.max(0, viewportHeight - RULER_HEIGHT_PX), tracks.length),
    [scrollY, tracks.length, viewportHeight]
  );

  const previewTracks = useMemo(() => {
    if (!hasTracks) {
      return [];
    }

    return tracks.map((track) => {
      let clips = trackClips(track);

      if (resizeState?.trackId === track.id) {
        clips = clips.map((clip) =>
          clip.id === resizeState.clipId
            ? {
                ...clip,
                startBar: resizeState.previewBarStart,
                lengthBars: resizeState.previewBarLength,
                barStart: resizeState.previewBarStart,
                barLength: resizeState.previewBarLength
              }
            : clip
        );
      }

      return {
        ...track,
        midiData: {
          ...(track.midiData ?? {}),
          clips: clips.sort((a, b) => a.startBar - b.startBar)
        }
      };
    });
  }, [hasTracks, moveState, resizeState, tracks]);

  const visibleTrackSlice = useMemo(
    () => previewTracks.slice(visibleTracks.startIndex, visibleTracks.endIndex),
    [previewTracks, visibleTracks.endIndex, visibleTracks.startIndex]
  );

  const draggedClipId =
    moveState?.clipId ??
    resizeState?.clipId ??
    null;

  const ghostClip = useMemo(() => {
    if (!moveState) {
      return null;
    }

    const sourceClip = tracks.flatMap(trackClips).find((clip) => clip.id === moveState.clipId);

    if (!sourceClip) {
      return null;
    }

    return {
      ...sourceClip,
      trackId: moveState.previewTrackId,
      startBar: moveState.previewBarStart,
      lengthBars: moveState.clipLength,
      barStart: moveState.previewBarStart,
      barLength: moveState.clipLength
    };
  }, [moveState, tracks]);

  useEffect(() => {
    const element = scrollRef.current;

    if (!element) {
      return;
    }

    const updateViewportMetrics = () => {
      setViewport({
        scrollX: element.scrollLeft,
        scrollY: element.scrollTop,
        viewportWidth: element.clientWidth,
        viewportHeight: element.clientHeight
      });
    };

    updateViewportMetrics();
    element.addEventListener('scroll', updateViewportMetrics, { passive: true });
    window.addEventListener('resize', updateViewportMetrics);

    return () => {
      element.removeEventListener('scroll', updateViewportMetrics);
      window.removeEventListener('resize', updateViewportMetrics);
    };
  }, [setViewport]);

  useEffect(() => {
    if (!moveState || !project) {
      return;
    }

    const handlePointerMove = (event: PointerEvent) => {
      const barWidth = timelineWidth / Math.max(project.durationBars, 1);
      const rawBar = moveState.startBarStart + (event.clientX - moveState.startPointerX) / Math.max(barWidth, 1);
      const snappedBar = snapBar(project, rawBar, zoomLevel, viewportWidth);
      const previewBarStart = Math.max(moveState.minBarStart, Math.min(moveState.maxBarStart, snappedBar));
      const viewportTop = scrollRef.current?.getBoundingClientRect().top ?? 0;
      const trackIndex = Math.max(
        0,
        Math.min(
          tracks.length - 1,
          Math.floor((event.clientY - viewportTop + scrollY - RULER_HEIGHT_PX) / TRACK_ROW_HEIGHT_PX)
        )
      );

      setMoveState((current) =>
        current
          ? {
              ...current,
              previewBarStart,
              previewTrackId: tracks[trackIndex]?.id ?? current.previewTrackId
            }
          : current
      );
    };

    const handlePointerUp = () => {
      const isNoOpMove =
        moveState.previewBarStart === moveState.startBarStart &&
        moveState.previewTrackId === moveState.trackId;

      if (!isNoOpMove) {
        void onMoveClip(moveState.trackId, moveState.clipId, moveState.previewBarStart, moveState.previewTrackId);
      }
      setMoveState(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp, { once: true });

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [moveState, onMoveClip, project, scrollY, timelineWidth, tracks, viewportWidth, zoomLevel]);

  useEffect(() => {
    if (!resizeState || !project) {
      return;
    }

    const handlePointerMove = (event: PointerEvent) => {
      const barWidth = timelineWidth / Math.max(project.durationBars, 1);
      const rawBarDelta = (event.clientX - resizeState.startPointerX) / Math.max(barWidth, 1);
      const deltaBars = snapBar(project, 1 + rawBarDelta, zoomLevel, viewportWidth) - 1;
      const previewBarStart =
        resizeState.edge === 'start'
          ? Math.max(resizeState.minBarStart, Math.min(resizeState.maxBarStart, resizeState.startBarStart + deltaBars))
          : resizeState.startBarStart;
      const previewBarLength =
        resizeState.edge === 'start'
          ? Math.max(
              1,
              Math.min(
                resizeState.maxBarLength,
                resizeState.startBarLength + (resizeState.startBarStart - previewBarStart)
              )
            )
          : Math.min(resizeState.maxBarLength, Math.max(1, resizeState.startBarLength + deltaBars));

      setResizeState((current) =>
        current
          ? {
              ...current,
              previewBarStart,
              previewBarLength
            }
          : current
      );
    };

    const handlePointerUp = () => {
      void onResizeClip(
        resizeState.trackId,
        resizeState.clipId,
        resizeState.previewBarStart,
        resizeState.previewBarLength
      );
      setResizeState(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp, { once: true });

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [onResizeClip, project, resizeState, timelineWidth, viewportWidth, zoomLevel]);

  useEffect(() => {
    const dismissMenu = () => setContextMenu(null);

    window.addEventListener('click', dismissMenu);
    return () => {
      window.removeEventListener('click', dismissMenu);
    };
  }, []);

  return (
    <div className="flex h-full min-h-0 flex-col bg-[linear-gradient(180deg,#212429,#141518)]">
      <div className="flex items-center justify-between border-b border-white/6 px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.28em] text-muted-foreground">
            <Grid2X2 className="size-3 text-foreground/45" />
            Arrangement
            {toolsRow ? (
              <>
                <div className="mx-1 h-3 w-px bg-white/8" />
                {toolsRow}
              </>
            ) : null}
          </div>
          <h2 className="mt-1 font-display text-[1.05rem] font-medium text-foreground">
            {project?.name ?? 'Timeline'}
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <ZoomController
            onZoomIn={() => applyZoom(zoomLevel + 0.25)}
            onZoomOut={() => applyZoom(zoomLevel - 0.25)}
            zoomLabel={`${zoomLevel.toFixed(2)}x`}
          />
          <div className="flex h-8 items-center rounded-[6px] border border-white/8 bg-black/18 px-3 text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            {project ? `${project.bpm} BPM` : 'No Project'}
          </div>
          <Button
            variant={isPlaying ? 'default' : 'secondary'}
            size="sm"
            className="h-8 rounded-[6px] px-3 text-[10px] uppercase tracking-[0.18em]"
            onClick={onPlayPause}
            disabled={!project}
          >
            {isPlaying ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
            {isPlaying ? 'Pause' : 'Play'}
          </Button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex min-h-0 flex-1">
          <div
            className="flex shrink-0 flex-col border-r border-white/6 bg-[linear-gradient(180deg,#31353a,#21242a)]"
            style={{ width: TRACK_HEADER_WIDTH }}
          >
            <div
              className="flex items-center border-b border-white/6 px-3 text-[10px] uppercase tracking-[0.24em] text-muted-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
              style={{ height: RULER_HEIGHT_PX }}
            >
              Track Headers
            </div>
            {hasTracks ? (
              <div className="relative flex-1 overflow-hidden">
                <div className="relative" style={{ height: trackContentHeight }}>
                  <TrackHeadersLayer
                    tracks={visibleTrackSlice}
                    startIndex={visibleTracks.startIndex}
                    scrollY={scrollY}
                  />
                </div>
              </div>
            ) : (
              <div className="flex flex-1 items-center justify-center p-4 text-center text-xs leading-5 text-muted-foreground">
                Tracks will appear here once a project is created.
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1 bg-[linear-gradient(180deg,#1e2124,#101114)]">
            <div
              ref={scrollRef}
              className="timeline-grid h-full overflow-auto"
              onWheel={(event) => {
                if (!event.ctrlKey && !event.metaKey) {
                  return;
                }

                event.preventDefault();
                applyZoom(zoomLevel + (event.deltaY < 0 ? 0.25 : -0.25));
              }}
            >
              <div
                className="relative"
                style={{ width: timelineWidth, height: RULER_HEIGHT_PX + trackContentHeight }}
                onPointerDown={(event) => {
                  if (!(event.target instanceof HTMLElement) || event.target.closest('[data-clip-block="true"]')) {
                    return;
                  }

                  const bounds = event.currentTarget.getBoundingClientRect();
                  const rawBar = xToBarPosition(event.clientX - bounds.left, zoomLevel);
                  const nextBar = project ? snapBar(project, rawBar, zoomLevel, viewportWidth) : Math.max(1, rawBar);
                  onSelectClip(null);
                  onSeek(Math.max(0, nextBar - 1));
                }}
              >
                {project ? (
                  <>
                    <TimelineGrid project={project} viewportWidth={viewportWidth} zoomLevel={zoomLevel} />
                    <TimeRuler
                      project={project}
                      visibleBars={visibleBars}
                      zoomLevel={zoomLevel}
                      onSeek={onSeek}
                    />
                    <div
                      className="absolute left-0 right-0"
                      style={{ top: RULER_HEIGHT_PX, height: trackContentHeight }}
                    >
                      <TimelineClipsLayer
                        activeClipId={draggedClipId}
                        ghostClip={ghostClip}
                        ghostTrackId={moveState?.previewTrackId ?? null}
                        selectedClipId={selectedClipId}
                        projectDurationBars={project.durationBars}
                        tracks={visibleTrackSlice}
                        startIndex={visibleTracks.startIndex}
                        visibleBars={visibleBars}
                        zoomLevel={zoomLevel}
                        onAddClip={onAddClip}
                        onClipDoubleClick={(trackId, clipId) => {
                          onSelectClip(clipId, trackId);
                          openClipEditor(clipId, trackId);
                        }}
                        onClipSelect={onSelectClip}
                        onContextMenu={(menuEvent, trackId, clipId, barStart) => {
                          menuEvent.preventDefault();
                          menuEvent.stopPropagation();
                          setContextMenu({
                            trackId,
                            x: menuEvent.clientX,
                            y: menuEvent.clientY,
                            ...(clipId ? { clipId } : {}),
                            ...(typeof barStart === 'number' ? { barStart } : {})
                          });
                        }}
                        onMoveClipStart={(pointerEvent, trackId, clip, clips) => {
                          if (pointerEvent.button !== 0) {
                            return;
                          }

                          if (pointerEvent.target instanceof HTMLElement && pointerEvent.target.closest('button')) {
                            return;
                          }

                          onSelectClip(clip.id, trackId);
                          setContextMenu(null);

                          const clipIndex = clips.findIndex((entry) => entry.id === clip.id);
                          const previousClip = clipIndex > 0 ? clips[clipIndex - 1] : undefined;
                          const nextClip = clipIndex >= 0 ? clips[clipIndex + 1] : undefined;

                          setMoveState({
                            clipId: clip.id,
                            clipLength: clip.lengthBars,
                            maxBarStart: Math.max(
                              previousClip ? previousClip.startBar + previousClip.lengthBars : 1,
                              (nextClip ? nextClip.startBar : (project?.durationBars ?? clip.startBar) + 1) - clip.lengthBars
                            ),
                            minBarStart: previousClip ? previousClip.startBar + previousClip.lengthBars : 1,
                            previewBarStart: clip.startBar,
                            previewTrackId: trackId,
                            startBarStart: clip.startBar,
                            startPointerX: pointerEvent.clientX,
                            trackId
                          });
                        }}
                        onResizeClipStart={(edge, pointerEvent, trackId, clip, clips) => {
                          pointerEvent.preventDefault();
                          pointerEvent.stopPropagation();
                          onSelectClip(clip.id, trackId);
                          setContextMenu(null);

                          const clipIndex = clips.findIndex((entry) => entry.id === clip.id);
                          const previousClip = clipIndex > 0 ? clips[clipIndex - 1] : undefined;
                          const nextClip = clipIndex >= 0 ? clips[clipIndex + 1] : undefined;
                          const minBarStart = previousClip ? previousClip.startBar + previousClip.lengthBars : 1;
                          const maxBarStart = nextClip
                            ? Math.max(minBarStart, nextClip.startBar - 1)
                            : project?.durationBars ?? clip.startBar;
                          const maxBarLength = edge === 'start'
                            ? clip.startBar + clip.lengthBars - minBarStart
                            : (nextClip ? nextClip.startBar : (project?.durationBars ?? clip.startBar) + 1) - clip.startBar;

                          setResizeState({
                            edge,
                            clipId: clip.id,
                            maxBarLength: Math.max(1, maxBarLength),
                            maxBarStart,
                            minBarStart,
                            previewBarLength: clip.lengthBars,
                            previewBarStart: clip.startBar,
                            startBarLength: clip.lengthBars,
                            startBarStart: clip.startBar,
                            startPointerX: pointerEvent.clientX,
                            trackId
                          });
                        }}
                      />
                    </div>
                    <TimelinePlayhead
                      playheadBars={currentPlayhead}
                      project={project}
                      zoomLevel={zoomLevel}
                      isPlaying={isPlaying}
                    />
                  </>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      </div>

      {contextMenu ? (
        <div
          className="fixed z-50 min-w-[180px] rounded-lg border border-white/8 bg-[#111317]/96 p-1 shadow-[0_14px_32px_rgba(0,0,0,0.42)] backdrop-blur"
          style={{ left: contextMenu.x, top: contextMenu.y }}
        >
          {contextMenu.clipId ? (
            <>
              {[
                { label: 'Copy', action: 'copy' as const },
                { label: 'Cut', action: 'cut' as const },
                { label: 'Duplicate', action: 'duplicate' as const },
                { label: 'Split', action: 'split' as const },
                { label: 'Delete', action: 'delete' as const }
              ].map((item) => (
                <button
                  key={item.label}
                  type="button"
                  className="flex w-full items-center rounded-md px-3 py-2 text-left text-sm text-foreground transition hover:bg-white/[0.06]"
                  onClick={() => {
                    if (!contextMenu.clipId) {
                      return;
                    }

                    if (item.action === 'split') {
                      void onSplitClip(contextMenu.trackId, contextMenu.clipId, contextMenu.barStart);
                    } else {
                      void onRequestClipAction(item.action, contextMenu.trackId, contextMenu.clipId);
                    }
                    setContextMenu(null);
                  }}
                >
                  {item.label}
                </button>
              ))}
            </>
          ) : (
            <>
              <button
                type="button"
                className="flex w-full items-center rounded-md px-3 py-2 text-left text-sm text-foreground transition hover:bg-white/[0.06]"
                onClick={() => {
                  if (typeof contextMenu.barStart === 'number') {
                    void onAddClip(contextMenu.trackId, contextMenu.barStart);
                  }
                  setContextMenu(null);
                }}
              >
                Add Clip
              </button>
              <button
                type="button"
                className="flex w-full items-center rounded-md px-3 py-2 text-left text-sm text-foreground transition hover:bg-white/[0.06]"
                onClick={() => {
                  if (typeof contextMenu.barStart === 'number') {
                    void onPasteClip(contextMenu.trackId, contextMenu.barStart);
                  }
                  setContextMenu(null);
                }}
              >
                Paste Clip
              </button>
            </>
          )}
        </div>
      ) : null}

      {!project ? (
        <div className="border-t border-white/6 px-4 py-3 text-sm text-muted-foreground">
          No project loaded yet. Start with a prompt to generate a song structure and clips.
          <button
            type="button"
            className="ml-2 text-foreground underline decoration-white/30 underline-offset-4"
            onClick={onStartFromPrompt}
          >
            Open prompt
          </button>
        </div>
      ) : null}
    </div>
  );
}
