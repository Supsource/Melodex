import { useMemo } from 'react';

import type { GridSize } from '@/hooks/useTimelineStore';
import type { Section } from '@common/types';
import {
  BEATS_PER_BAR,
  LANE_INSET_PX,
  PX_PER_BEAT,
  RULER_HEIGHT_PX
} from './timelineMath';

interface TimelineGridProps {
  totalBars: number;
  zoomLevel: number;
  gridSize: GridSize;
  focusedSectionId: string | null;
  arrangement: Section[];
}

const BACKGROUND_COLOR = '#0e0e0e';

const SECTION_HIGHLIGHT_COLORS: Record<string, string> = {
  intro: 'rgba(148, 163, 184, 0.1)',
  verse: 'rgba(96, 165, 250, 0.1)',
  chorus: 'rgba(74, 222, 128, 0.1)',
  bridge: 'rgba(251, 191, 36, 0.09)',
  outro: 'rgba(148, 163, 184, 0.08)',
  build: 'rgba(251, 146, 60, 0.1)',
  break: 'rgba(56, 189, 248, 0.09)'
};

const BAR_LINE = 'rgba(255,255,255,0.22)';
const BEAT_LINE = 'rgba(255,255,255,0.1)';
const SUB_LINE = 'rgba(255,255,255,0.045)';
const SECTION_DIVIDER = 'rgba(255,255,255,0.18)';

function lineColorForBeatPosition(beatPos: number): string {
  const modBar = beatPos % BEATS_PER_BAR;
  if (Math.abs(modBar) < 1e-4 || Math.abs(modBar - BEATS_PER_BAR) < 1e-4) {
    return BAR_LINE;
  }
  const modBeat = beatPos % 1;
  if (Math.abs(modBeat) < 1e-4 || Math.abs(modBeat - 1) < 1e-4) {
    return BEAT_LINE;
  }
  return SUB_LINE;
}

export function TimelineGrid({
  totalBars,
  zoomLevel,
  gridSize,
  focusedSectionId,
  arrangement
}: TimelineGridProps) {
  const pixelsPerBeat = PX_PER_BEAT * zoomLevel;
  const pixelsPerBar = BEATS_PER_BAR * pixelsPerBeat;
  const totalBeats = totalBars * BEATS_PER_BAR;
  const timelineWidth = totalBeats * pixelsPerBeat;

  const stepBeats = Math.max(1 / 64, gridSize * BEATS_PER_BAR);
  const minStepPx = stepBeats * pixelsPerBeat;
  const renderStepBeats = minStepPx < 2 ? Math.max(stepBeats, 1) : stepBeats;

  const verticalLines = useMemo(() => {
    const lines: { x: number; color: string }[] = [];
    for (let b = 0; b <= totalBeats + 1e-6; b += renderStepBeats) {
      const rounded = Math.round(b * 10000) / 10000;
      const x = rounded * pixelsPerBeat;
      if (x > timelineWidth + 1) {
        break;
      }
      lines.push({ x, color: lineColorForBeatPosition(rounded) });
    }
    return lines;
  }, [pixelsPerBeat, renderStepBeats, timelineWidth, totalBeats]);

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
        const sectionStartBeat = (section.startBar - 1) * BEATS_PER_BAR;
        const sectionLengthBeats = section.length * BEATS_PER_BAR;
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
              background: `linear-gradient(180deg, ${SECTION_HIGHLIGHT_COLORS[section.type] || 'rgba(255,255,255,0.06)'}, rgba(0,0,0,0))`,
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
