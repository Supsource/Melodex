import { useRef, useState } from 'react';
import { Repeat } from 'lucide-react';

import { useTimelineStore } from '@/hooks/useTimelineStore';
import { Button } from '@/components/ui/button';
import { pixelsPerBar, RULER_HEIGHT_PX } from './timelineMath';

interface LoopRegionProps {
  zoomLevel: number;
  scrollX: number;
}

export function LoopRegion({ zoomLevel, scrollX }: LoopRegionProps) {
  const loopEnabled = useTimelineStore((s) => s.loopEnabled);
  const loopStart = useTimelineStore((s) => s.loopStart);
  const loopEnd = useTimelineStore((s) => s.loopEnd);
  const setLoop = useTimelineStore((s) => s.setLoop);
  const setLoopRegion = useTimelineStore((s) => s.setLoopRegion);

  const [isDragging, setIsDragging] = useState<'start' | 'end' | 'region' | null>(null);
  const [dragStartX, setDragStartX] = useState(0);
  const [dragStartValues, setDragStartValues] = useState({ start: 0, end: 0 });

  const barWidth = pixelsPerBar(zoomLevel);

  const handleMouseDown = (type: 'start' | 'end' | 'region', e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(type);
    setDragStartX(e.clientX);
    setDragStartValues({ start: loopStart, end: loopEnd });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging) return;

    const deltaX = e.clientX - dragStartX;
    const deltaBars = Math.round(deltaX / barWidth);

    if (isDragging === 'start') {
      const newStart = Math.max(1, dragStartValues.start + deltaBars);
      if (newStart < loopEnd) {
        setLoopRegion(newStart, loopEnd);
      }
    } else if (isDragging === 'end') {
      const newEnd = dragStartValues.end + deltaBars;
      if (newEnd > loopStart) {
        setLoopRegion(loopStart, newEnd);
      }
    } else if (isDragging === 'region') {
      const newStart = Math.max(1, dragStartValues.start + deltaBars);
      const newEnd = dragStartValues.end + deltaBars;
      setLoopRegion(newStart, newEnd);
    }
  };

  const handleMouseUp = () => {
    setIsDragging(null);
  };

  const loopWidth = (loopEnd - loopStart) * barWidth;
  const loopLeft = (loopStart - 1) * barWidth;

  return (
    <div
      className="pointer-events-none absolute left-0 right-0 select-none"
      style={{ top: 0, height: RULER_HEIGHT_PX, zIndex: 15 }}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
    >
      <Button
        variant="ghost"
        size="sm"
        onClick={() => setLoop(!loopEnabled)}
        className={`pointer-events-auto absolute left-2 top-1/2 z-20 -translate-y-1/2 rounded-[4px] border px-1.5 py-0.5 text-[9px] uppercase tracking-wider ${
          loopEnabled
            ? 'border-[#7fba6a]/50 bg-[#7fba6a]/15 text-[#7fba6a]'
            : 'border-white/20 bg-black/20 text-muted-foreground hover:text-foreground'
        }`}
        title={loopEnabled ? 'Disable loop' : 'Enable loop'}
      >
        <Repeat className="mr-1 size-2.5" />
        Loop
      </Button>

      {loopEnabled && (
        <>
          <div
            className="pointer-events-auto absolute top-1/2 h-4 -translate-y-1/2 cursor-ew-resize rounded-sm bg-[#7fba6a]/25"
            style={{
              left: `${loopLeft}px`,
              width: `${loopWidth}px`,
              marginLeft: 40
            }}
            onMouseDown={(e) => handleMouseDown('region', e)}
          >
            <div
              className="absolute -left-1 top-0 h-full w-2 cursor-ew-resize rounded-sm bg-[#7fba6a]/40 hover:bg-[#7fba6a]/60"
              onMouseDown={(e) => handleMouseDown('start', e)}
            />
            <div
              className="absolute -right-1 top-0 h-full w-2 cursor-ew-resize rounded-sm bg-[#7fba6a]/40 hover:bg-[#7fba6a]/60"
              onMouseDown={(e) => handleMouseDown('end', e)}
            />
            <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-[#7fba6a]/40" />
          </div>

          <span
            className="pointer-events-none absolute top-1/2 -translate-y-1/2 text-[9px] text-[#7fba6a]/70"
            style={{
              left: `${loopLeft + loopWidth / 2 + 40}px`,
              transform: 'translateX(-50%)'
            }}
          >
            {loopStart}-{loopEnd}
          </span>
        </>
      )}
    </div>
  );
}
