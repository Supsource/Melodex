import { useMemo } from 'react';

import { normalizeArrangement } from '@common/project';
import type { ArrangementSection, MusicProject, Section } from '@common/types';
import { LANE_INSET_PX, RULER_HEIGHT_PX, pixelsPerBar } from './timelineMath';

interface TimelineGridProps {
  project: MusicProject;
  totalBars: number;
  zoomLevel: number;
}

const SECTION_HIGHLIGHT_COLORS: Record<ArrangementSection, string> = {
  intro: 'rgba(255,255,255,0)',
  verse: 'rgba(132, 164, 220, 0.08)',
  chorus: 'rgba(164, 214, 134, 0.08)',
  bridge: 'rgba(233, 189, 124, 0.08)',
  outro: 'rgba(255,255,255,0)',
  build: 'rgba(255, 180, 100, 0.08)',
  break: 'rgba(100, 180, 220, 0.08)'
}

export function TimelineGrid({ project, totalBars, zoomLevel }: TimelineGridProps) {
  const barWidth = pixelsPerBar(zoomLevel);
  const beatWidth = barWidth / 4;
  const subWidth = beatWidth / 4;
  const totalWidth = totalBars * barWidth;
  const showBeatLines = beatWidth >= 12;
  const showSubdivisions = subWidth >= 6;
  const bars = useMemo(
    () => Array.from({ length: totalBars }, (_, index) => index + 1),
    [totalBars]
  );
  const arrangement = useMemo(() => normalizeArrangement(project), [project]);

  return (
    <div 
      className="pointer-events-none absolute inset-y-0 overflow-hidden" 
      style={{ left: `${LANE_INSET_PX}px`, width: `${totalWidth}px`, zIndex: 0 }}
    >
      <div className="absolute inset-y-0 left-0 w-px bg-white/[0.12]" />

      {arrangement.map((section) => (
        <div
          key={section.id}
          className="absolute"
          style={{
            left: `${(section.startBar - 1) * barWidth}px`,
            top: `${RULER_HEIGHT_PX}px`,
            width: `${Math.max(barWidth, section.length * barWidth)}px`,
            bottom: 0,
            background: `linear-gradient(180deg, ${SECTION_HIGHLIGHT_COLORS[section.type]}, rgba(0,0,0,0))`
          }}
        />
      ))}

      {bars.map((bar) => {
        const barStart = (bar - 1) * barWidth;

        return (
          <div key={`bar-${bar}`}>
            <div
              className="absolute inset-y-0"
              style={{
                left: `${barStart}px`,
                width: '1px',
                backgroundColor: 'rgba(255,255,255,0.12)'
              }}
            />
            {showBeatLines
              ? [1, 2, 3].map((beat) => (
                  <div
                    key={`beat-${bar}-${beat}`}
                    className="absolute inset-y-0"
                    style={{
                      left: `${barStart + beat * beatWidth}px`,
                      width: '1px',
                      backgroundColor: 'rgba(255,255,255,0.06)'
                    }}
                  />
                ))
              : null}
            {showSubdivisions && showBeatLines
              ? [0.25, 0.5, 0.75].map((fraction) => (
                  <div
                    key={`sub-${bar}-${fraction}`}
                    className="absolute inset-y-0"
                    style={{
                      left: `${barStart + fraction * barWidth}px`,
                      width: '1px',
                      backgroundColor: 'rgba(255,255,255,0.02)'
                    }}
                  />
                ))
              : null}
          </div>
        );
      })}
    </div>
  );
}
