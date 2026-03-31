import type { MusicProject } from '@common/types';

import { LANE_INSET_PX, pixelsPerBar } from './timelineMath';

interface TimelinePlayheadProps {
  playheadBars: number;
  project: MusicProject;
  zoomLevel: number;
}

export function TimelinePlayhead({
  playheadBars,
  project,
  zoomLevel
}: TimelinePlayheadProps) {
  const maxPosition = project.durationBars * pixelsPerBar(zoomLevel);
  const left = Math.max(
    LANE_INSET_PX,
    Math.min(LANE_INSET_PX + maxPosition, LANE_INSET_PX + playheadBars * pixelsPerBar(zoomLevel))
  );

  return (
    <div
      className="pointer-events-none absolute inset-y-0 z-30 w-px bg-[linear-gradient(180deg,rgba(127,224,125,0),rgba(127,224,125,0.95),rgba(127,224,125,0))] shadow-[0_0_12px_rgba(127,224,125,0.42)]"
      style={{ left: `${left}px` }}
    />
  );
}
