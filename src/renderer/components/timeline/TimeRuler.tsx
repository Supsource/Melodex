import type { MusicProject } from '@common/types';

import {
  BEATS_PER_BAR,
  LANE_INSET_PX,
  PX_PER_BEAT,
  type VisibleBarRange
} from './timelineMath';

interface TimeRulerProps {
  project: MusicProject;
  totalBars: number;
  visibleBars: VisibleBarRange;
  zoomLevel: number;
  onSeek: (bar: number) => void;
}

export function TimeRuler({
  project,
  totalBars,
  visibleBars,
  zoomLevel,
  onSeek
}: TimeRulerProps) {
  const pixelsPerBeat = PX_PER_BEAT * zoomLevel;
  const totalBeats = totalBars * BEATS_PER_BAR;
  const totalWidth = totalBeats * pixelsPerBeat;
  const barWidth = BEATS_PER_BAR * pixelsPerBeat;
  const showBeatTicks = pixelsPerBeat >= 18;

  const visibleBarNumbers = Array.from(
    { length: Math.max(0, visibleBars.endBar - visibleBars.startBar + 1) },
    (_, index) => visibleBars.startBar + index
  );

  return (
    <div className="sticky top-0 z-20 h-11 border-b border-white/6 bg-[linear-gradient(180deg,#1a1d21,#14171a)]">
      <div
        className="absolute inset-y-0"
        style={{
          left: `${LANE_INSET_PX}px`,
          width: `${totalWidth}px`
        }}
      >
        {visibleBarNumbers.map((barNumber) => {
          const barStartBeat = (barNumber - 1) * BEATS_PER_BAR;
          const barStartX = barStartBeat * pixelsPerBeat;
          
          return (
            <button
              key={barNumber}
              type="button"
              onClick={() => onSeek(barNumber - 1)}
              className="group absolute top-0 h-full border-none bg-transparent p-0 text-left"
              style={{
                left: `${barStartX}px`,
                width: `${barWidth}px`
              }}
            >
              <div className="absolute inset-y-0 left-0 w-px bg-white/[0.25] transition group-hover:bg-white/[0.4]" />
              {showBeatTicks
                ? [1, 2, 3].map((beat) => {
                    const beatX = beat * pixelsPerBeat;
                    return (
                      <div
                        key={`ruler-beat-${barNumber}-${beat}`}
                        className="absolute top-4 bottom-0 w-px bg-white/[0.05]"
                        style={{ left: `${beatX}px` }}
                      />
                    );
                  })
                : null}
              <span className="pointer-events-none absolute left-2 top-1.5 text-[12px] font-medium text-foreground/90 transition group-hover:text-foreground">
                {barNumber}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}