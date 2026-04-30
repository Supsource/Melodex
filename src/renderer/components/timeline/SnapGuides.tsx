import { useTimelineStore } from '@/hooks/useTimelineStore';
import { barToX, BEATS_PER_BAR, pixelsPerBar } from './timelineMath';

interface SnapGuidesProps {
  ghostBarStart: number;
  ghostBarLength?: number;
  rawBarStart?: number;
  beatsPerBar?: number;
}

export function SnapGuides({
  ghostBarStart,
  ghostBarLength = 1,
  rawBarStart,
  beatsPerBar = BEATS_PER_BAR
}: SnapGuidesProps) {
  const zoomLevel = useTimelineStore((s) => s.zoomLevel);

  const ghostX = barToX(ghostBarStart, zoomLevel, beatsPerBar);
  const ghostEndX = barToX(ghostBarStart + ghostBarLength, zoomLevel, beatsPerBar);

  const rawX = rawBarStart !== undefined ? barToX(rawBarStart, zoomLevel, beatsPerBar) : undefined;
  
  const showStartGuide = rawX !== undefined && Math.abs(rawX - ghostX) > 2;
  
  const barWidth = pixelsPerBar(zoomLevel, beatsPerBar);
  const numGridLines = Math.ceil(ghostBarStart + ghostBarLength) + 2;
  
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {showStartGuide && rawX !== undefined && (
        <div
          className="absolute top-0 bottom-0 w-px bg-[rgba(148,163,184,0.55)] opacity-75"
          style={{ left: rawX }}
        />
      )}
      
      <div
        className="absolute top-0 bottom-0 w-px bg-[rgba(226,232,240,0.65)] shadow-[inset_-1px_0_0_rgba(0,0,0,0.2)]"
        style={{ left: ghostX }}
      />
      
      <div
        className="absolute top-0 bottom-0 w-px bg-[rgba(226,232,240,0.65)] shadow-[inset_-1px_0_0_rgba(0,0,0,0.2)]"
        style={{ left: ghostEndX }}
      />
      
      <svg
        className="absolute inset-0 h-full w-full"
        style={{ opacity: 0.15 }}
      >
        {Array.from({ length: Math.max(0, numGridLines) }, (_, i) => i + 1).map((bar) => {
          const x = (bar - 1) * barWidth;
          return (
            <line
              key={bar}
              x1={x}
              y1={0}
              x2={x}
              y2="100%"
              stroke="rgba(148, 163, 184, 0.35)"
              strokeWidth="1"
              strokeDasharray="4 4"
            />
          );
        })}
      </svg>
    </div>
  );
}