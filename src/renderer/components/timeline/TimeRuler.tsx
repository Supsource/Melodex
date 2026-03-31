import type { MusicProject } from '@common/types';

import {
  LANE_INSET_PX,
  type VisibleBarRange,
  parseTimeSignature,
  pixelsPerBar
} from './timelineMath';

interface TimeRulerProps {
  project: MusicProject;
  visibleBars: VisibleBarRange;
  zoomLevel: number;
  onSeek: (bar: number) => void;
}

export function TimeRuler({
  project,
  visibleBars: _visibleBars,
  zoomLevel,
  onSeek
}: TimeRulerProps) {
  const signature = parseTimeSignature(project.timeSignature);
  const barWidth = pixelsPerBar(zoomLevel);
  const totalBars = project.durationBars;
  const totalWidth = totalBars * barWidth;

  return (
    <div className="sticky top-0 z-20 h-11 border-b border-white/6 bg-[linear-gradient(180deg,#1d2024,#17191d)]">
      <div
        className="absolute inset-y-0"
        style={{
          left: `${LANE_INSET_PX}px`,
          width: `${totalWidth}px`
        }}
      >
        {Array.from({ length: totalBars }, (_, index) => {
          const barNumber = index + 1;

          return (
            <button
              key={barNumber}
              type="button"
              onClick={() => onSeek(barNumber - 1)}
              className="group absolute top-0 h-full border-none bg-transparent p-0 text-left"
              style={{
                left: `${index * barWidth}px`,
                width: `${barWidth}px`
              }}
            >
              <div className="absolute inset-y-0 left-0 w-px bg-white/8 transition group-hover:bg-white/18" />
              <div className="pointer-events-none absolute left-0 top-1/2 flex -translate-y-1/2 flex-col">
                <span className="text-[11px] font-medium text-foreground/84 transition group-hover:text-foreground">
                  {String(barNumber).padStart(2, '0')}
                </span>
                <span className="text-[8px] uppercase tracking-[0.2em] text-muted-foreground">
                  {signature.beatsPerBar}/{signature.beatUnit}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
