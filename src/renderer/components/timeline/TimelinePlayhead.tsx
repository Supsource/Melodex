import { memo, useEffect, useRef } from 'react';

import type { MusicProject } from '@common/types';

import { audioEngine } from '@/services/audioEngine';

import { LANE_INSET_PX, playheadXPx, projectBeatsPerBar } from './timelineMath';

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
  const beatsPerBar = projectBeatsPerBar(project);

  useEffect(() => {
    const element = playheadRef.current;

    if (!element) {
      return;
    }

    const renderPosition = (offsetBars: number) => {
      const raw = playheadXPx(offsetBars, zoomLevel, beatsPerBar);
      const left = LANE_INSET_PX + Math.max(0, Math.min(raw, Math.max(0, contentWidthPx - 1)));
      element.style.transform = `translateX(${left}px)`;
    };

    renderPosition(playheadBars);

    if (!isPlaying) {
      return;
    }

    let frameId = 0;

    const tick = () => {
      renderPosition(audioEngine.getPlayheadBars());
      frameId = window.requestAnimationFrame(tick);
    };

    frameId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(frameId);
    };
  }, [beatsPerBar, contentWidthPx, isPlaying, playheadBars, zoomLevel]);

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
