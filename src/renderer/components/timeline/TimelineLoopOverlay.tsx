import { useEffect, useRef, useState } from 'react';

import { useTimelineStore } from '@/hooks/useTimelineStore';
import { BEATS_PER_BAR, LANE_INSET_PX, barLengthToWidth, barToX, pixelsPerBar, RULER_HEIGHT_PX } from './timelineMath';

const DEFAULT_BEATS = BEATS_PER_BAR;

interface TimelineLoopOverlayProps {
  zoomLevel: number;
  trackAreaHeight: number;
  beatsPerBar?: number;
}

export function TimelineLoopOverlay({
  zoomLevel,
  trackAreaHeight,
  beatsPerBar = DEFAULT_BEATS
}: TimelineLoopOverlayProps) {
  const playbackLoop = useTimelineStore((s) => s.playbackLoop);
  const setPlaybackLoop = useTimelineStore((s) => s.setPlaybackLoop);

  const [drag, setDrag] = useState<'start' | 'end' | null>(null);
  const dragStartX = useRef(0);
  const dragStartLoop = useRef<{ startBar: number; endBar: number } | null>(null);

  useEffect(() => {
    if (!drag) {
      return;
    }

    const onMove = (e: PointerEvent) => {
      const loop = dragStartLoop.current;
      if (!loop) {
        return;
      }
      const barW = pixelsPerBar(zoomLevel, beatsPerBar);
      const deltaBars = Math.round((e.clientX - dragStartX.current) / barW);
      if (drag === 'start') {
        const next = Math.max(1, loop.startBar + deltaBars);
        if (next < loop.endBar) {
          setPlaybackLoop({ startBar: next, endBar: loop.endBar });
        }
      } else {
        const next = Math.max(loop.startBar + 1, loop.endBar + deltaBars);
        setPlaybackLoop({ startBar: loop.startBar, endBar: next });
      }
    };

    const onUp = () => {
      setDrag(null);
      dragStartLoop.current = null;
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [beatsPerBar, drag, zoomLevel, setPlaybackLoop]);

  if (!playbackLoop || trackAreaHeight <= 0) {
    return null;
  }

  const left = LANE_INSET_PX + barToX(playbackLoop.startBar, zoomLevel, beatsPerBar);
  const width = Math.max(
    pixelsPerBar(zoomLevel, beatsPerBar),
    barLengthToWidth(playbackLoop.endBar - playbackLoop.startBar, zoomLevel, beatsPerBar)
  );

  const onHandleDown = (edge: 'start' | 'end', e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragStartX.current = e.clientX;
    dragStartLoop.current = playbackLoop;
    setDrag(edge);
  };

  return (
    <div
      className="pointer-events-none absolute left-0 right-0"
      style={{ top: RULER_HEIGHT_PX, height: trackAreaHeight, zIndex: 2 }}
    >
      <div
        className="pointer-events-none absolute top-0 bottom-0 rounded-[2px] bg-emerald-500/[0.07] ring-1 ring-emerald-400/12"
        style={{ left: `${left}px`, width: `${width}px` }}
      />
      <button
        type="button"
        aria-label="Loop start"
        className="pointer-events-auto absolute top-0 bottom-0 w-1.5 cursor-ew-resize rounded-sm bg-emerald-400/30 opacity-90 hover:opacity-100"
        style={{ left: `${left - 2}px` }}
        onPointerDown={(e) => onHandleDown('start', e)}
      />
      <button
        type="button"
        aria-label="Loop end"
        className="pointer-events-auto absolute top-0 bottom-0 w-1.5 cursor-ew-resize rounded-sm bg-emerald-400/30 opacity-90 hover:opacity-100"
        style={{ left: `${left + width - 4}px` }}
        onPointerDown={(e) => onHandleDown('end', e)}
      />
    </div>
  );
}
