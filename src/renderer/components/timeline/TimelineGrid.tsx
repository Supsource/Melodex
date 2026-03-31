import type { CSSProperties } from 'react';

import type { MusicProject } from '@common/types';

import {
  GridResolution,
  getAdaptiveGridResolution,
  LANE_INSET_PX,
  pixelsPerBar,
  pixelsPerBeat,
  pixelsPerStep
} from './timelineMath';

interface TimelineGridProps {
  project: MusicProject;
  viewportWidth: number;
  zoomLevel: number;
}

export function TimelineGrid({ project, viewportWidth, zoomLevel }: TimelineGridProps) {
  const barWidth = pixelsPerBar(zoomLevel);
  const beatWidth = pixelsPerBeat(project, zoomLevel);
  const stepWidth = pixelsPerStep(project, zoomLevel);
  const resolution = getAdaptiveGridResolution(project, zoomLevel, viewportWidth);

  const style = {
    '--timeline-bar-width': `${barWidth}px`,
    '--timeline-beat-width': `${beatWidth}px`,
    '--timeline-step-width': `${stepWidth}px`,
    '--timeline-lane-inset': `${LANE_INSET_PX}px`,
    '--timeline-alt-bar-width': `${barWidth * 2}px`
  } as CSSProperties;

  const backgroundLayers = [
    'repeating-linear-gradient(to right, rgba(255,255,255,0.02) 0, rgba(255,255,255,0.02) var(--timeline-bar-width), rgba(255,255,255,0.035) var(--timeline-bar-width), rgba(255,255,255,0.035) var(--timeline-alt-bar-width))',
    'repeating-linear-gradient(to right, rgba(255,255,255,0.35) 0, rgba(255,255,255,0.35) 1.5px, transparent 1.5px, transparent var(--timeline-bar-width))'
  ];
  const backgroundPositions = ['0 0', '0 0'];

  if (resolution === GridResolution.BEAT || resolution === GridResolution.HALF_BEAT || resolution === GridResolution.QUARTER_BEAT) {
    backgroundLayers.push(
      'repeating-linear-gradient(to right, rgba(255,255,255,0.15) 0, rgba(255,255,255,0.15) 1px, transparent 1px, transparent var(--timeline-beat-width))'
    );
    backgroundPositions.push(`${beatWidth}px 0`);
  }

  if (resolution === GridResolution.HALF_BEAT) {
    backgroundLayers.push(
      'repeating-linear-gradient(to right, rgba(255,255,255,0.05) 0, rgba(255,255,255,0.05) 1px, transparent 1px, transparent calc(var(--timeline-beat-width) / 2))'
    );
    backgroundPositions.push(`${beatWidth / 2}px 0`);
  }

  if (resolution === GridResolution.QUARTER_BEAT) {
    backgroundLayers.push(
      'repeating-linear-gradient(to right, rgba(255,255,255,0.05) 0, rgba(255,255,255,0.05) 1px, transparent 1px, transparent var(--timeline-step-width))'
    );
    backgroundPositions.push(`${stepWidth}px 0`);
  }

  return (
    <div
      className="absolute inset-y-0 border-l border-white/8"
      style={{
        ...style,
        left: `${LANE_INSET_PX}px`,
        width: `calc(100% - ${LANE_INSET_PX}px)`,
        backgroundImage: backgroundLayers.join(','),
        backgroundPosition: backgroundPositions.join(','),
        zIndex: 0
      }}
    />
  );
}
