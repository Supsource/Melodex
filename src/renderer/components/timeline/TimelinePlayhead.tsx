import { memo, useEffect, useRef } from 'react';

import { clipLocalPlayheadBar, type TimelineClipPick } from '@common/midiSchedule';
import type { MusicProject } from '@common/types';

import { audioEngine } from '@/services/audioEngine';

import { LANE_INSET_PX, playheadXPx, projectBeatsPerBar } from './timelineMath';

type PlayheadFrameListener = (bars: number) => void;

const playheadFrameListeners = new Set<PlayheadFrameListener>();
let sharedPlayheadFrameId = 0;

function stopSharedPlayheadClock(): void {
  if (sharedPlayheadFrameId) {
    window.cancelAnimationFrame(sharedPlayheadFrameId);
    sharedPlayheadFrameId = 0;
  }
}

function tickSharedPlayheadClock(): void {
  if (playheadFrameListeners.size === 0) {
    stopSharedPlayheadClock();
    return;
  }
  const bars = audioEngine.getPlayheadBars();
  for (const listener of playheadFrameListeners) {
    listener(bars);
  }
  sharedPlayheadFrameId = window.requestAnimationFrame(tickSharedPlayheadClock);
}

function subscribePlayheadFrames(listener: PlayheadFrameListener): () => void {
  playheadFrameListeners.add(listener);
  if (!sharedPlayheadFrameId) {
    sharedPlayheadFrameId = window.requestAnimationFrame(tickSharedPlayheadClock);
  }
  return () => {
    playheadFrameListeners.delete(listener);
    if (playheadFrameListeners.size === 0) {
      stopSharedPlayheadClock();
    }
  };
}

interface TimelinePlayheadProps {
  playheadBars: number;
  project: MusicProject;
  zoomLevel: number;
  isPlaying: boolean;
  /** Total timeline content width in px (for clamping the head). */
  contentWidthPx: number;
}

export const TimelinePlayhead = memo(function TimelinePlayhead({
  playheadBars,
  project,
  zoomLevel,
  isPlaying,
  contentWidthPx
}: TimelinePlayheadProps) {
  const playheadRef = useRef<HTMLDivElement | null>(null);
  const zoomRef = useRef(zoomLevel);
  const widthRef = useRef(contentWidthPx);
  const beatsPerBarRef = useRef(projectBeatsPerBar(project));
  zoomRef.current = zoomLevel;
  widthRef.current = contentWidthPx;
  beatsPerBarRef.current = projectBeatsPerBar(project);

  useEffect(() => {
    const element = playheadRef.current;
    if (!element || isPlaying) {
      return;
    }

    const raw = playheadXPx(playheadBars, zoomRef.current, beatsPerBarRef.current);
    const left = LANE_INSET_PX + Math.max(0, Math.min(raw, Math.max(0, widthRef.current - 1)));
    element.style.transform = `translateX(${left}px)`;
  }, [isPlaying, playheadBars, zoomLevel, contentWidthPx, project]);

  useEffect(() => {
    const element = playheadRef.current;
    if (!element || !isPlaying) {
      return;
    }

    const renderPosition = (offsetBars: number) => {
      const raw = playheadXPx(offsetBars, zoomRef.current, beatsPerBarRef.current);
      const left = LANE_INSET_PX + Math.max(0, Math.min(raw, Math.max(0, widthRef.current - 1)));
      element.style.transform = `translateX(${left}px)`;
    };

    return subscribePlayheadFrames(renderPosition);
  }, [isPlaying]);

  return (
    <div
      ref={playheadRef}
      className="pointer-events-none absolute inset-y-0 z-30 will-change-transform"
      style={{
        width: 1,
        backgroundColor: 'rgba(255,255,255,0.92)',
        boxShadow: '0 0 8px rgba(255,255,255,0.35)',
        borderRadius: 0
      }}
    />
  );
});

/** Clip-local playhead. Moves with transform + RAF; does not setState. */
export const ClipLocalPlayhead = memo(function ClipLocalPlayhead({
  clip,
  clipId,
  clipLen,
  pixelsPerBar,
  isPlaying,
  clipPreviewClipId
}: {
  clip: TimelineClipPick;
  clipId: string;
  clipLen: number;
  pixelsPerBar: number;
  isPlaying: boolean;
  clipPreviewClipId: string | null;
}) {
  const playheadRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const element = playheadRef.current;
    if (!element) {
      return;
    }

    const apply = (bars: number) => {
      const local = clipLocalPlayheadBar(clip, bars, isPlaying, clipPreviewClipId, clipId);
      if (local == null) {
        element.style.display = 'none';
        return;
      }
      const x = Math.min(Math.max(0, local), clipLen) * pixelsPerBar;
      element.style.display = 'block';
      element.style.transform = `translateX(${x}px)`;
    };

    const live = isPlaying || clipPreviewClipId === clipId;
    if (!live) {
      apply(0);
      return;
    }

    return subscribePlayheadFrames(apply);
  }, [clip, clipId, clipLen, clipPreviewClipId, isPlaying, pixelsPerBar]);

  return (
    <div
      ref={playheadRef}
      className="pointer-events-none absolute top-0 bottom-0 z-[6] w-px bg-white/90 will-change-transform"
      style={{ display: 'none', left: 0 }}
      aria-hidden
    />
  );
});
