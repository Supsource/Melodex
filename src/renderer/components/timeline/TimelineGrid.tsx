import { useMemo } from 'react';

import type { GridSize } from '@/hooks/useTimelineStore';
import type { Section } from '@common/types';
import {
  adaptiveGridStepBars,
  BEATS_PER_BAR,
  LANE_INSET_PX,
  MAX_VISIBLE_GRID_LINES,
  pixelsPerBar,
  pixelsPerBeatZoom,
  barToX,
  barLengthToWidth,
  RULER_HEIGHT_PX
} from './timelineMath';

interface TimelineGridProps {
  totalBars: number;
  zoomLevel: number;
  gridSize: GridSize;
  focusedSectionId: string | null;
  arrangement: Section[];
  beatsPerBar?: number;
  beatUnit?: number;
}

const BACKGROUND_COLOR = 'var(--timeline-grid-bg, #0f1216)';

const SECTION_HIGHLIGHT_COLORS: Record<string, string> = {
  intro: 'var(--timeline-section-intro)',
  verse: 'var(--timeline-section-verse)',
  chorus: 'var(--timeline-section-chorus)',
  bridge: 'var(--timeline-section-bridge)',
  outro: 'var(--timeline-section-outro)',
  build: 'var(--timeline-section-build)',
  break: 'var(--timeline-section-break)'
};

const MIN_PIXEL_STEP_FOR_FINE_GRID = 6;

const BAR_LINE = 'rgba(255,255,255,0.16)';
const BEAT_LINE = 'rgba(255,255,255,0.065)';
const SUB_LINE = 'rgba(255,255,255,0.032)';
const SECTION_DIVIDER = 'rgba(255,255,255,0.14)';

export function TimelineGrid({
  totalBars,
  zoomLevel,
  focusedSectionId,
  arrangement,
  beatsPerBar = BEATS_PER_BAR
}: TimelineGridProps) {
  const pixelsPerBeat = pixelsPerBeatZoom(zoomLevel);
  const pxPerBar = pixelsPerBar(zoomLevel, beatsPerBar);
  const zoomStepBars = adaptiveGridStepBars(pxPerBar);
  const zoomStepBeats = Math.max(1 / 1024, zoomStepBars * beatsPerBar);
  const beatBars = 1 / Math.max(1, beatsPerBar);

  const pixelsPerBarLane = pxPerBar;
  const totalBeats = totalBars * beatsPerBar;
  const timelineWidth = pixelsPerBarLane * totalBars;

  type Tier = 'bar' | 'beat' | 'fine';
  const rank: Record<Tier, number> = { bar: 3, beat: 2, fine: 1 };

  const verticalLines = useMemo(() => {
    const linesByBeat = new Map<number, Tier>();

    const mark = (beatPos: number, tier: Tier) => {
      const rounded = Math.round(beatPos * 10000) / 10000;
      const prev = linesByBeat.get(rounded);
      if (!prev || rank[tier] > rank[prev]) {
        linesByBeat.set(rounded, tier);
      }
    };

    for (let bt = 0; bt <= totalBeats + 1e-6; bt += beatsPerBar) {
      mark(bt, 'bar');
    }

    if (zoomStepBars <= beatBars + 1e-9) {
      for (let bt = 0; bt <= totalBeats + 1e-6; bt += 1) {
        const rounded = Math.round(bt * 10000) / 10000;
        const mod = ((rounded % beatsPerBar) + beatsPerBar) % beatsPerBar;
        if (mod > 1e-4) {
          mark(rounded, 'beat');
        }
      }
    }

    const finePx = zoomStepBeats * pixelsPerBeat;
    if (zoomStepBars < 1 - 1e-9 && finePx >= MIN_PIXEL_STEP_FOR_FINE_GRID) {
      const step = zoomStepBeats;
      const maxK = Math.min(Math.ceil(totalBeats / step) + 2, MAX_VISIBLE_GRID_LINES * 8);
      for (let k = 0; k < maxK; k += 1) {
        const b = k * step;
        if (b > totalBeats + 1e-5) break;
        const rounded = Math.round(b * 10000) / 10000;
        mark(rounded, 'fine');
      }
    }

    const lines: { x: number; color: string }[] = [];
    for (const [rounded, tier] of [...linesByBeat.entries()].sort((a, c) => a[0] - c[0])) {
      const x = barLengthToWidth(rounded / beatsPerBar, zoomLevel, beatsPerBar);
      if (x > timelineWidth + 1) continue;
      const color =
        tier === 'bar' ? BAR_LINE : tier === 'beat' ? BEAT_LINE : SUB_LINE;
      lines.push({ x, color });
    }

    return lines;
  }, [beatBars, beatsPerBar, pixelsPerBeat, timelineWidth, totalBeats, zoomLevel, zoomStepBars, zoomStepBeats]);

  const sectionBoundaries = useMemo(() => {
    const sorted = [...arrangement].sort((a, c) => a.startBar - c.startBar);
    return sorted
      .filter((_, index) => index > 0)
      .map((section) => ({
        id: `div-${section.id}`,
        x: barToX(section.startBar, zoomLevel, beatsPerBar)
      }));
  }, [arrangement, beatsPerBar, zoomLevel]);

  return (
    <div
      className="pointer-events-none absolute inset-y-0 overflow-hidden"
      style={{
        left: `${LANE_INSET_PX}px`,
        width: `${timelineWidth}px`,
        zIndex: 0,
        backgroundColor: BACKGROUND_COLOR
      }}
    >
      {arrangement.map((section) => {
        const sectionStartX = barToX(section.startBar, zoomLevel, beatsPerBar);
        const sectionWidth = Math.max(
          pixelsPerBeat,
          barLengthToWidth(section.length, zoomLevel, beatsPerBar)
        );
        const dimmed = Boolean(focusedSectionId && focusedSectionId !== section.id);

        return (
          <div
            key={section.id}
            className="absolute"
            style={{
              left: `${sectionStartX}px`,
              top: `${RULER_HEIGHT_PX}px`,
              width: `${sectionWidth}px`,
              bottom: 0,
              backgroundColor: SECTION_HIGHLIGHT_COLORS[section.type] ?? 'rgba(255,255,255,0.035)',
              opacity: dimmed ? 0.5 : 1
            }}
          />
        );
      })}

      {verticalLines.map((line, index) => (
        <div
          key={`vline-${index}-${line.x}`}
          className="absolute inset-y-0"
          style={{
            left: `${line.x}px`,
            width: '1px',
            backgroundColor: line.color
          }}
        />
      ))}

      {sectionBoundaries.map((div) => (
        <div
          key={div.id}
          className="absolute"
          style={{
            left: `${div.x}px`,
            top: `${RULER_HEIGHT_PX}px`,
            bottom: 0,
            width: '1px',
            backgroundColor: SECTION_DIVIDER
          }}
        />
      ))}
    </div>
  );
}
