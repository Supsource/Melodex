import { memo, useEffect, useRef } from 'react';

import { getProjectLength } from '@common/project';
import type { MusicProject } from '@common/types';

import { audioEngine } from '@/services/audioEngine';

import { LANE_INSET_PX, pixelsPerBar } from './timelineMath';

interface TimelinePlayheadProps {
  playheadBars: number;
  project: MusicProject;
  zoomLevel: number;
  isPlaying: boolean;
}

export const TimelinePlayhead = memo(function TimelinePlayhead({
  playheadBars,
  project,
  zoomLevel,
  isPlaying
}: TimelinePlayheadProps) {
  const playheadRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const element = playheadRef.current;

    if (!element) {
      return;
    }

    const maxPosition = getProjectLength(project) * pixelsPerBar(zoomLevel);

    const renderPosition = (bars: number) => {
      const left = Math.max(
        LANE_INSET_PX,
        Math.min(LANE_INSET_PX + maxPosition, LANE_INSET_PX + bars * pixelsPerBar(zoomLevel))
      );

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
  }, [isPlaying, playheadBars, project, zoomLevel]);

  return (
    <div
      ref={playheadRef}
      className="pointer-events-none absolute inset-y-0 z-30 w-px bg-[linear-gradient(180deg,rgba(127,224,125,0),rgba(127,224,125,0.95),rgba(127,224,125,0))] shadow-[0_0_12px_rgba(127,224,125,0.42)] will-change-transform"
    />
  );
});
