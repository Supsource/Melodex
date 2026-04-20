import { useMemo } from 'react';

import { normalizeArrangement } from '@common/project';
import type { MusicProject } from '@common/types';
import { BEATS_PER_BAR, LANE_INSET_PX, PX_PER_BEAT, RULER_HEIGHT_PX } from './timelineMath';

interface TimelineGridProps {
  project: MusicProject;
  totalBars: number;
  zoomLevel: number;
}

const BAR_LINE_COLOR = 'rgba(255,255,255,0.15)';
const BEAT_LINE_COLOR = 'rgba(255,255,255,0.05)';
const BACKGROUND_COLOR = '#0e0e0e';

const SECTION_HIGHLIGHT_COLORS: Record<string, string> = {
  intro: 'rgba(255,255,255,0)',
  verse: 'rgba(132, 164, 220, 0.08)',
  chorus: 'rgba(164, 214, 134, 0.08)',
  bridge: 'rgba(233, 189, 124, 0.08)',
  outro: 'rgba(255,255,255,0)',
  build: 'rgba(255, 180, 100, 0.08)',
  break: 'rgba(100, 180, 220, 0.08)'
};

export function TimelineGrid({ project, totalBars, zoomLevel }: TimelineGridProps) {
  const pixelsPerBeat = PX_PER_BEAT * zoomLevel;
  const totalBeats = totalBars * BEATS_PER_BAR;
  const timelineWidth = totalBeats * pixelsPerBeat;
  
  const beats = useMemo(
    () => Array.from({ length: totalBeats }, (_, index) => index),
    [totalBeats]
  );
  
  const arrangement = useMemo(() => normalizeArrangement(project), [project]);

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
        
        return (
          <div
            key={section.id}
            className="absolute"
            style={{
              left: `${sectionStartBeat * pixelsPerBeat}px`,
              top: `${RULER_HEIGHT_PX}px`,
              width: `${Math.max(pixelsPerBeat, sectionLengthBeats * pixelsPerBeat)}px`,
              bottom: 0,
              background: `linear-gradient(180deg, ${SECTION_HIGHLIGHT_COLORS[section.type] || 'rgba(255,255,255,0)'}, rgba(0,0,0,0))`
            }}
          />
        );
      })}

      {beats.map((beatIndex) => {
        const isBar = beatIndex % BEATS_PER_BAR === 0;
        const x = beatIndex * pixelsPerBeat;
        
        return (
          <div
            key={`beat-${beatIndex}`}
            className="absolute inset-y-0"
            style={{
              left: `${x}px`,
              width: '1px',
              backgroundColor: isBar ? BAR_LINE_COLOR : BEAT_LINE_COLOR
            }}
          />
        );
      })}
    </div>
  );
}
