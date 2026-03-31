import type { CSSProperties } from 'react';

import type { MusicProject } from '@common/types';

import {
  GridResolution,
  getAdaptiveGridResolution,
  LANE_INSET_PX,
  pixelsPerBar,
  pixelsPerBeat,
  pixelsPerGridStep,
  STEPS_PER_BEAT
} from './timelineMath';

interface TimelineGridProps {
  project: MusicProject;
  viewportWidth: number;
  zoomLevel: number;
}

/**
 * Three-tier grid overlay:
 *
 *  Bar lines  → strong white (0.35 opacity, 1.5 px)
 *  Beat lines → medium white (0.15 opacity, 1 px)   — every 4 steps
 *  Step lines → faint  white (0.05 opacity, 1 px)   — every step (16th note)
 *
 * Step lines are only drawn at sufficient zoom to avoid visual noise.
 */
export function TimelineGrid({ project, viewportWidth, zoomLevel }: TimelineGridProps) {
  const barWidth = pixelsPerBar(zoomLevel);
  const beatWidth = pixelsPerBeat(project, zoomLevel);

  // Fixed 16-step grid step width (always 1/16 of a bar, independent of time sig)
  const stepWidth = pixelsPerGridStep(zoomLevel);

  const resolution = getAdaptiveGridResolution(project, zoomLevel, viewportWidth);

  const style = {
    '--timeline-bar-width': `${barWidth}px`,
    '--timeline-beat-width': `${beatWidth}px`,
    '--timeline-step-width': `${stepWidth}px`,
    '--timeline-lane-inset': `${LANE_INSET_PX}px`,
    '--timeline-alt-bar-width': `${barWidth * 2}px`
  } as CSSProperties;

  // Layer 1: alternating bar shading
  const backgroundLayers: string[] = [
    'repeating-linear-gradient(to right, rgba(255,255,255,0.02) 0, rgba(255,255,255,0.02) var(--timeline-bar-width), rgba(255,255,255,0.035) var(--timeline-bar-width), rgba(255,255,255,0.035) var(--timeline-alt-bar-width))',
    // Layer 2: Bar lines — strong
    'repeating-linear-gradient(to right, rgba(255,255,255,0.35) 0, rgba(255,255,255,0.35) 1.5px, transparent 1.5px, transparent var(--timeline-bar-width))'
  ];
  const backgroundPositions: string[] = ['0 0', '0 0'];

  // Layer 3: Beat lines — medium (every STEPS_PER_BEAT steps = 1 beat)
  if (resolution === GridResolution.BEAT || resolution === GridResolution.HALF_BEAT || resolution === GridResolution.QUARTER_BEAT) {
    backgroundLayers.push(
      'repeating-linear-gradient(to right, rgba(255,255,255,0.16) 0, rgba(255,255,255,0.16) 1px, transparent 1px, transparent var(--timeline-beat-width))'
    );
    backgroundPositions.push(`${beatWidth}px 0`);
  }

  // Layer 4: Half-beat lines (every 2 steps)
  if (resolution === GridResolution.HALF_BEAT) {
    backgroundLayers.push(
      'repeating-linear-gradient(to right, rgba(255,255,255,0.055) 0, rgba(255,255,255,0.055) 1px, transparent 1px, transparent calc(var(--timeline-beat-width) / 2))'
    );
    backgroundPositions.push(`${beatWidth / 2}px 0`);
  }

  // Layer 5: Step lines — faint (every sixteenth note, i.e. every stepWidth px)
  // Only render when each step is wide enough to be useful (≥ 5px apart).
  if (resolution === GridResolution.QUARTER_BEAT && stepWidth >= 5) {
    backgroundLayers.push(
      'repeating-linear-gradient(to right, rgba(255,255,255,0.045) 0, rgba(255,255,255,0.045) 1px, transparent 1px, transparent var(--timeline-step-width))'
    );
    // Offset by one step so lines fall between beats, not on them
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

// Re-export STEPS_PER_BEAT so consumers don't need to import timelineMath separately
export { STEPS_PER_BEAT };
