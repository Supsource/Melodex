import { useMemo } from 'react';

import { getTrackClips } from '@common/tracks';
import type { ArrangementSection, MusicProject } from '@common/types';
import { LANE_INSET_PX, RULER_HEIGHT_PX, pixelsPerBar } from './timelineMath';

interface TimelineGridProps {
  project: MusicProject;
  zoomLevel: number;
}

interface SectionRange {
  endBar: number;
  section: ArrangementSection;
  startBar: number;
}

const SECTION_HIGHLIGHT_COLORS: Record<ArrangementSection, string> = {
  intro: 'rgba(255,255,255,0)',
  verse: 'rgba(132, 164, 220, 0.08)',
  chorus: 'rgba(164, 214, 134, 0.08)',
  bridge: 'rgba(233, 189, 124, 0.08)',
  outro: 'rgba(255,255,255,0)'
};

function sectionPriority(section: ArrangementSection): number {
  switch (section) {
    case 'chorus':
      return 3;
    case 'bridge':
      return 2;
    case 'verse':
      return 1;
    default:
      return 0;
  }
}

function deriveSectionRanges(project: MusicProject): SectionRange[] {
  const coverage = new Map<number, Map<ArrangementSection, number>>();

  project.tracks.forEach((track) => {
    getTrackClips(track).forEach((clip) => {
      const startBar = Math.max(1, Math.round(clip.startBar));
      const endBar = Math.min(project.durationBars, startBar + Math.max(1, Math.round(clip.lengthBars)) - 1);

      for (let bar = startBar; bar <= endBar; bar += 1) {
        const counts = coverage.get(bar) ?? new Map<ArrangementSection, number>();
        counts.set(clip.section, (counts.get(clip.section) ?? 0) + 1);
        coverage.set(bar, counts);
      }
    });
  });

  const ranges: SectionRange[] = [];
  let activeRange: SectionRange | null = null;

  for (let bar = 1; bar <= project.durationBars; bar += 1) {
    const counts = coverage.get(bar);
    const section = counts
      ? [...counts.entries()].sort((left, right) => {
          if (right[1] !== left[1]) {
            return right[1] - left[1];
          }

          return sectionPriority(right[0]) - sectionPriority(left[0]);
        })[0]?.[0] ?? null
      : null;

    if (!section) {
      activeRange = null;
      continue;
    }

    if (activeRange && activeRange.section === section && activeRange.endBar === bar - 1) {
      activeRange.endBar = bar;
      continue;
    }

    activeRange = { section, startBar: bar, endBar: bar };
    ranges.push(activeRange);
  }

  return ranges.filter((range) => range.section === 'verse' || range.section === 'chorus' || range.section === 'bridge');
}

export function TimelineGrid({ project, zoomLevel }: TimelineGridProps) {
  const barWidth = pixelsPerBar(zoomLevel);
  const beatWidth = barWidth / 4;
  const totalWidth = project.durationBars * barWidth;
  const showBeatLines = beatWidth >= 18;
  const bars = useMemo(
    () => Array.from({ length: project.durationBars }, (_, index) => index + 1),
    [project.durationBars]
  );
  const sectionRanges = useMemo(() => deriveSectionRanges(project), [project]);

  return (
    <div className="absolute inset-y-0 overflow-hidden" style={{ left: `${LANE_INSET_PX}px`, width: `${totalWidth}px`, zIndex: 0 }}>
      <div className="absolute inset-y-0 left-0 w-px bg-white/[0.35]" />

      {sectionRanges.map((range) => (
        <div
          key={`${range.section}-${range.startBar}-${range.endBar}`}
          className="absolute"
          style={{
            left: `${(range.startBar - 1) * barWidth}px`,
            top: `${RULER_HEIGHT_PX}px`,
            width: `${Math.max(barWidth, (range.endBar - range.startBar + 1) * barWidth)}px`,
            bottom: 0,
            background: `linear-gradient(180deg, ${SECTION_HIGHLIGHT_COLORS[range.section]}, rgba(0,0,0,0))`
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
                backgroundColor: 'rgba(255,255,255,0.35)'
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
                      backgroundColor: 'rgba(255,255,255,0.08)'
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
