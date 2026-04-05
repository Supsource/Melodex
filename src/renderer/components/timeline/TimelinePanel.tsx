import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Grid2X2, Pause, Play, Waves } from 'lucide-react';

import type { MidiClip, MusicProject, Track } from '@common/types';
import { Button } from '@/components/ui/button';
import { audioEngine } from '@/services/audioEngine';
import { TimeRuler } from './TimeRuler';
import { TimelineGrid } from './TimelineGrid';
import { TimelinePlayhead } from './TimelinePlayhead';
import { TrackLane } from './TrackLane';
import { ZoomController } from './ZoomController';
import {
  LANE_INSET_PX,
  RULER_HEIGHT_PX,
  snapBar,
  TIMELINE_BASE_PIXELS_PER_BAR,
  TIMELINE_MAX_ZOOM,
  TIMELINE_MIN_ZOOM,
  TRACK_HEADER_WIDTH,
  TRACK_ROW_HEIGHT_PX,
  visibleBarRange,
  xToBarPosition,
  totalTimelineWidth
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
  laneWidth: number;
  maxBarLength: number;
  maxBarStart: number;
  minBarStart: number;
  previewBarLength: number;
  previewBarStart: number;
  startBarLength: number;
  startBarStart: number;
  startX: number;
  trackId: string;
}

interface MoveState {
  clipId: string;
  clipLength: number;
  laneWidth: number;
  maxBarStart: number;
  minBarStart: number;
  previewBarStart: number;
  previewTrackId: string;
  startBarStart: number;
  startX: number;
  trackId: string;
  startY: number;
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
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [moveState, setMoveState] = useState<MoveState | null>(null);
  const [resizeState, setResizeState] = useState<ResizeState | null>(null);
  const [scrollLeft, setScrollLeft] = useState(0);
  const [viewportWidth, setViewportWidth] = useState(0);
  const [smoothPlayhead, setSmoothPlayhead] = useState(currentPlayhead);
  const [zoomLevel, setZoomLevel] = useState(() => readZoomLevel());
  const gridScrollRef = useRef<HTMLDivElement | null>(null);
  const trackListRef = useRef<HTMLDivElement | null>(null);
  const isSyncingScrollRef = useRef(false);

  const tracks = project?.tracks ?? [];
  const hasTracks = tracks.length > 0;
  const timelineWidth = project ? totalTimelineWidth(project, zoomLevel) : TIMELINE_BASE_PIXELS_PER_BAR * 16;
  const visibleBars = useMemo(
    () =>
      project
        ? visibleBarRange(scrollLeft, viewportWidth, project, zoomLevel)
        : { startBar: 1, endBar: 16 },
    [project, scrollLeft, viewportWidth, zoomLevel]
  );

  useEffect(() => {
    setSmoothPlayhead(currentPlayhead);
  }, [currentPlayhead, isPlaying]);

  useEffect(() => {
    if (!project || !isPlaying) {
      return;
    }

    let frameId = 0;

    const tick = () => {
      setSmoothPlayhead(audioEngine.getPlayheadBars());
      frameId = window.requestAnimationFrame(tick);
    };

    frameId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(frameId);
    };
  }, [isPlaying, project]);

  useEffect(() => {
    const gridElement = gridScrollRef.current;

    if (!gridElement) {
      return;
    }

    const updateViewport = () => {
      setScrollLeft(gridElement.scrollLeft);
      setViewportWidth(gridElement.clientWidth);
    };

    updateViewport();
    window.addEventListener('resize', updateViewport);

    return () => {
      window.removeEventListener('resize', updateViewport);
    };
  }, []);

  useEffect(() => {
    const gridElement = gridScrollRef.current;
    const trackListElement = trackListRef.current;

    if (!gridElement || !trackListElement) {
      return;
    }

    const syncTrackScroll = () => {
      setScrollLeft(gridElement.scrollLeft);
      setViewportWidth(gridElement.clientWidth);

      if (isSyncingScrollRef.current) {
        isSyncingScrollRef.current = false;
        return;
      }

      isSyncingScrollRef.current = true;
      trackListElement.scrollTop = gridElement.scrollTop;
    };

    const syncGridScroll = () => {
      if (isSyncingScrollRef.current) {
        isSyncingScrollRef.current = false;
        return;
      }

      isSyncingScrollRef.current = true;
      gridElement.scrollTop = trackListElement.scrollTop;
    };

    gridElement.addEventListener('scroll', syncTrackScroll);
    trackListElement.addEventListener('scroll', syncGridScroll);

    return () => {
      gridElement.removeEventListener('scroll', syncTrackScroll);
      trackListElement.removeEventListener('scroll', syncGridScroll);
    };
  }, []);

  useEffect(() => {
    if (!resizeState) {
      return;
    }

    const handleMouseMove = (event: MouseEvent) => {
      const laneBarWidth = resizeState.laneWidth / Math.max(project?.durationBars ?? 16, 1);
      const rawBarDelta = (event.clientX - resizeState.startX) / Math.max(laneBarWidth, 1);
      const deltaBars = project
        ? snapBar(project, 1 + rawBarDelta, zoomLevel, viewportWidth) - 1
        : Math.round(rawBarDelta);
      const nextBarStart =
        resizeState.edge === 'start'
          ? Math.max(
              resizeState.minBarStart,
              Math.min(resizeState.maxBarStart, resizeState.startBarStart + deltaBars)
            )
          : resizeState.startBarStart;
      const nextBarLength =
        resizeState.edge === 'start'
          ? Math.max(
              1,
              Math.min(
                resizeState.maxBarLength,
                resizeState.startBarLength + (resizeState.startBarStart - nextBarStart)
              )
            )
          : Math.min(resizeState.maxBarLength, Math.max(1, resizeState.startBarLength + deltaBars));

      setResizeState((currentState) =>
        currentState
          ? {
              ...currentState,
              previewBarLength: nextBarLength,
              previewBarStart: nextBarStart
            }
          : currentState
      );
    };

    const handleMouseUp = () => {
      void onResizeClip(
        resizeState.trackId,
        resizeState.clipId,
        resizeState.previewBarStart,
        resizeState.previewBarLength
      );
      setResizeState(null);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [onResizeClip, project, resizeState, viewportWidth, zoomLevel]);

  useEffect(() => {
    if (!moveState) {
      return;
    }

    const handleMouseMove = (event: MouseEvent) => {
      const laneBarWidth = moveState.laneWidth / Math.max(project?.durationBars ?? 16, 1);
      const rawBar = moveState.startBarStart + (event.clientX - moveState.startX) / Math.max(laneBarWidth, 1);
      const snappedBar = project ? snapBar(project, rawBar, zoomLevel, viewportWidth) : Math.round(rawBar);
      const nextBarStart = Math.max(
        moveState.minBarStart,
        Math.min(moveState.maxBarStart, snappedBar)
      );
      const trackIndex = Math.max(
        0,
        Math.min(
          tracks.length - 1,
          Math.floor((event.clientY - (gridScrollRef.current?.getBoundingClientRect().top ?? 0) - RULER_HEIGHT_PX) / TRACK_ROW_HEIGHT_PX)
        )
      );
      const previewTrackId = tracks[trackIndex]?.id ?? moveState.previewTrackId;

      setMoveState((currentState) =>
        currentState
          ? {
              ...currentState,
              previewBarStart: nextBarStart,
              previewTrackId
            }
          : currentState
      );
    };

    const handleMouseUp = () => {
      void onMoveClip(moveState.trackId, moveState.clipId, moveState.previewBarStart, moveState.previewTrackId);
      setMoveState(null);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [moveState, onMoveClip, project, tracks, viewportWidth, zoomLevel]);

  useEffect(() => {
    const dismissMenu = () => setContextMenu(null);
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setContextMenu(null);
      }
    };

    window.addEventListener('click', dismissMenu);
    window.addEventListener('keydown', handleEscape);

    return () => {
      window.removeEventListener('click', dismissMenu);
      window.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const applyZoom = (nextZoom: number) => {
    const safeZoom = clampZoomLevel(nextZoom);
    setZoomLevel(safeZoom);
    persistZoomLevel(safeZoom);
  };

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
            <div ref={trackListRef} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
              {tracks.map((track) => (
                <div
                  key={track.id}
                  className="flex items-center justify-between border-b border-white/6 bg-[linear-gradient(180deg,rgba(255,255,255,0.02),transparent)] px-3"
                  style={{ height: TRACK_ROW_HEIGHT_PX }}
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-foreground">{track.name}</div>
                    <div className="mt-1 text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                      {track.type}
                    </div>
                  </div>
                  <div className="flex gap-1">
                    <div className="rounded-sm border border-white/8 bg-black/18 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                      M
                    </div>
                    <div className="rounded-sm border border-white/8 bg-black/18 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                      S
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-center p-4 text-center text-xs leading-5 text-muted-foreground">
              Tracks will appear here once a project is created.
            </div>
          )}
        </div>

        <div
          ref={gridScrollRef}
          className="timeline-grid min-h-0 flex-1 overflow-auto bg-[linear-gradient(180deg,#1e2124,#101114)]"
          onWheel={(event) => {
            if (!event.ctrlKey && !event.metaKey) {
              return;
            }

            event.preventDefault();
            applyZoom(zoomLevel + (event.deltaY < 0 ? 0.25 : -0.25));
          }}
        >
          <div
            className="relative min-h-full"
            style={{ width: `${timelineWidth + LANE_INSET_PX * 2}px` }}
            onMouseDown={(event) => {
              if (!(event.target instanceof HTMLElement) || event.target.closest('[data-clip-block="true"]')) {
                return;
              }

              const bounds = event.currentTarget.getBoundingClientRect();
              const rawBar = xToBarPosition(event.clientX - bounds.left - LANE_INSET_PX, zoomLevel);
              const nextBar = project ? snapBar(project, rawBar, zoomLevel, viewportWidth) : Math.max(1, rawBar);
              onSelectClip(null);
              onSeek(Math.max(0, nextBar - 1));
            }}
          >
            {project ? (
              <TimelineGrid
                project={project}
                viewportWidth={viewportWidth}
                zoomLevel={zoomLevel}
              />
            ) : null}
            {project ? (
              <TimelinePlayhead playheadBars={smoothPlayhead} project={project} zoomLevel={zoomLevel} />
            ) : null}

            {project ? (
              <TimeRuler
                project={project}
                visibleBars={visibleBars}
                zoomLevel={zoomLevel}
                onSeek={onSeek}
              />
            ) : (
              <div style={{ height: RULER_HEIGHT_PX }} />
            )}

            {hasTracks ? (
              <div className="relative">
                {tracks.map((track) => {
                  const clips = trackClips(track)
                    .filter((clip) => !(moveState && moveState.trackId === track.id && moveState.clipId === clip.id && moveState.previewTrackId !== track.id))
                    .map((clip) => {
                      if (moveState?.clipId === clip.id && moveState.previewTrackId === track.id) {
                        return {
                          ...clip,
                          startBar: moveState.previewBarStart,
                          lengthBars: moveState.clipLength,
                          barStart: moveState.previewBarStart,
                          barLength: moveState.clipLength,
                          trackId: track.id
                        };
                      }

                      if (resizeState?.trackId === track.id && resizeState.clipId === clip.id) {
                        return {
                          ...clip,
                          startBar: resizeState.previewBarStart,
                          lengthBars: resizeState.previewBarLength,
                          barStart: resizeState.previewBarStart,
                          barLength: resizeState.previewBarLength
                        };
                      }

                      return clip;
                    });

                  const movingClipSource = moveState
                    ? tracks
                        .flatMap((candidateTrack) => trackClips(candidateTrack))
                        .find((clip) => clip.id === moveState.clipId)
                    : undefined;
                  const renderedClips =
                    moveState?.previewTrackId === track.id && movingClipSource && !clips.some((clip) => clip.id === movingClipSource.id)
                      ? [...clips, {
                          ...movingClipSource,
                          trackId: track.id,
                          startBar: moveState.previewBarStart,
                          lengthBars: moveState.clipLength,
                          barStart: moveState.previewBarStart,
                          barLength: moveState.clipLength
                        }].sort((a, b) => a.startBar - b.startBar)
                      : clips;

                  return (
                    <TrackLane
                      key={track.id}
                      activeClipId={
                        moveState?.previewTrackId === track.id
                          ? moveState.clipId
                          : resizeState?.trackId === track.id
                            ? resizeState.clipId
                            : null
                      }
                      selectedClipId={selectedClipId}
                      clips={renderedClips}
                      onAddClip={onAddClip}
                      onClipSelect={onSelectClip}
                      onContextMenu={(event, clipId, barStart) => {
                        event.preventDefault();
                        event.stopPropagation();
                        setContextMenu({
                          trackId: track.id,
                          x: event.clientX,
                          y: event.clientY,
                          ...(clipId ? { clipId } : {}),
                          ...(typeof barStart === 'number' ? { barStart } : {})
                        });
                      }}
                      onMoveClipStart={(event, clip, laneClips) => {
                        if (event.button !== 0) {
                          return;
                        }

                        if (event.target instanceof HTMLElement && event.target.closest('button')) {
                          return;
                        }

                        onSelectClip(clip.id, track.id);
                        event.preventDefault();
                        setContextMenu(null);

                        const lane = event.currentTarget.closest('[data-track-lane]');

                        if (!(lane instanceof HTMLElement)) {
                          return;
                        }

                        const clipIndex = laneClips.findIndex((entry) => entry.id === clip.id);
                        const previousClip = clipIndex > 0 ? laneClips[clipIndex - 1] : undefined;
                        const nextClip = clipIndex >= 0 ? laneClips[clipIndex + 1] : undefined;

                        setMoveState({
                          clipId: clip.id,
                          clipLength: clip.lengthBars,
                          laneWidth: lane.getBoundingClientRect().width - LANE_INSET_PX * 2,
                          maxBarStart: Math.max(
                            previousClip ? previousClip.startBar + previousClip.lengthBars : 1,
                            (nextClip ? nextClip.startBar : (project?.durationBars ?? clip.startBar) + 1) - clip.lengthBars
                          ),
                          minBarStart: previousClip ? previousClip.startBar + previousClip.lengthBars : 1,
                          previewBarStart: clip.startBar,
                          previewTrackId: track.id,
                          startBarStart: clip.startBar,
                          startX: event.clientX,
                          startY: event.clientY,
                          trackId: track.id
                        });
                      }}
                      onResizeClipStart={(edge, event, clip, laneClips) => {
                        event.preventDefault();
                        event.stopPropagation();

                        const lane = event.currentTarget.closest('[data-track-lane]');

                        if (!(lane instanceof HTMLElement)) {
                          return;
                        }

                        const clipIndex = laneClips.findIndex((entry) => entry.id === clip.id);
                        const previousClip = clipIndex > 0 ? laneClips[clipIndex - 1] : undefined;
                        const nextClip = clipIndex >= 0 ? laneClips[clipIndex + 1] : undefined;
                        onSelectClip(clip.id, track.id);
                        const maxBarLength = nextClip
                          ? Math.max(1, nextClip.startBar - clip.startBar)
                          : Math.max(1, (project?.durationBars ?? clip.startBar) - clip.startBar + 1);

                        setResizeState({
                          edge,
                          clipId: clip.id,
                          laneWidth: lane.getBoundingClientRect().width - LANE_INSET_PX * 2,
                          maxBarLength,
                          maxBarStart: clip.startBar + clip.lengthBars - 1,
                          minBarStart: previousClip ? previousClip.startBar + previousClip.lengthBars : 1,
                          previewBarLength: clip.lengthBars,
                          previewBarStart: clip.startBar,
                          startBarLength: clip.lengthBars,
                          startBarStart: clip.startBar,
                          startX: event.clientX,
                          trackId: track.id
                        });
                      }}
                      projectDurationBars={project?.durationBars ?? 16}
                      track={track}
                      zoomLevel={zoomLevel}
                    />
                  );
                })}
              </div>
            ) : (
              <div className="flex h-[calc(100%-44px)] items-center justify-center p-10">
                <div className="rounded-xl border border-white/8 bg-[linear-gradient(180deg,#1d1f22,#151619)] px-8 py-7 text-center shadow-[0_12px_30px_rgba(0,0,0,0.24)]">
                  <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-xl border border-white/8 bg-white/[0.03]">
                    <Waves className="size-5 text-foreground/68" />
                  </div>
                  <div className="text-[10px] uppercase tracking-[0.28em] text-muted-foreground">
                    Arrangement Engine
                  </div>
                  <h3 className="mt-3 font-display text-2xl font-medium text-foreground">
                    Start with a prompt
                  </h3>
                  <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-muted-foreground">
                    Use the AI dock below to generate tracks, arrange sections, and build the first playable loop directly into the timeline.
                  </p>
                  <Button
                    className="mt-5 rounded-md px-5"
                    onClick={onStartFromPrompt}
                  >
                    Open Prompt in Dock
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {contextMenu ? (
        <div
          className="fixed z-40 min-w-[10rem] rounded-md border border-white/10 bg-[#17191d] p-1 shadow-[0_12px_30px_rgba(0,0,0,0.38)]"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={(event) => event.stopPropagation()}
        >
          {contextMenu.clipId ? (
            <>
              {(['copy', 'cut', 'duplicate', 'delete'] as const).map((action) => (
                <button
                  key={action}
                  type="button"
                  className="block w-full rounded-sm px-3 py-2 text-left text-xs uppercase tracking-[0.14em] text-foreground/84 transition hover:bg-white/[0.06]"
                  onClick={() => void onRequestClipAction(action, contextMenu.trackId, contextMenu.clipId ?? '')}
                >
                  {action}
                </button>
              ))}
              <button
                type="button"
                className="block w-full rounded-sm px-3 py-2 text-left text-xs uppercase tracking-[0.14em] text-foreground/84 transition hover:bg-white/[0.06]"
                onClick={() => void onSplitClip(contextMenu.trackId, contextMenu.clipId ?? '', contextMenu.barStart)}
              >
                split
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="block w-full rounded-sm px-3 py-2 text-left text-xs uppercase tracking-[0.14em] text-foreground/84 transition hover:bg-white/[0.06]"
                onClick={() => void onAddClip(contextMenu.trackId, contextMenu.barStart ?? 1)}
              >
                Add Clip
              </button>
              <button
                type="button"
                className="block w-full rounded-sm px-3 py-2 text-left text-xs uppercase tracking-[0.14em] text-foreground/84 transition hover:bg-white/[0.06]"
                onClick={() => void onPasteClip(contextMenu.trackId, contextMenu.barStart ?? 1)}
              >
                Paste
              </button>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
