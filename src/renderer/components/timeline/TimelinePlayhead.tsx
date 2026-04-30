import { memo, useEffect, useRef } from 'react';

import type { MusicProject } from '@common/types';

import { audioEngine } from '@/services/audioEngine';

import { BEATS_PER_BAR, LANE_INSET_PX, PX_PER_BEAT, RULER_HEIGHT_PX } from './timelineMath';
import { accent, hexToRgba } from './timelineTheme';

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
  const maxBeats = (project.durationBars ?? 16) * BEATS_PER_BAR;
  const maxPosition = maxBeats * pixelsPerBeat;

  useEffect(() => {
    const element = playheadRef.current;

    if (!element) {
      return;
    }

    const renderPosition = (bars: number) => {
      const beats = bars * BEATS_PER_BAR;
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
  }, [isPlaying, playheadBars, project, zoomLevel, pixelsPerBeat, maxPosition]);

  return (
    <div
      ref={playheadRef}
      className="pointer-events-none absolute inset-y-0 z-30 will-change-transform"
      style={{ width: 2 }}
    >
      <div
        className="absolute inset-y-0"
        style={{
          width: 1.5,
          left: 0,
          background: accent.blueBright,
          boxShadow: `0 0 8px ${hexToRgba(accent.blueBright, 0.55)}`
        }}
      />
      {/* Triangle indicator that hooks under the ruler */}
      <div
        className="absolute"
        style={{
          top: RULER_HEIGHT_PX - 8,
          left: -5,
          width: 0,
          height: 0,
          borderLeft: '6px solid transparent',
          borderRight: '6px solid transparent',
          borderTop: `8px solid ${accent.blueBright}`
        }}
      />
    </div>
  );
});
