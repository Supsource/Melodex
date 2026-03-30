import { useEffect, useState } from 'react';
import { Grid2X2, Pause, Play, Waves } from 'lucide-react';

import type { MidiClip, MusicProject, Track } from '@common/types';
import { Button } from '@/components/ui/button';

interface TimelinePanelProps {
  currentPlayhead: number;
  isPlaying: boolean;
  onAddClip: (trackId: string, barStart: number) => Promise<void>;
  onMoveClip: (trackId: string, clipId: string, barStart: number) => Promise<void>;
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
  onSeek: (bar: number) => void;
  onStartFromPrompt: () => void;
  project: MusicProject | null;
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
  startBarStart: number;
  startX: number;
  trackId: string;
}

interface ContextMenuState {
  clipId?: string;
  trackId: string;
  x: number;
  y: number;
  barStart?: number;
}

const TRACK_HEADER_WIDTH = 170;
const DEFAULT_BAR_WIDTH_PX = 92;
const MIN_BAR_WIDTH_PX = 48;
const MAX_BAR_WIDTH_PX = 160;
const BAR_WIDTH_STEP_PX = 16;
const TIMELINE_ZOOM_STORAGE_KEY = 'ai-music-os.timeline-bar-width.v1';

function clampBarWidth(value: number): number {
  return Math.max(MIN_BAR_WIDTH_PX, Math.min(MAX_BAR_WIDTH_PX, value));
}

function readBarWidth(): number {
  if (typeof window === 'undefined') {
    return DEFAULT_BAR_WIDTH_PX;
  }

  try {
    const value = window.localStorage.getItem(TIMELINE_ZOOM_STORAGE_KEY);

    if (!value) {
      return DEFAULT_BAR_WIDTH_PX;
    }

    const parsed = Number(value);
    return Number.isFinite(parsed) ? clampBarWidth(parsed) : DEFAULT_BAR_WIDTH_PX;
  } catch {
    return DEFAULT_BAR_WIDTH_PX;
  }
}

function persistBarWidth(value: number): void {
  try {
    window.localStorage.setItem(TIMELINE_ZOOM_STORAGE_KEY, String(value));
  } catch {
    // Timeline zoom persistence is best-effort only.
  }
}

function buildBars(durationBars: number): string[] {
  const totalBars = Math.max(8, Math.min(durationBars, 64));
  return Array.from({ length: totalBars }, (_, index) => String(index + 1).padStart(2, '0'));
}

function laneAccent(index: number): string {
  const green = 124 + (index % 4) * 18;
  return `linear-gradient(180deg, rgba(${green},${Math.min(green + 24, 220)},86,0.95), rgba(${green - 18},${Math.min(green + 6, 200)},68,0.95))`;
}

function trackClips(track: Track): MidiClip[] {
  return [...(track.midiData?.clips ?? [])].sort((a, b) => a.barStart - b.barStart);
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
  onSeek,
  onStartFromPrompt,
  project
}: TimelinePanelProps) {
  const [barWidth, setBarWidth] = useState(() => readBarWidth());
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [moveState, setMoveState] = useState<MoveState | null>(null);
  const [resizeState, setResizeState] = useState<ResizeState | null>(null);
  const bars = buildBars(project?.durationBars ?? 16);
  const tracks = project?.tracks ?? [];
  const hasTracks = tracks.length > 0;
  const timelineWidth = bars.length * barWidth;
  const playheadPercent = Math.max(
    0,
    Math.min(100, (currentPlayhead / Math.max(project?.durationBars ?? 16, 1)) * 100)
  );

  useEffect(() => {
    if (!resizeState) {
      return;
    }

    const handleMouseMove = (event: MouseEvent) => {
      const barWidth = resizeState.laneWidth / Math.max(bars.length, 1);
      const deltaBars = Math.round((event.clientX - resizeState.startX) / Math.max(barWidth, 1));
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
          : Math.min(
              resizeState.maxBarLength,
              Math.max(1, resizeState.startBarLength + deltaBars)
            );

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
  }, [bars.length, onResizeClip, resizeState]);

  useEffect(() => {
    if (!moveState) {
      return;
    }

    const handleMouseMove = (event: MouseEvent) => {
      const barWidth = moveState.laneWidth / Math.max(bars.length, 1);
      const deltaBars = Math.round((event.clientX - moveState.startX) / Math.max(barWidth, 1));
      const nextBarStart = Math.max(
        moveState.minBarStart,
        Math.min(moveState.maxBarStart, moveState.startBarStart + deltaBars)
      );

      setMoveState((currentState) =>
        currentState
          ? {
              ...currentState,
              previewBarStart: nextBarStart
            }
          : currentState
      );
    };

    const handleMouseUp = () => {
      void onMoveClip(moveState.trackId, moveState.clipId, moveState.previewBarStart);
      setMoveState(null);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [bars.length, moveState, onMoveClip]);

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

  return (
    <div className="flex h-full min-h-0 flex-col bg-[linear-gradient(180deg,#212429,#141518)]">
      <div className="flex items-center justify-between border-b border-white/6 px-4 py-3">
        <div>
          <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.28em] text-muted-foreground">
            <Grid2X2 className="size-3 text-foreground/45" />
            Arrangement
          </div>
          <h2 className="mt-1 font-display text-[1.05rem] font-medium text-foreground">
            {project?.name ?? 'Timeline'}
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <div className="rounded-md border border-white/8 bg-black/18 px-2.5 py-1 text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            {project ? `${project.bpm} BPM` : 'No Project'}
          </div>
          <Button
            variant={isPlaying ? 'default' : 'secondary'}
            size="sm"
            className="rounded-md px-3"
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
          <div className="flex h-12 items-center border-b border-white/6 px-3 text-[10px] uppercase tracking-[0.24em] text-muted-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
            Track Headers
          </div>

          {hasTracks ? (
            <div className="min-h-0 flex-1 overflow-auto">
              {tracks.map((track) => (
                <div
                  key={track.id}
                  className="flex h-[72px] items-center justify-between border-b border-white/6 bg-[linear-gradient(180deg,rgba(255,255,255,0.02),transparent)] px-3"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-foreground">{track.name}</div>
                    <div className="mt-1 text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                      {track.type}
                    </div>
                  </div>
                  <div className="flex gap-1">
                    <div className="rounded-sm border border-white/8 bg-black/18 px-1.5 py-0.5 text-[10px] text-muted-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]">
                      M
                    </div>
                    <div className="rounded-sm border border-white/8 bg-black/18 px-1.5 py-0.5 text-[10px] text-muted-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]">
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
          className="timeline-grid min-h-0 flex-1 overflow-auto bg-[linear-gradient(180deg,#1e2124,#101114)]"
          onWheel={(event) => {
            if (!event.ctrlKey && !event.metaKey) {
              return;
            }

            event.preventDefault();

            const next = clampBarWidth(
              barWidth + (event.deltaY < 0 ? BAR_WIDTH_STEP_PX : -BAR_WIDTH_STEP_PX)
            );

            if (next === barWidth) {
              return;
            }

            setBarWidth(next);
            persistBarWidth(next);
          }}
        >
          <div className="relative min-h-full" style={{ width: `${timelineWidth}px` }}>
            {project ? (
              <div
                className="pointer-events-none absolute inset-y-0 z-20 w-px bg-[linear-gradient(180deg,rgba(127,224,125,0),rgba(127,224,125,0.95),rgba(127,224,125,0))] shadow-[0_0_12px_rgba(127,224,125,0.42)]"
                style={{ left: `${playheadPercent}%` }}
              />
            ) : null}

            <div className="sticky top-0 z-10 flex h-12 items-center border-b border-white/6 bg-[linear-gradient(180deg,#1e2124,#16181b)] px-3">
              <div
                className="grid gap-0 text-[10px] uppercase tracking-[0.22em] text-muted-foreground"
                style={{ gridTemplateColumns: `repeat(${bars.length}, ${barWidth}px)` }}
              >
                {bars.map((bar, index) => (
                  <button
                    key={bar}
                    type="button"
                    onClick={() => onSeek(index)}
                    className="border-none bg-transparent p-0 text-left text-[10px] uppercase tracking-[0.22em] text-muted-foreground"
                  >
                    {bar}
                  </button>
                ))}
              </div>
            </div>

            {hasTracks ? (
              <div className="min-h-0">
              {tracks.map((track, index) => {
                const clips = trackClips(track);

                return (
                  <div
                    key={track.id}
                    className="relative h-[72px] border-b border-white/6 bg-[linear-gradient(180deg,rgba(255,255,255,0.015),transparent)] px-3 py-2"
                  >
                    <div
                      className="grid h-full gap-1.5"
                      style={{ gridTemplateColumns: `repeat(${bars.length}, ${barWidth}px)` }}
                    >
                      {bars.map((bar, barIndex) => {
                        const barStart = barIndex + 1;
                        const occupied = clips.some(
                          (clip) => barStart >= clip.barStart && barStart < clip.barStart + clip.barLength
                        );

                        return (
                          <button
                            key={`${track.id}-${bar}`}
                            type="button"
                            disabled={occupied}
                            onClick={() => void onAddClip(track.id, barStart)}
                            onContextMenu={(event) => {
                              event.preventDefault();
                              setContextMenu({
                                barStart,
                                trackId: track.id,
                                x: event.clientX,
                                y: event.clientY
                              });
                            }}
                            className="rounded-sm border border-dashed border-white/6 bg-white/[0.01] transition hover:border-white/18 hover:bg-white/[0.04] disabled:pointer-events-none disabled:opacity-0"
                            title={occupied ? undefined : `Add MIDI clip at bar ${barStart}`}
                          />
                        );
                      })}
                    </div>

                    <div
                      data-clip-overlay="true"
                      className="pointer-events-none absolute inset-x-3 inset-y-2 grid gap-1.5"
                      style={{ gridTemplateColumns: `repeat(${bars.length}, ${barWidth}px)` }}
                    >
                      {clips.map((clip, clipIndex) => {
                        const previousClip = clips[clipIndex - 1];
                        const nextClip = clips[clipIndex + 1];
                        const maxBarLength = nextClip
                          ? Math.max(1, nextClip.barStart - clip.barStart)
                          : Math.max(1, bars.length - clip.barStart + 1);
                        const displayBarStart =
                          moveState?.clipId === clip.id && moveState.trackId === track.id
                            ? moveState.previewBarStart
                            : resizeState?.clipId === clip.id && resizeState.trackId === track.id
                            ? resizeState.previewBarStart
                            : clip.barStart;
                        const displayBarLength =
                          resizeState?.clipId === clip.id && resizeState.trackId === track.id
                            ? resizeState.previewBarLength
                            : clip.barLength;

                        return (
                          <div
                            key={clip.id}
                            onMouseDown={(event) => {
                              if (event.button !== 0) {
                                return;
                              }

                              if (event.target instanceof HTMLElement && event.target.closest('button')) {
                                return;
                              }

                              event.preventDefault();
                              setContextMenu(null);

                              const lane = event.currentTarget.closest('[data-clip-overlay="true"]');

                              if (!(lane instanceof HTMLElement)) {
                                return;
                              }

                              setMoveState({
                                clipId: clip.id,
                                clipLength: clip.barLength,
                                laneWidth: lane.getBoundingClientRect().width,
                                maxBarStart: Math.max(
                                  previousClip ? previousClip.barStart + previousClip.barLength : 1,
                                  (nextClip ? nextClip.barStart : bars.length + 1) - clip.barLength
                                ),
                                minBarStart: previousClip ? previousClip.barStart + previousClip.barLength : 1,
                                previewBarStart: clip.barStart,
                                startBarStart: clip.barStart,
                                startX: event.clientX,
                                trackId: track.id
                              });
                            }}
                            onContextMenu={(event) => {
                              event.preventDefault();
                              event.stopPropagation();
                              setContextMenu({
                                clipId: clip.id,
                                trackId: track.id,
                                x: event.clientX,
                                y: event.clientY
                              });
                            }}
                            className="pointer-events-auto relative overflow-hidden rounded-sm border border-white/12 px-2 py-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
                            style={{
                              gridColumn: `${Math.max(1, displayBarStart)} / span ${Math.max(1, Math.min(displayBarLength, bars.length))}`,
                              backgroundImage: laneAccent(index + clipIndex)
                            }}
                          >
                            <div className="truncate px-2 text-[10px] uppercase tracking-[0.16em] text-white/72">
                              {clip.section}
                            </div>
                            <div className="mt-1 truncate px-2 text-xs text-white/92">{clip.pattern}</div>
                            <button
                              type="button"
                              onMouseDown={(event) => {
                                event.preventDefault();
                                event.stopPropagation();

                                const lane = event.currentTarget.closest('[data-clip-overlay="true"]');

                                if (!(lane instanceof HTMLElement)) {
                                  return;
                                }

                                setResizeState({
                                  edge: 'start',
                                  clipId: clip.id,
                                  laneWidth: lane.getBoundingClientRect().width,
                                  maxBarLength,
                                  maxBarStart: clip.barStart + clip.barLength - 1,
                                  minBarStart: previousClip ? previousClip.barStart + previousClip.barLength : 1,
                                  previewBarLength: clip.barLength,
                                  previewBarStart: clip.barStart,
                                  startBarLength: clip.barLength,
                                  startBarStart: clip.barStart,
                                  startX: event.clientX,
                                  trackId: track.id
                                });
                              }}
                              className="absolute inset-y-0 left-0 w-3 cursor-ew-resize border-r border-white/10 bg-black/12 transition hover:bg-black/20"
                              aria-label={`Resize ${clip.pattern} from start`}
                              title="Drag to resize MIDI clip start"
                            />
                            <button
                              type="button"
                              onMouseDown={(event) => {
                                event.preventDefault();
                                event.stopPropagation();

                                const lane = event.currentTarget.closest('[data-clip-overlay="true"]');

                                if (!(lane instanceof HTMLElement)) {
                                  return;
                                }

                                setResizeState({
                                  edge: 'end',
                                  clipId: clip.id,
                                  laneWidth: lane.getBoundingClientRect().width,
                                  maxBarLength,
                                  maxBarStart: clip.barStart + clip.barLength - 1,
                                  minBarStart: previousClip ? previousClip.barStart + previousClip.barLength : 1,
                                  previewBarLength: clip.barLength,
                                  previewBarStart: clip.barStart,
                                  startBarLength: clip.barLength,
                                  startBarStart: clip.barStart,
                                  startX: event.clientX,
                                  trackId: track.id
                                });
                              }}
                              className="absolute inset-y-0 right-0 w-3 cursor-ew-resize border-l border-white/10 bg-black/12 transition hover:bg-black/20"
                              aria-label={`Resize ${clip.pattern} from end`}
                              title="Drag to resize MIDI clip end"
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
              </div>
            ) : (
              <div className="flex h-full items-center justify-center p-10">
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
