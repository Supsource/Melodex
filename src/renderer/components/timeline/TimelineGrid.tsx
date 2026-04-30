import { useMemo } from 'react';

import type { GridSize } from '@/hooks/useTimelineStore';
import type { Section } from '@common/types';
import {
  BEATS_PER_BAR,
  LANE_INSET_PX,
  MAX_VISIBLE_GRID_LINES,
  PX_PER_BEAT,
  RULER_HEIGHT_PX
} from './timelineMath';

interface TimelineGridProps {
  totalBars: number;
  zoomLevel: number;
  gridSize: GridSize;
  focusedSectionId: string | null;
  arrangement: Section[];
  beatsPerBar?: number;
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

/** Match arrangement hierarchy to ruler tick density (see TimeRuler.showBeatTicks). */
const MIN_PIXELS_PER_BEAT_FOR_BEAT_LINES = 18;
const MIN_PIXEL_STEP_FOR_FINE_GRID = 7;

const BAR_LINE = 'rgba(255,255,255,0.16)';
const BEAT_LINE = 'rgba(255,255,255,0.065)';
const SUB_LINE = 'rgba(255,255,255,0.032)';
const SECTION_DIVIDER = 'rgba(255,255,255,0.14)';

export function TimelineGrid({
  totalBars,
  zoomLevel,
  gridSize,
  focusedSectionId,
  arrangement,
  beatsPerBar = BEATS_PER_BAR
}: TimelineGridProps) {
  const pixelsPerBeat = PX_PER_BEAT * zoomLevel;
  const pixelsPerBar = beatsPerBar * pixelsPerBeat;
  const totalBeats = totalBars * beatsPerBar;
  const timelineWidth = totalBeats * pixelsPerBeat;

  /** Edit snap size in beats (unchanged semantics elsewhere — only rendering). */
  const fineStepBeats = Math.max(1 / 64, gridSize * beatsPerBar);
  const fineStepPx = fineStepBeats * pixelsPerBeat;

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

    if (pixelsPerBeat >= MIN_PIXELS_PER_BEAT_FOR_BEAT_LINES) {
      for (let bt = 0; bt <= totalBeats + 1e-6; bt += 1) {
        const rounded = Math.round(bt * 10000) / 10000;
        const mod = ((rounded % beatsPerBar) + beatsPerBar) % beatsPerBar;
        if (mod > 1e-4) {
          mark(rounded, 'beat');
        }
      }
    }

    if (fineStepPx >= MIN_PIXEL_STEP_FOR_FINE_GRID) {
      const maxK = Math.min(
        Math.ceil(totalBeats / fineStepBeats) + 2,
        MAX_VISIBLE_GRID_LINES * 3
      );
      for (let k = 0; k < maxK; k++) {
        const b = k * fineStepBeats;
        if (b > totalBeats + 1e-5) break;
        const rounded = Math.round(b * 10000) / 10000;
        mark(rounded, 'fine');
      }
    }

    const lines: { x: number; color: string }[] = [];
    for (const [rounded, tier] of [...linesByBeat.entries()].sort((a, c) => a[0] - c[0])) {
      const x = rounded * pixelsPerBeat;
      if (x > timelineWidth + 1) continue;
      const color =
        tier === 'bar' ? BAR_LINE : tier === 'beat' ? BEAT_LINE : SUB_LINE;
      lines.push({ x, color });
    }

    return lines;
  }, [beatsPerBar, fineStepBeats, fineStepPx, pixelsPerBeat, timelineWidth, totalBeats]);

  const sectionBoundaries = useMemo(() => {
    const sorted = [...arrangement].sort((a, c) => a.startBar - c.startBar);
    return sorted
      .filter((_, index) => index > 0)
      .map((section) => ({
        id: `div-${section.id}`,
        x: (section.startBar - 1) * pixelsPerBar
      }));
  }, [arrangement, pixelsPerBar]);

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
        const sectionStartBeat = (section.startBar - 1) * beatsPerBar;
        const sectionLengthBeats = section.length * beatsPerBar;
        const dimmed = Boolean(focusedSectionId && focusedSectionId !== section.id);

        return (
          <div
            key={section.id}
            className="absolute"
            style={{
              left: `${sectionStartBeat * pixelsPerBeat}px`,
              top: `${RULER_HEIGHT_PX}px`,
              width: `${Math.max(pixelsPerBeat, sectionLengthBeats * pixelsPerBeat)}px`,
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
