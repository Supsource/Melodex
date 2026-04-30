import { memo, useEffect, useRef } from 'react';

import type { MusicProject } from '@common/types';

import { audioEngine } from '@/services/audioEngine';

import { LANE_INSET_PX, projectBeatsPerBar, PX_PER_BEAT } from './timelineMath';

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
  const pixelsPerBeat = PX_PER_BEAT * zoomLevel;
  const beatsPerBar = projectBeatsPerBar(project);
  const maxBeats = (project.durationBars ?? 16) * beatsPerBar;
  const maxPosition = maxBeats * pixelsPerBeat;

  useEffect(() => {
    const element = playheadRef.current;

    if (!element) {
      return;
    }

    const renderPosition = (bars: number) => {
      const beats = bars * beatsPerBar;
      const left = Math.max(
        LANE_INSET_PX,
        Math.min(LANE_INSET_PX + maxPosition, LANE_INSET_PX + beats * pixelsPerBeat)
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
  }, [beatsPerBar, isPlaying, maxPosition, pixelsPerBeat, playheadBars, project, zoomLevel]);

  return (
    <div
      ref={playheadRef}
      className="pointer-events-none absolute inset-y-0 z-30 will-change-transform"
      style={{
        width: 2,
        backgroundColor: 'var(--accent, #9fd18a)',
        boxShadow: '0 0 4px rgba(0,0,0,0.35)',
        borderRadius: 1
      }}
    />
  );
});
