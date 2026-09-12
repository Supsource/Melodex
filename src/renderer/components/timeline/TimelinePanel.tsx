import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Grid2X2, Pause, Play, Zap } from 'lucide-react';
import { MelodexLogo } from '@/components/ui/MelodexLogo';
import { audioEngine } from '@/services/audioEngine';

import { buildTimelineSuggestions } from '@common/timelineSuggestions';
import { getProjectLength, normalizeArrangement } from '@common/project';
import { getTimelineRoleBucket, sortTracksForTimeline } from '@common/timelineRoles';
import { validateArrangementClips } from '@common/timelineValidation';
import { shouldDisplayTrack } from '@common/tracks';
import type { AddTrackRequest, MidiClip, MusicProject, Track, TrackType } from '@common/types';
import { evaluateTrackCompatibility, parseMusicalDragPayload } from '@common/musicalContext';
import { libraryClipLengthAtBar } from '@common/libraryMidiInsert';
import { Button } from '@/components/ui/button';
import { useAppStore } from '@/hooks/useAppStore';
import { useMusicalDragStore } from '@/hooks/useMusicalDragStore';
import { useTimelineStore } from '@/hooks/useTimelineStore';
import { readDragPayload } from '@/lib/dragPayload';
import { InstrumentPicker } from '../tracks/InstrumentPicker';
import { SnapGuides } from './SnapGuides';
import { TimeRuler } from './TimeRuler';
import { TimelineLoopOverlay } from './TimelineLoopOverlay';
import { TimelineProposalRangeOverlay } from './TimelineProposalRangeOverlay';
import { TimelineClipsLayer } from './TimelineClipsLayer';
import { TimelineGrid } from './TimelineGrid';
import { TimelinePlayhead } from './TimelinePlayhead';
import { TrackHeadersLayer } from './TrackHeadersLayer';
import { ZoomController } from './ZoomController';
import { GridSizeSelector } from './GridSizeSelector';
import { visibleTrackClips } from './visibleTrackClips';
import {
  BEATS_PER_BAR,
  barToX,
  clipResizeFromMusicalPointer,
  clipWidthPx,
  computeLibraryMidiDropPlacement,
  gridStepBars,
  minClipLengthBars,
  nearestZoomPreset,
  pixelsPerBar,
  playheadXPx,
  projectBeatUnit,
  projectBeatsPerBar,
  RULER_HEIGHT_PX,
  snapMusicalBar,
  TIMELINE_MAX_ZOOM,
  TIMELINE_MIN_ZOOM,
  timelineContentClientXToBarPosition,
  totalTimelineWidth,
  TRACK_HEADER_WIDTH,
  TRACK_ROW_HEIGHT_PX,
  visibleBarRange,
  visibleTrackRange,
  xToBarPosition
} from './timelineMath';

interface TimelinePanelProps {
  onAddTrack?: (request?: TrackType | AddTrackRequest) => void;
  currentPlayhead: number;
  headerAction?: ReactNode;
  isPlaying: boolean;
  /** Hide the built-in track header column (when using TrackSidebar). */
  hideTrackHeaders?: boolean;
  /** Slim arrangement chrome for the studio shell (transport owns play/BPM). */
  compactChrome?: boolean;
  onAddClip: (trackId: string, barStart: number) => Promise<void>;
  onMoveClip: (trackId: string, clipId: string, barStart: number, destinationTrackId?: string) => Promise<void>;
  onMoveClipGroup?: (
    moves: Array<{ trackId: string; clipId: string; nextBarStart: number; destinationTrackId?: string }>
  ) => Promise<void>;
  onDuplicateClipsDelta?: (
    specs: { trackId: string; clipId: string; originStartBar: number }[],
    deltaBars: number
  ) => Promise<void>;
  onPasteClip: (trackId: string, barStart: number) => Promise<void>;
  onPlayPause: () => void;
  onRequestClipAction: (
    action: 'copy' | 'cut' | 'delete' | 'duplicate' | 'paste' | 'makeUnique',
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
  onSelectClip: (
    clipId: string | null,
    trackId?: string | null,
    event?: { shiftKey?: boolean }
  ) => void;
  onSeek: (bar: number) => void;
  onSplitClip: (trackId: string, clipId: string, splitBar?: number) => Promise<void>;
  onStartFromPrompt: () => void;
  onDropMidiClip?: (patternId: string, trackId: string | null, barStart: number) => Promise<void>;
  onDropSample?: (
    sample: { id: string; filePath: string; name: string; duration: number },
    trackId: string,
    barStart: number
  ) => Promise<void>;
  onDropPattern?: (patternId: string, trackId: string, barStart: number) => Promise<void>;
  selectedClipIds: ReadonlySet<string>;
  toolsRow?: ReactNode;
}

interface ResizeState {
  edge: 'start' | 'end';
  clipId: string;
  maxBarLength: number;
  maxEnd: number;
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
  clipSpecs: Array<{ trackId: string; clipId: string; originStartBar: number }>;
  clipLength: number;
  ghostStartBar: number;
  ghostTrackId: string;
  isDragging: boolean;
  isDuplicate: boolean;
  maxBarStart: number;
  minBarStart: number;
  primaryClipId: string;
  startBarStart: number;
  startPointerX: number;
  startPointerY: number;
  trackId: string;
}

interface ContextMenuState {
  clipId?: string;
  trackId: string;
  x: number;
  y: number;
  barStart?: number;
}

const TIMELINE_ZOOM_STORAGE_KEY = 'melodex-studio.timeline.zoom.v2';
const CLIP_DRAG_THRESHOLD_PX = 4;

function clampZoomLevel(value: number): number {
  return Math.max(TIMELINE_MIN_ZOOM, Math.min(TIMELINE_MAX_ZOOM, value));
}

function readZoomLevel(): number {
  if (typeof window === 'undefined') {
    return 1.5;
  }

  try {
    const value = Number(window.localStorage.getItem(TIMELINE_ZOOM_STORAGE_KEY));
    return Number.isFinite(value) ? clampZoomLevel(value) : 1.5;
  } catch {
    return 1.5;
  }
}

function persistZoomLevel(value: number): void {
  try {
    window.localStorage.setItem(TIMELINE_ZOOM_STORAGE_KEY, String(value));
  } catch {
    // Timeline zoom persistence is best-effort only.
  }
}

function trackClips(project: MusicProject | null, track: Track): MidiClip[] {
  return visibleTrackClips(project, track);
}

export function TimelinePanel({
  onAddTrack,
  currentPlayhead,
  headerAction,
  isPlaying,
  hideTrackHeaders = false,
  compactChrome = false,
  onAddClip,
  onMoveClip,
  onMoveClipGroup,
  onDuplicateClipsDelta,
  onPasteClip,
  onPlayPause,
  onRequestClipAction,
  onResizeClip,
  onSelectClip,
  onSeek,
  onSplitClip,
  onStartFromPrompt,
  onDropMidiClip,
  onDropSample,
  onDropPattern,
  selectedClipIds,
  toolsRow
}: TimelinePanelProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const followPlayheadRef = useRef(true);
  const programmaticScrollRef = useRef(false);
  const lastScrollLeftRef = useRef(0);
  const zoomLevelRef = useRef(1);
  const beatsPerBarRef = useRef(BEATS_PER_BAR);
  const timelineWidthRef = useRef(0);
  const [followPlayhead, setFollowPlayhead] = useState(true);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [moveState, setMoveState] = useState<MoveState | null>(null);
  const [resizeState, setResizeState] = useState<ResizeState | null>(null);
  const [renderedBars, setRenderedBars] = useState(96);
  const [lastTrackCount, setLastTrackCount] = useState(0);
  const knownClipIdsRef = useRef<Set<string>>(new Set());
  const clipScrollProjectIdRef = useRef<string | null>(null);
  const [hintsOpen, setHintsOpen] = useState(false);
  const [marquee, setMarquee] = useState<{
    startX: number;
    startY: number;
    endX: number;
    endY: number;
  } | null>(null);
  const [libraryDropGhost, setLibraryDropGhost] = useState<{
    barStart: number;
    trackIndex: number | null;
    lengthBars: number;
  } | null>(null);

  const clearClipSelection = useAppStore((s) => s.clearClipSelection);
  const applyMarqueeClipSelection = useAppStore((s) => s.applyMarqueeClipSelection);
  const setZoomLevel = useTimelineStore((state) => state.setZoomLevel);
  const zoomLevel = useTimelineStore((state) => state.zoomLevel);
  const scrollX = useTimelineStore((state) => state.scrollX);
  const scrollY = useTimelineStore((state) => state.scrollY);
  const viewportWidth = useTimelineStore((state) => state.viewportWidth);
  const viewportHeight = useTimelineStore((state) => state.viewportHeight);
  const openClipEditor = useTimelineStore((state) => state.openClipEditor);
  const selectedTrackId = useTimelineStore((state) => state.selectedTrackId);
  const setSelectedTrackRaw = useTimelineStore((state) => state.setSelectedTrack);
  const setSelectedTrack = (trackId: string | null) => {
    clearClipSelection();
    setSelectedTrackRaw(trackId);
  };
  const setViewport = useTimelineStore((state) => state.setViewport);
  const gridSize = useTimelineStore((state) => state.gridSize);
  const focusedSectionId = useTimelineStore((state) => state.focusedSectionId);
  const setFocusedSection = useTimelineStore((state) => state.setFocusedSection);
  const currentProject = useAppStore((state) => state.currentProject);

  const beatsPerBar = useMemo(
    () => (currentProject ? projectBeatsPerBar(currentProject) : BEATS_PER_BAR),
    [currentProject?.timeSignature, currentProject]
  );
  const beatUnit = useMemo(
    () => (currentProject ? projectBeatUnit(currentProject) : 4),
    [currentProject?.timeSignature, currentProject]
  );

  const snapPointerBar = useCallback(
    (rawBar: number, altKey: boolean) => {
      if (altKey || gridSize === 'off') {
        return rawBar;
      }
      return snapMusicalBar(rawBar, gridSize, beatsPerBar, beatUnit);
    },
    [beatUnit, beatsPerBar, gridSize]
  );

  const resizeMinLength = useCallback(
    (altKey: boolean) => {
      const tick = minClipLengthBars(beatsPerBar, beatUnit);
      if (altKey || gridSize === 'off') {
        return tick;
      }
      return Math.max(tick, gridStepBars(gridSize, beatsPerBar, beatUnit));
    },
    [beatUnit, beatsPerBar, gridSize]
  );

  useEffect(() => {
    setZoomLevel(readZoomLevel());
  }, [setZoomLevel]);

  const writeScrollLeft = useCallback((el: HTMLElement, nextLeft: number) => {
    const maxLeft = Math.max(0, el.scrollWidth - el.clientWidth);
    const clamped = Math.max(0, Math.min(nextLeft, maxLeft));
    if (Math.abs(el.scrollLeft - clamped) < 0.5) {
      return;
    }
    programmaticScrollRef.current = true;
    el.scrollLeft = clamped;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        programmaticScrollRef.current = false;
      });
    });
  }, []);

  const setFollowPlayheadEnabled = useCallback((next: boolean) => {
    followPlayheadRef.current = next;
    setFollowPlayhead((current) => (current === next ? current : next));
  }, []);

  const applyZoom = (nextZoom: number) => {
    const safeZoom = clampZoomLevel(nextZoom);
    const el = scrollRef.current;
    if (el && currentProject) {
      const bpb = beatsPerBar;
      const twNew = totalTimelineWidth(currentProject, safeZoom, timelineBarCount);
      const playheadXNew = playheadXPx(currentPlayhead, safeZoom, bpb);
      const center = el.clientWidth / 2;
      const nextScroll = playheadXNew - center;
      writeScrollLeft(el, Math.max(0, Math.min(nextScroll, twNew - el.clientWidth)));
    }
    setZoomLevel(safeZoom);
    persistZoomLevel(safeZoom);
  };

  const tracks = useMemo(
    () => sortTracksForTimeline(currentProject?.tracks.filter(shouldDisplayTrack) ?? []),
    [currentProject]
  );
  const hasTracks = tracks.length > 0;

  const handleRubberBand = useCallback(
    (payload: { startX: number; startY: number; endX: number; endY: number; shiftKey: boolean }) => {
      const scrollEl = scrollRef.current;
      if (!scrollEl || !currentProject) {
        return;
      }
      const br = scrollEl.getBoundingClientRect();
      const minX = Math.min(payload.startX, payload.endX);
      const maxX = Math.max(payload.startX, payload.endX);
      const barLo = xToBarPosition(minX - br.left + scrollEl.scrollLeft, zoomLevel, beatsPerBar);
      const barHi = xToBarPosition(maxX - br.left + scrollEl.scrollLeft, zoomLevel, beatsPerBar);
      const lo = Math.min(barLo, barHi);
      const hi = Math.max(barLo, barHi);
      const rowTop = br.top + RULER_HEIGHT_PX;
      const t0 = Math.max(
        0,
        Math.floor((Math.min(payload.startY, payload.endY) - rowTop + scrollEl.scrollTop) / TRACK_ROW_HEIGHT_PX)
      );
      const t1 = Math.max(
        0,
        Math.floor((Math.max(payload.startY, payload.endY) - rowTop + scrollEl.scrollTop) / TRACK_ROW_HEIGHT_PX)
      );
      const tMin = Math.min(t0, t1);
      const tMax = Math.max(t0, t1);
      const ids: string[] = [];
      tracks.forEach((track, idx) => {
        if (idx < tMin || idx > tMax) {
          return;
        }
        trackClips(currentProject, track).forEach((c) => {
          const cEnd = c.startBar + c.lengthBars;
          if (cEnd > lo && c.startBar < hi) {
            ids.push(c.id);
          }
        });
      });
      applyMarqueeClipSelection(ids, payload.shiftKey);
    },
    [tracks, currentProject, zoomLevel, beatsPerBar, applyMarqueeClipSelection]
  );

  const handleLibraryDragOver = useCallback(
    (event: React.DragEvent<HTMLDivElement>) => {
      const musical = useMusicalDragStore.getState().payload;
      if (musical?.kind === 'midi_clip' && musical.source === 'timeline') {
        return;
      }
      if (!onDropMidiClip && !onDropSample && !onDropPattern) {
        return;
      }
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';

      if (musical?.kind === 'midi_clip' && musical.source === 'library') {
        const scrollEl = scrollRef.current;
        const boundsEl = scrollEl ?? event.currentTarget;
        const bounds = boundsEl.getBoundingClientRect();
        const placement = computeLibraryMidiDropPlacement({
          clientX: event.clientX,
          clientY: event.clientY,
          boundsLeft: bounds.left,
          boundsTop: bounds.top,
          scrollLeft: scrollEl?.scrollLeft ?? 0,
          scrollTop: scrollEl?.scrollTop ?? 0,
          zoomLevel,
          beatsPerBar,
          beatUnit,
          gridSize,
          altKey: event.altKey,
          hasTracks,
          trackCount: tracks.length
        });
        const requested = Math.max(1, musical.metadata?.bars ?? 4);
        const hoveredTrack =
          placement.trackIndex !== null ? tracks[placement.trackIndex] : undefined;
        const category = musical.metadata?.libraryCategory;
        const compatibility = evaluateTrackCompatibility({
          ...(category ? { libraryCategory: category } : {}),
          ...(hoveredTrack ? { targetTrackType: hoveredTrack.type } : {})
        });
        const ghostTrackIndex =
          placement.trackIndex !== null && compatibility.compatible ? placement.trackIndex : null;
        const targetTrackId = hoveredTrack && compatibility.compatible ? hoveredTrack.id : null;
        const lengthBars =
          currentProject && targetTrackId
            ? libraryClipLengthAtBar(currentProject, targetTrackId, placement.barStart, requested)
            : requested;
        setLibraryDropGhost({
          barStart: placement.barStart,
          trackIndex: ghostTrackIndex,
          lengthBars
        });
      }
    },
    [beatUnit, beatsPerBar, currentProject, gridSize, hasTracks, onDropMidiClip, onDropPattern, onDropSample, tracks, zoomLevel]
  );

  const handleLibraryDrop = useCallback(
    (event: React.DragEvent<HTMLDivElement>) => {
      setLibraryDropGhost(null);
      const musicalLive = useMusicalDragStore.getState().payload;
      if (musicalLive?.kind === 'midi_clip' && musicalLive.source === 'timeline') {
        return;
      }
      if (!onDropMidiClip && !onDropSample && !onDropPattern) {
        return;
      }
      event.preventDefault();

      const data = readDragPayload(event.dataTransfer);
      if (!data) {
        return;
      }
      const musical = parseMusicalDragPayload(data) ?? musicalLive;

      try {
        const scrollEl = scrollRef.current;
        const boundsEl = scrollEl ?? event.currentTarget;
        const bounds = boundsEl.getBoundingClientRect();
        const placement = computeLibraryMidiDropPlacement({
          clientX: event.clientX,
          clientY: event.clientY,
          boundsLeft: bounds.left,
          boundsTop: bounds.top,
          scrollLeft: scrollEl?.scrollLeft ?? 0,
          scrollTop: scrollEl?.scrollTop ?? 0,
          zoomLevel,
          beatsPerBar,
          beatUnit,
          gridSize,
          altKey: event.altKey,
          hasTracks,
          trackCount: tracks.length
        });
        const barStart = placement.barStart;
        const targetTrackId =
          placement.trackIndex !== null ? tracks[placement.trackIndex]?.id ?? null : null;

        if ('type' in data && data.type === 'sample' && data.filePath && onDropSample && targetTrackId) {
          void onDropSample(
            {
              id: data.id ?? data.filePath,
              filePath: data.filePath,
              name: data.name ?? 'Sample',
              duration: typeof data.duration === 'number' ? data.duration : 1
            },
            targetTrackId,
            barStart
          );
          return;
        }

        if ('type' in data && data.type === 'pattern' && data.id && onDropPattern && targetTrackId) {
          void onDropPattern(data.id, targetTrackId, barStart);
          return;
        }

        const midiId =
          musical?.kind === 'midi_clip' && musical.source === 'library'
            ? musical.id
            : 'type' in data && data.type === 'midiclip'
              ? data.id
              : null;
        if (midiId && onDropMidiClip) {
          const targetTrack = targetTrackId
            ? tracks.find((track) => track.id === targetTrackId)
            : undefined;
          const category =
            musical?.kind === 'midi_clip' && musical.source === 'library'
              ? musical.metadata?.libraryCategory
              : undefined;
          const compatibility = evaluateTrackCompatibility({
            ...(category ? { libraryCategory: category } : {}),
            ...(targetTrack ? { targetTrackType: targetTrack.type } : {})
          });
          const dropTrackId = !targetTrack || !compatibility.compatible ? null : targetTrackId;
          void onDropMidiClip(midiId, dropTrackId, barStart);
        }
      } catch {
        // Invalid drop data
      }
    },
    [
      beatUnit,
      beatsPerBar,
      gridSize,
      hasTracks,
      onDropMidiClip,
      onDropPattern,
      onDropSample,
      tracks,
      zoomLevel
    ]
  );

  const timelineIssues = useMemo(
    () => (currentProject ? validateArrangementClips(currentProject) : []),
    [currentProject]
  );
  const arrangementSuggestions = useMemo(
    () => (currentProject ? buildTimelineSuggestions(currentProject, timelineIssues) : []),
    [currentProject, timelineIssues]
  );
  const totalClipCount = useMemo(
    () => tracks.reduce((count, track) => count + trackClips(currentProject, track).length, 0),
    [tracks, currentProject]
  );
  const projectLength = currentProject ? getProjectLength(currentProject) : 32;
  const arrangement = useMemo(() => currentProject ? normalizeArrangement(currentProject) : [], [currentProject]);
  
  const durationBars = currentProject?.durationBars ?? 0;
  const initialBars = Math.max(96, durationBars, projectLength + 32);
  const timelineBarCount = Math.max(renderedBars, initialBars);
  const timelineWidth = currentProject ? totalTimelineWidth(currentProject, zoomLevel, timelineBarCount) : 16 * 112;
  const trackContentHeight = tracks.length * TRACK_ROW_HEIGHT_PX;
  const libraryNewLaneHeight =
    libraryDropGhost && libraryDropGhost.trackIndex === null ? TRACK_ROW_HEIGHT_PX : 0;
  const trackAreaHeight = trackContentHeight + libraryNewLaneHeight;
  const visibleBars = useMemo(
    () =>
      currentProject
        ? visibleBarRange(scrollX, viewportWidth, timelineBarCount, zoomLevel, beatsPerBar)
        : { startBar: 1, endBar: 16 },
    [beatsPerBar, currentProject, scrollX, timelineBarCount, viewportWidth, zoomLevel]
  );
  const visibleTracks = useMemo(
    () => visibleTrackRange(scrollY, Math.max(0, viewportHeight - RULER_HEIGHT_PX), tracks.length),
    [scrollY, tracks.length, viewportHeight]
  );

  useEffect(() => {
    const durationBars = currentProject?.durationBars ?? 0;
    const targetBars = Math.max(96, durationBars, projectLength + 32);
    setRenderedBars(targetBars);
  }, [projectLength, currentProject?.id, currentProject?.durationBars]);

  useEffect(() => {
    if (visibleBars.endBar > timelineBarCount - 20) {
      setRenderedBars((current) => current + 32);
    }
  }, [timelineBarCount, visibleBars.endBar]);

  useEffect(() => {
    if (tracks.length > lastTrackCount && lastTrackCount > 0 && scrollRef.current) {
      const scrollEl = scrollRef.current;
      const trackIndex = tracks.length - 1;
      const targetY = trackIndex * TRACK_ROW_HEIGHT_PX;
      const viewportHeight = scrollEl.clientHeight;
      const currentScrollY = scrollEl.scrollTop;
      
      if (targetY >= currentScrollY + viewportHeight || targetY < currentScrollY) {
        scrollEl.scrollTo({
          top: targetY,
          behavior: 'smooth'
        });
      }
    }
    setLastTrackCount(tracks.length);
  }, [tracks.length, lastTrackCount]);

  useEffect(() => {
    const ids = new Set<string>();
    const byId = new Map<string, MidiClip>();
    if (currentProject) {
      for (const track of tracks) {
        for (const clip of trackClips(currentProject, track)) {
          ids.add(clip.id);
          byId.set(clip.id, clip);
        }
      }
    }
    const projectId = currentProject?.id ?? null;
    if (projectId !== clipScrollProjectIdRef.current) {
      clipScrollProjectIdRef.current = projectId;
      knownClipIdsRef.current = ids;
      return;
    }
    const prev = knownClipIdsRef.current;
    const added: MidiClip[] = [];
    for (const id of ids) {
      if (!prev.has(id)) {
        const clip = byId.get(id);
        if (clip) {
          added.push(clip);
        }
      }
    }
    knownClipIdsRef.current = ids;

    if (added.length === 0 || prev.size === 0) {
      return;
    }

    const scrollEl = scrollRef.current;
    if (!scrollEl) {
      return;
    }

    const clip = added[0]!;
    const startBar = clip.startBar ?? clip.barStart ?? 1;
    const length = clip.lengthBars ?? clip.length ?? clip.barLength ?? 1;
    const clipX = barToX(startBar, zoomLevel, beatsPerBar);
    const clipEndX = barToX(startBar + length, zoomLevel, beatsPerBar);
    const viewStart = scrollEl.scrollLeft;
    const viewEnd = viewStart + scrollEl.clientWidth;
    const alreadyVisible = clipEndX > viewStart + 8 && clipX < viewEnd - 8;
    if (alreadyVisible) {
      return;
    }
    writeScrollLeft(scrollEl, Math.max(0, clipX - 48));
  }, [beatsPerBar, currentProject, totalClipCount, tracks, writeScrollLeft, zoomLevel]);

  const previewTracks = useMemo(() => {
    if (!hasTracks) {
      return [];
    }

    return tracks.map((track) => {
      let clips = trackClips(currentProject, track);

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
  }, [hasTracks, resizeState, tracks]);

  const visibleTrackSlice = useMemo(
    () => previewTracks.slice(visibleTracks.startIndex, visibleTracks.endIndex),
    [previewTracks, visibleTracks.endIndex, visibleTracks.startIndex]
  );

  const roleGroupSeparatorTop = useMemo(
    () =>
      visibleTrackSlice.map((track, index) => {
        const globalIdx = visibleTracks.startIndex + index;
        if (globalIdx <= 0) {
          return false;
        }
        const prev = previewTracks[globalIdx - 1];
        return prev ? getTimelineRoleBucket(prev) !== getTimelineRoleBucket(track) : false;
      }),
    [previewTracks, visibleTrackSlice, visibleTracks.startIndex]
  );

  const draggedClipId =
    (moveState?.isDragging ? moveState.primaryClipId : null) ??
    resizeState?.clipId ??
    null;

  const ghostClip = useMemo(() => {
    if (!moveState?.isDragging) {
      return null;
    }

    const sourceClip = tracks
      .flatMap((track) => trackClips(currentProject, track))
      .find((clip) => clip.id === moveState.primaryClipId);

    if (!sourceClip) {
      return null;
    }

    return {
      ...sourceClip,
      trackId: moveState.ghostTrackId,
      startBar: moveState.ghostStartBar,
      lengthBars: moveState.clipLength,
      barStart: moveState.ghostStartBar,
      barLength: moveState.clipLength
    };
  }, [currentProject, moveState, tracks]);

  useEffect(() => {
    const element = scrollRef.current;

    if (!element) {
      return;
    }

    const publishViewport = () => {
      setViewport({
        scrollX: element.scrollLeft,
        scrollY: element.scrollTop,
        viewportWidth: element.clientWidth,
        viewportHeight: element.clientHeight
      });
    };

    let lastProgrammaticViewportAt = 0;

    const onScroll = () => {
      const nextLeft = element.scrollLeft;
      const prevLeft = lastScrollLeftRef.current;
      lastScrollLeftRef.current = nextLeft;

      if (programmaticScrollRef.current) {
        const now = performance.now();
        if (now - lastProgrammaticViewportAt < 250) {
          return;
        }
        lastProgrammaticViewportAt = now;
        publishViewport();
        return;
      }

      if (Math.abs(nextLeft - prevLeft) > 1 && followPlayheadRef.current) {
        followPlayheadRef.current = false;
        setFollowPlayhead(false);
      }

      publishViewport();
    };

    const onResize = () => {
      lastScrollLeftRef.current = element.scrollLeft;
      publishViewport();
    };

    onResize();
    element.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    const resizeObserver = new ResizeObserver(onResize);
    resizeObserver.observe(element);

    return () => {
      element.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      resizeObserver.disconnect();
    };
  }, [setViewport, hasTracks, currentProject?.id]);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    if (Math.abs(element.scrollTop - scrollY) > 1) {
      element.scrollTop = scrollY;
    }
  }, [scrollY]);

  zoomLevelRef.current = zoomLevel;
  beatsPerBarRef.current = beatsPerBar;
  timelineWidthRef.current = timelineWidth;

  const scrollPlayheadIntoView = useCallback(() => {
    const scrollEl = scrollRef.current;
    if (!scrollEl) {
      return;
    }
    const playheadX = playheadXPx(
      isPlaying ? audioEngine.getPlayheadBars() : currentPlayhead,
      zoomLevel,
      beatsPerBar
    );
    const margin = Math.max(48, scrollEl.clientWidth * 0.15);
    writeScrollLeft(scrollEl, Math.max(0, playheadX - margin));
  }, [beatsPerBar, currentPlayhead, isPlaying, writeScrollLeft, zoomLevel]);

  useEffect(() => {
    if (!isPlaying) {
      return;
    }

    let animationFrameId = 0;

    const checkPlayheadVisibility = () => {
      const scrollEl = scrollRef.current;
      if (scrollEl && followPlayheadRef.current) {
        const playheadX = playheadXPx(
          audioEngine.getPlayheadBars(),
          zoomLevelRef.current,
          beatsPerBarRef.current
        );
        const visibleStart = scrollEl.scrollLeft;
        const viewportW = scrollEl.clientWidth;
        const visibleEnd = visibleStart + viewportW;
        const margin = 50;
        const maxScroll = Math.max(0, timelineWidthRef.current - viewportW);

        if (playheadX > visibleEnd - margin) {
          writeScrollLeft(scrollEl, Math.min(playheadX - margin, maxScroll));
        } else if (playheadX < visibleStart) {
          writeScrollLeft(scrollEl, Math.max(0, playheadX - viewportW * 0.15));
        }
      }

      animationFrameId = requestAnimationFrame(checkPlayheadVisibility);
    };

    animationFrameId = requestAnimationFrame(checkPlayheadVisibility);

    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [isPlaying, writeScrollLeft]);

  useEffect(() => {
    if (!moveState || !currentProject) {
      return;
    }

    const handlePointerMove = (event: PointerEvent) => {
      const deltaX = event.clientX - moveState.startPointerX;
      const deltaY = event.clientY - moveState.startPointerY;
      const hasCrossedThreshold =
        Math.abs(deltaX) >= CLIP_DRAG_THRESHOLD_PX || Math.abs(deltaY) >= CLIP_DRAG_THRESHOLD_PX;

      if (!moveState.isDragging && !hasCrossedThreshold) {
        return;
      }

      const barWidth = pixelsPerBar(zoomLevel, beatsPerBar);
      const rawBar = moveState.startBarStart + deltaX / Math.max(barWidth, 1);
      const snappedBar = snapPointerBar(rawBar, event.altKey);
      const ghostStartBar = Math.max(moveState.minBarStart, Math.min(moveState.maxBarStart, snappedBar));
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
              ghostStartBar,
              ghostTrackId: tracks[trackIndex]?.id ?? current.ghostTrackId,
              isDragging: true
            }
          : current
      );
    };

    const handlePointerUp = () => {
      const st = moveState;
      if (!st) {
        return;
      }
      const delta = st.ghostStartBar - st.startBarStart;
      const trackChanged = st.ghostTrackId !== st.trackId;
      const moved = st.isDragging && (delta !== 0 || trackChanged);

      if (!moved) {
        setMoveState(null);
        return;
      }

      if (st.isDuplicate) {
        if (delta !== 0) {
          void onDuplicateClipsDelta?.(st.clipSpecs, delta);
        }
      } else {
        const moves = st.clipSpecs.map((s) => {
          const isPrimary = s.clipId === st.primaryClipId;
          return {
            trackId: s.trackId,
            clipId: s.clipId,
            nextBarStart: s.originStartBar + delta,
            destinationTrackId: isPrimary ? st.ghostTrackId : s.trackId
          };
        });
        if (onMoveClipGroup && moves.length > 1) {
          void onMoveClipGroup(moves);
        } else if (moves[0]) {
          void onMoveClip(moves[0].trackId, moves[0].clipId, moves[0].nextBarStart, moves[0].destinationTrackId);
        }
      }
      setMoveState(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp, { once: true });

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [
    currentProject,
    beatUnit,
    gridSize,
    moveState,
    onDuplicateClipsDelta,
    onMoveClip,
    onMoveClipGroup,
    snapPointerBar,
    scrollY,
    tracks,
    beatsPerBar,
    zoomLevel
  ]);

  useEffect(() => {
    if (!resizeState || !currentProject) {
      return;
    }

    const handlePointerMove = (event: PointerEvent) => {
      const barWidth = pixelsPerBar(zoomLevel, beatsPerBar);
      const originEdgeBar =
        resizeState.edge === 'start'
          ? resizeState.startBarStart
          : resizeState.startBarStart + resizeState.startBarLength;
      const pointerBarRaw = originEdgeBar + (event.clientX - resizeState.startPointerX) / Math.max(barWidth, 1);
      const pointerBar = snapPointerBar(pointerBarRaw, event.altKey);
      const next = clipResizeFromMusicalPointer({
        edge: resizeState.edge,
        originStart: resizeState.startBarStart,
        originLength: resizeState.startBarLength,
        pointerBar,
        minStart: resizeState.minBarStart,
        maxEnd: resizeState.maxEnd,
        minLength: resizeMinLength(event.altKey)
      });

      setResizeState((current) =>
        current
          ? {
              ...current,
              previewBarStart: next.startBar,
              previewBarLength: next.lengthBars
            }
          : current
      );
    };

    const handlePointerUp = () => {
      const isNoOpResize =
        resizeState.previewBarStart === resizeState.startBarStart &&
        resizeState.previewBarLength === resizeState.startBarLength;

      if (!isNoOpResize) {
        void onResizeClip(
          resizeState.trackId,
          resizeState.clipId,
          resizeState.previewBarStart,
          resizeState.previewBarLength
        );
      }
      setResizeState(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp, { once: true });

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [
    currentProject,
    gridSize,
    onResizeClip,
    resizeMinLength,
    resizeState,
    snapPointerBar,
    timelineBarCount,
    timelineWidth,
    beatsPerBar,
    zoomLevel
  ]);

  useEffect(() => {
    const dismissMenu = (event: MouseEvent) => {
      const target = event.target;
      if (target instanceof Element && target.closest('[data-clip-context-menu]')) {
        return;
      }
      setContextMenu(null);
    };

    window.addEventListener('click', dismissMenu);
    return () => {
      window.removeEventListener('click', dismissMenu);
    };
  }, []);

  useEffect(() => {
    if (!hintsOpen) {
      return;
    }
    const close = () => setHintsOpen(false);
    const timer = window.setTimeout(() => {
      window.addEventListener('click', close);
    }, 0);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('click', close);
    };
  }, [hintsOpen]);

  return (
    <div data-timeline-panel="true" className="flex h-full min-h-0 flex-col bg-[var(--timeline-arrangement-bg,#121418)]">
      <div className="studio-panel-header justify-between px-3">
        <div className="min-w-0">
          <div className="flex min-w-0 flex-nowrap items-center gap-2 text-[10px] uppercase tracking-[0.28em] text-muted-foreground">
            <Grid2X2 className="size-3 text-foreground/45" />
            Arrangement
            <div className="mx-1 h-3 w-px bg-white/8" />
            <GridSizeSelector />
            {toolsRow ? (
              <>
                <div className="mx-1 h-3 w-px bg-white/8" />
                {toolsRow}
              </>
            ) : null}
          </div>
          {!compactChrome ? (
            <h2 className="mt-1 font-display text-[1.05rem] font-medium text-foreground">
              {currentProject?.name ?? 'Timeline'}
            </h2>
          ) : null}
        </div>

        <div className="relative flex items-center gap-2">
          <div className="relative">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className={`size-7 rounded-none p-0 ${arrangementSuggestions.length > 0 ? 'text-amber-200/90 hover:text-amber-100' : 'text-muted-foreground'}`}
              title="Arrangement ideas"
              aria-expanded={hintsOpen}
              onClick={(e) => {
                e.stopPropagation();
                setHintsOpen((open) => !open);
              }}
            >
              <Zap className="size-4" />
            </Button>
            {hintsOpen ? (
              <div
                className="absolute right-0 top-full z-50 mt-1 w-[min(100vw-2rem,20rem)] rounded-lg border border-white/10 bg-[#1a1d22]/98 p-3 text-left shadow-xl backdrop-blur-md"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                  Suggestions
                </div>
                {arrangementSuggestions.length === 0 ? (
                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                    Nothing to flag — your arrangement looks balanced from here.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-2 text-xs leading-relaxed text-foreground/90">
                    {arrangementSuggestions.map((line) => (
                      <li key={line} className="flex gap-2">
                        <span className="mt-1.5 size-1 shrink-0 rounded-full bg-amber-400/80" aria-hidden />
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : null}
          </div>
          <ZoomController
            onZoomIn={() => applyZoom(nearestZoomPreset(zoomLevel, 1))}
            onZoomOut={() => applyZoom(nearestZoomPreset(zoomLevel, -1))}
            zoomLabel={`${zoomLevel.toFixed(2)}×`}
          />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className={`size-7 rounded-none p-0 ${followPlayhead ? 'bg-white/[0.08] text-foreground' : 'text-muted-foreground'}`}
            title={followPlayhead ? 'Following playhead — click or scroll to unlock' : 'Follow playhead'}
            aria-label="Follow playhead"
            aria-pressed={followPlayhead}
            onClick={() => {
              const next = !followPlayheadRef.current;
              setFollowPlayheadEnabled(next);
              if (next) {
                scrollPlayheadIntoView();
              }
            }}
          >
            <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden="true">
              <rect
                x="2.5"
                y="3.5"
                width="11"
                height="9"
                rx="1"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.25"
              />
              <path d="M8 3.5v9" stroke="currentColor" strokeWidth="1.25" />
            </svg>
          </Button>
          {!compactChrome ? (
            <>
              <BpmField
                bpm={currentProject?.bpm ?? 120}
                onChange={(bpm) => {
                  if (currentProject) {
                    useAppStore.getState().updateProject((p) => ({ ...p, bpm }), {
                      historyLabel: `Changed tempo to ${bpm} BPM`,
                      statusLine: `Tempo: ${bpm} BPM`
                    });
                  }
                }}
              />
              <Button
                variant={isPlaying ? 'default' : 'secondary'}
                size="sm"
                className="h-8 rounded-[6px] px-3 text-[10px] uppercase tracking-[0.18em]"
                onClick={onPlayPause}
                disabled={!currentProject}
              >
                {isPlaying ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
                {isPlaying ? 'Pause' : 'Play'}
              </Button>
            </>
          ) : null}
          {headerAction}
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex min-h-0 flex-1">
          {!hideTrackHeaders ? (
            <div
              className="flex shrink-0 flex-col border-r border-[var(--timeline-border-subtle,rgba(255,255,255,0.06))] bg-[var(--timeline-header-column,#15181d)]"
              style={{ width: TRACK_HEADER_WIDTH }}
            >
              <div
                className="flex items-center border-b border-[var(--timeline-border-subtle,rgba(255,255,255,0.06))] px-3 text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground"
                style={{ height: RULER_HEIGHT_PX }}
              >
                Track Headers
              </div>
              {hasTracks ? (
                <div className="flex min-h-0 flex-1 flex-col">
                  <div className="relative min-h-0 flex-1 overflow-hidden">
                    <div className="relative" style={{ height: trackContentHeight }}>
                      <TrackHeadersLayer
                        tracks={visibleTrackSlice}
                        startIndex={visibleTracks.startIndex}
                        scrollY={scrollY}
                        selectedTrackId={selectedTrackId}
                        onSelectTrack={setSelectedTrack}
                        roleGroupSeparatorTop={roleGroupSeparatorTop}
                      />
                    </div>
                  </div>
                  <div className="border-t border-white/6 p-2">
                    <InstrumentPicker onSelect={(request) => onAddTrack?.(request)} />
                  </div>
                </div>
              ) : (
                <div className="flex flex-1 flex-col justify-between p-4">
                  <div className="flex flex-1 items-center justify-center text-center text-xs leading-5 text-muted-foreground">
                    Tracks will appear here once a project is created.
                  </div>
                  <InstrumentPicker onSelect={(request) => onAddTrack?.(request)} />
                </div>
              )}
            </div>
          ) : null}

          <div
            className="relative min-w-0 flex-1 bg-[var(--timeline-track-well,#0e1115)]"
            onDragOver={handleLibraryDragOver}
            onDrop={handleLibraryDrop}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node)) {
                setLibraryDropGhost(null);
              }
            }}
          >
            {currentProject && !hasTracks ? (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="w-full max-w-sm rounded-none border border-white/8 bg-white/[0.03] p-4 text-center">
                  <div className="flex justify-center">
                    <MelodexLogo size={32} />
                  </div>
                  <div className="mt-3 text-[10px] uppercase tracking-[0.28em] text-muted-foreground">
                    Empty Arrangement
                  </div>
                  <h3 className="mt-2 font-display text-[13px] font-medium text-foreground">
                    Start building your project
                  </h3>
                  <p className="mt-2 text-[11px] leading-5 text-muted-foreground">
                    Generate a first arrangement with AI or add a track manually to start placing clips.
                  </p>
                  <div className="pointer-events-auto mt-4 flex items-center justify-center gap-2">
                    <Button
                      variant="default"
                      size="sm"
                      className="rounded-none px-3 shadow-none"
                      onClick={onStartFromPrompt}
                    >
                      Generate Music
                    </Button>
                    <div className="w-[180px]">
                      <InstrumentPicker onSelect={(request) => onAddTrack?.(request)} />
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div
                ref={scrollRef}
                className="timeline-grid h-full overflow-auto"
                onWheel={(event) => {
                  if (event.ctrlKey || event.metaKey) {
                    event.preventDefault();
                    applyZoom(zoomLevel + (event.deltaY < 0 ? 0.25 : -0.25));
                    return;
                  }

                  const el = scrollRef.current;
                  const canScrollY = Boolean(el && el.scrollHeight - el.clientHeight > 1);
                  const horizontal =
                    Math.abs(event.deltaX) > Math.abs(event.deltaY) ||
                    event.shiftKey ||
                    (!canScrollY && Math.abs(event.deltaY) > 0);
                  if (horizontal && followPlayheadRef.current) {
                    setFollowPlayheadEnabled(false);
                  }
                }}
              >
                  <div
                    className="relative"
                    style={{ width: timelineWidth, height: RULER_HEIGHT_PX + trackAreaHeight }}
                    onPointerDown={(event) => {
                      const target = event.target as HTMLElement;

                      if (!(target instanceof HTMLElement)) {
                        return;
                      }

                      if (target.closest('[data-clip-block="true"]') || target.closest('[data-track-lane="true"]')) {
                        return;
                      }

                      const bounds = event.currentTarget.getBoundingClientRect();
                      const rawBar = timelineContentClientXToBarPosition(
                        {
                          clientX: event.clientX,
                          boundsLeft: bounds.left,
                          zoomLevel,
                          beatsPerBar
                        }
                      );
                      const nextBar = currentProject
                        ? Math.max(1, snapPointerBar(rawBar, event.altKey))
                        : Math.max(1, rawBar);
                      onSelectClip(null);
                      setFollowPlayheadEnabled(true);
                      onSeek(Math.max(0, Math.round(nextBar - 1)));
                    }}
                  >
                  {currentProject ? (
                    <>
                      <TimelineGrid
                        totalBars={timelineBarCount}
                        zoomLevel={zoomLevel}
                        gridSize={gridSize}
                        focusedSectionId={focusedSectionId}
                        arrangement={arrangement}
                        beatsPerBar={beatsPerBar}
                        beatUnit={beatUnit}
                      />
                      <TimeRuler
                        totalBars={timelineBarCount}
                        visibleBars={visibleBars}
                        zoomLevel={zoomLevel}
                        bpm={currentProject?.bpm ?? 120}
                        onSeek={(bar: number) => {
                          setFollowPlayheadEnabled(true);
                          onSeek(bar);
                        }}
                        arrangement={arrangement}
                        focusedSectionId={focusedSectionId}
                        onSectionFocus={setFocusedSection}
                        beatsPerBar={beatsPerBar}
                      />
                      <TimelineLoopOverlay
                        zoomLevel={zoomLevel}
                        trackAreaHeight={trackContentHeight}
                        beatsPerBar={beatsPerBar}
                      />
                      <TimelineProposalRangeOverlay
                        zoomLevel={zoomLevel}
                        trackAreaHeight={trackContentHeight}
                        beatsPerBar={beatsPerBar}
                      />
                      <div
                        className="absolute left-0 right-0"
                        style={{ top: RULER_HEIGHT_PX, height: trackAreaHeight, zIndex: 3 }}
                      >
                        {(moveState?.isDragging || resizeState) && (
                          <SnapGuides
                            ghostBarStart={moveState?.isDragging ? moveState.ghostStartBar : resizeState?.previewBarStart ?? 0}
                            ghostBarLength={moveState?.isDragging ? moveState.clipLength : resizeState?.previewBarLength ?? 1}
                            beatsPerBar={beatsPerBar}
                          />
                        )}
                        {libraryDropGhost ? (
                          <div
                            className="pointer-events-none absolute rounded-[3px] border border-dashed border-white/45 bg-white/[0.08]"
                            style={{
                              top:
                                libraryDropGhost.trackIndex === null
                                  ? tracks.length * TRACK_ROW_HEIGHT_PX + 4
                                  : libraryDropGhost.trackIndex * TRACK_ROW_HEIGHT_PX + 4,
                              height: TRACK_ROW_HEIGHT_PX - 8,
                              left: barToX(libraryDropGhost.barStart, zoomLevel, beatsPerBar),
                              width: Math.max(
                                8,
                                clipWidthPx(libraryDropGhost.lengthBars, zoomLevel, beatsPerBar)
                              )
                            }}
                          />
                        ) : null}
                        <TimelineClipsLayer
                        activeClipId={draggedClipId}
                        ghostClip={ghostClip}
                        ghostTrackId={moveState?.isDragging ? moveState.ghostTrackId : null}
                        selectedClipIds={selectedClipIds}
                        projectDurationBars={timelineBarCount}
                        tracks={visibleTrackSlice}
                          startIndex={visibleTracks.startIndex}
                          visibleBars={visibleBars}
                          zoomLevel={zoomLevel}
                          onAddClip={onAddClip}
                          onSeekBar={(barStart) => {
                            setFollowPlayheadEnabled(true);
                            onSeek(Math.max(0, Math.round(barStart - 1)));
                          }}
                          onLaneClearSelection={() => onSelectClip(null)}
                          onClipDoubleClick={(trackId, clipId) => {
                            onSelectClip(clipId, trackId, {});
                            openClipEditor(clipId, trackId);
                            requestAnimationFrame(() => {
                              document.querySelector<HTMLElement>('[data-editor-dock]')?.focus();
                            });
                          }}
                          onClipSelect={(clipId, trackId, ev) =>
                            onSelectClip(clipId, trackId, { shiftKey: ev.shiftKey })
                          }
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
                          onRubberBand={handleRubberBand}
                          onRubberBandMove={setMarquee}
                          onMoveClipStart={(pointerEvent, trackId, clip, clips) => {
                            if (pointerEvent.button !== 0) {
                              return;
                            }

                            if (pointerEvent.target instanceof HTMLElement && pointerEvent.target.closest('button')) {
                              return;
                            }

                            if (pointerEvent.shiftKey) {
                              onSelectClip(clip.id, trackId, { shiftKey: true });
                            } else if (!selectedClipIds.has(clip.id)) {
                              onSelectClip(clip.id, trackId, {});
                            }
                            setContextMenu(null);

                            const clipSpecs =
                              selectedClipIds.has(clip.id) && selectedClipIds.size > 0
                                ?                                     tracks
                                    .flatMap((t) =>
                                      trackClips(currentProject, t)
                                        .filter((c) => selectedClipIds.has(c.id))
                                        .map((c) => ({
                                          trackId: t.id,
                                          clipId: c.id,
                                          originStartBar: c.startBar
                                        }))
                                    )
                                : [{ trackId, clipId: clip.id, originStartBar: clip.startBar }];

                            const clipIndex = clips.findIndex((entry) => entry.id === clip.id);
                            const previousClip = clipIndex > 0 ? clips[clipIndex - 1] : undefined;
                            const nextClip = clipIndex >= 0 ? clips[clipIndex + 1] : undefined;

                            setMoveState({
                              primaryClipId: clip.id,
                              clipSpecs,
                              clipLength: clip.lengthBars,
                              ghostStartBar: clip.startBar,
                              ghostTrackId: trackId,
                              isDragging: false,
                              isDuplicate: pointerEvent.altKey,
                              maxBarStart: Math.max(
                                previousClip ? previousClip.startBar + previousClip.lengthBars : 1,
                                (nextClip ? nextClip.startBar : timelineBarCount + 1) - clip.lengthBars
                              ),
                              minBarStart: previousClip ? previousClip.startBar + previousClip.lengthBars : 1,
                              startBarStart: clip.startBar,
                              startPointerX: pointerEvent.clientX,
                              startPointerY: pointerEvent.clientY,
                              trackId
                            });
                          }}
                          roleGroupSeparatorTop={roleGroupSeparatorTop}
                          focusProject={currentProject}
                          focusedSectionId={focusedSectionId}
                          beatsPerBar={beatsPerBar}
                          onResizeClipStart={(edge, pointerEvent, trackId, clip, clips) => {
                            pointerEvent.preventDefault();
                            pointerEvent.stopPropagation();
                            onSelectClip(clip.id, trackId, {});
                            setContextMenu(null);

                            const clipIndex = clips.findIndex((entry) => entry.id === clip.id);
                            const previousClip = clipIndex > 0 ? clips[clipIndex - 1] : undefined;
                            const nextClip = clipIndex >= 0 ? clips[clipIndex + 1] : undefined;
                            const minBarStart = previousClip ? previousClip.startBar + previousClip.lengthBars : 1;
                            const maxEnd = nextClip ? nextClip.startBar : timelineBarCount + 1;
                            const minLen = resizeMinLength(false);
                            const maxBarStart = Math.max(minBarStart, maxEnd - minLen);
                            const maxBarLength = edge === 'start'
                              ? clip.startBar + clip.lengthBars - minBarStart
                              : maxEnd - clip.startBar;

                            setResizeState({
                              edge,
                              clipId: clip.id,
                              maxBarLength: Math.max(minLen, maxBarLength),
                              maxEnd,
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
                        project={currentProject}
                        zoomLevel={zoomLevel}
                        isPlaying={isPlaying}
                        contentWidthPx={timelineWidth}
                      />
                    </>
                  ) : null}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {contextMenu ? (
        <div
          data-clip-context-menu="true"
          className="fixed z-50 min-w-[180px] rounded-lg border border-white/8 bg-[#111317]/96 p-1 shadow-[0_14px_32px_rgba(0,0,0,0.42)] backdrop-blur"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={(event) => event.stopPropagation()}
        >
          {contextMenu.clipId ? (
            <>
              {[
                { label: 'Copy', action: 'copy' as const },
                { label: 'Cut', action: 'cut' as const },
                { label: 'Duplicate', action: 'duplicate' as const },
                { label: 'Split', action: 'split' as const },
                { label: 'Delete', action: 'delete' as const },
                { label: 'Make Unique', action: 'makeUnique' as const }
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
      {marquee ? (
        <div
          className="pointer-events-none fixed z-[80] border border-sky-400/70 bg-sky-400/15"
          style={{
            left: Math.min(marquee.startX, marquee.endX),
            top: Math.min(marquee.startY, marquee.endY),
            width: Math.abs(marquee.endX - marquee.startX),
            height: Math.abs(marquee.endY - marquee.startY)
          }}
          aria-hidden
        />
      ) : null}
    </div>
  );
}

interface BpmFieldProps {
  bpm: number;
  onChange: (bpm: number) => void;
}

function BpmField({ bpm, onChange }: BpmFieldProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [value, setValue] = useState(String(bpm));
  const inputRef = useRef<HTMLInputElement>(null);

  const handleBlur = () => {
    setIsEditing(false);
    const num = parseInt(value, 10);
    if (!isNaN(num) && num >= 40 && num <= 240 && num !== bpm) {
      onChange(num);
    } else {
      setValue(String(bpm));
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') handleBlur();
    else if (e.key === 'Escape') { setIsEditing(false); setValue(String(bpm)); }
  };

  if (isEditing) {
    return (
      <input
        ref={inputRef}
        type="number"
        min={40}
        max={240}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        className="h-6 w-12 rounded border border-white/8 bg-black/18 px-1 text-[10px] font-medium text-white outline-none"
        autoFocus
      />
    );
  }

  return (
    <button
      onClick={() => { setIsEditing(true); setValue(String(bpm)); setTimeout(() => inputRef.current?.select(), 0); }}
      className="flex h-8 items-center rounded-[6px] border border-white/8 bg-black/18 px-3 text-[10px] uppercase tracking-[0.18em] text-muted-foreground hover:border-white/20"
    >
      {bpm} BPM
    </button>
  );
}
