import { useTimelineStore } from '@/hooks/useTimelineStore';
import { barToX, pixelsPerBar } from './timelineMath';

interface SnapGuidesProps {
  ghostBarStart: number;
  ghostBarLength?: number;
  rawBarStart?: number;
}

export function SnapGuides({ ghostBarStart, ghostBarLength = 1, rawBarStart }: SnapGuidesProps) {
  const zoomLevel = useTimelineStore((s) => s.zoomLevel);
  
  const ghostX = barToX(ghostBarStart, zoomLevel);
  const ghostEndX = barToX(ghostBarStart + ghostBarLength, zoomLevel);
  
  const rawX = rawBarStart !== undefined ? barToX(rawBarStart, zoomLevel) : undefined;
  
  const showStartGuide = rawX !== undefined && Math.abs(rawX - ghostX) > 2;
  
  const barWidth = pixelsPerBar(zoomLevel);
  const numGridLines = Math.ceil(ghostBarStart + ghostBarLength) + 2;
  
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {showStartGuide && rawX !== undefined && (
        <div
          className="absolute top-0 bottom-0 w-px"
          style={{
            left: rawX,
            background: 'repeating-linear-gradient(180deg, #6366f1 0px, #6366f1 4px, transparent 4px, transparent 8px)',
            opacity: 0.6
          }}
        />
      )}
      
      <div
        className="absolute top-0 bottom-0 w-px"
        style={{
          left: ghostX,
          background: '#6366f1',
          boxShadow: '0 0 6px 1px rgba(99, 102, 241, 0.5)'
        }}
      />
      
      <div
        className="absolute top-0 bottom-0 w-px"
        style={{
          left: ghostEndX,
          background: '#6366f1',
          boxShadow: '0 0 6px 1px rgba(99, 102, 241, 0.5)'
        }}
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
              stroke="#6366f1"
              strokeWidth="1"
              strokeDasharray="4 4"
            />
          );
        })}
      </svg>
    </div>
  );
}