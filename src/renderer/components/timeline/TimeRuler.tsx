import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { Section } from '@common/types';
import { useTimelineStore } from '@/hooks/useTimelineStore';
import type { PlaybackLoopRegion } from '@/hooks/useTimelineStore';

import {
  BEATS_PER_BAR,
  LANE_INSET_PX,
  PX_PER_BEAT,
  RULER_BAR_NUMBERS_ROW_PX,
  RULER_BAR_ROW_PX,
  RULER_HEIGHT_PX,
  RULER_SECTION_STRIP_PX,
  RULER_TIME_ROW_PX,
  clampPlaybackLoopRegion,
  xToBar,
  xToBarPosition,
  type VisibleBarRange
} from './timelineMath';

const DRAG_PX = 6;
const MIN_BAR_LABEL_WIDTH_PX = 40;

function formatMmSs(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

interface TimeRulerProps {
  totalBars: number;
  visibleBars: VisibleBarRange;
  zoomLevel: number;
  bpm: number;
  onSeek: (bar: number) => void;
  arrangement: Section[];
  focusedSectionId: string | null;
  onSectionFocus: (sectionId: string | null) => void;
  beatsPerBar?: number;
}

export function TimeRuler({
  totalBars,
  visibleBars,
  zoomLevel,
  bpm,
  onSeek,
  arrangement,
  focusedSectionId,
  onSectionFocus,
  beatsPerBar = BEATS_PER_BAR
}: TimeRulerProps) {
  const playbackLoop = useTimelineStore((s) => s.playbackLoop);
  const setPlaybackLoop = useTimelineStore((s) => s.setPlaybackLoop);

  const barRowRef = useRef<HTMLDivElement | null>(null);
  const [dragPreview, setDragPreview] = useState<PlaybackLoopRegion | null>(null);
  const dragPreviewRef = useRef<PlaybackLoopRegion | null>(null);

  const pointerActive = useRef(false);
  const loopDragging = useRef(false);
  const shiftEndOnly = useRef(false);
  const loopFixedStart = useRef(1);
  const anchorBar = useRef(1);
  const anchorBarFloat = useRef(1);
  const startClientX = useRef(0);

  const pixelsPerBeat = PX_PER_BEAT * zoomLevel;
  const totalBeats = totalBars * beatsPerBar;
  const totalWidth = totalBeats * pixelsPerBeat;
  const barWidth = beatsPerBar * pixelsPerBeat;
  const showBeatTicks = pixelsPerBeat >= 18;

  const barLabelEvery = useMemo(
    () => Math.max(1, Math.ceil(MIN_BAR_LABEL_WIDTH_PX / Math.max(barWidth, 1))),
    [barWidth]
  );

  const secondsPerBeat = 60 / Math.max(bpm, 1);

  const visibleBarNumbers = Array.from(
    { length: Math.max(0, visibleBars.endBar - visibleBars.startBar + 1) },
    (_, index) => visibleBars.startBar + index
  );

  const labeledBars = useMemo(
    () => visibleBarNumbers.filter((b) => (b - 1) % barLabelEvery === 0),
    [visibleBarNumbers, barLabelEvery]
  );

  const clientXToBar = useCallback(
    (clientX: number, rect: DOMRect) => {
      const x = clientX - rect.left;
      return Math.max(1, Math.min(totalBars, xToBar(x, zoomLevel, beatsPerBar)));
    },
    [beatsPerBar, totalBars, zoomLevel]
  );

  const clientXToBarFloat = useCallback(
    (clientX: number, rect: DOMRect) => {
      const x = clientX - rect.left;
      return Math.max(1, Math.min(totalBars + 1, xToBarPosition(x, zoomLevel, beatsPerBar)));
    },
    [beatsPerBar, totalBars, zoomLevel]
  );

  useEffect(() => {
    dragPreviewRef.current = dragPreview;
  }, [dragPreview]);

  useEffect(() => {
    const onUp = () => {
      if (!pointerActive.current) {
        return;
      }
      pointerActive.current = false;

      if (loopDragging.current && dragPreviewRef.current) {
        const clamped = clampPlaybackLoopRegion(
          dragPreviewRef.current.startBar,
          dragPreviewRef.current.endBar,
          totalBars
        );
        setPlaybackLoop(clamped);
      } else if (!loopDragging.current) {
        onSeek(Math.max(0, anchorBarFloat.current - 1));
      }

      loopDragging.current = false;
      dragPreviewRef.current = null;
      setDragPreview(null);
    };

    const onMove = (e: PointerEvent) => {
      if (!pointerActive.current || !barRowRef.current) {
        return;
      }
      const rect = barRowRef.current.getBoundingClientRect();
      const dx = Math.abs(e.clientX - startClientX.current);
      if (!loopDragging.current && dx > DRAG_PX) {
        loopDragging.current = true;
      }
      if (loopDragging.current) {
        const b = clientXToBarFloat(e.clientX, rect);
        if (shiftEndOnly.current) {
          const lo = loopFixedStart.current;
          const endBar = Math.max(lo + 1, Math.ceil(b));
          const region: PlaybackLoopRegion = { startBar: lo, endBar: Math.min(totalBars + 1, endBar) };
          const clamped = clampPlaybackLoopRegion(region.startBar, region.endBar, totalBars);
          dragPreviewRef.current = clamped;
          setDragPreview(clamped);
        } else {
          const a = anchorBarFloat.current;
          const lo = Math.min(a, b);
          const hi = Math.max(a, b);
          const raw: PlaybackLoopRegion = { startBar: Math.floor(lo), endBar: Math.min(totalBars + 1, Math.ceil(hi)) };
          const region =
            raw.endBar <= raw.startBar
              ? { startBar: raw.startBar, endBar: Math.min(totalBars + 1, raw.startBar + 1) }
              : raw;
          const clamped = clampPlaybackLoopRegion(region.startBar, region.endBar, totalBars);
          dragPreviewRef.current = clamped;
          setDragPreview(clamped);
        }
      }
    };

    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    window.addEventListener('pointermove', onMove);
    return () => {
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('pointermove', onMove);
    };
  }, [clientXToBar, clientXToBarFloat, onSeek, playbackLoop, setPlaybackLoop, totalBars]);

  const handleBarRowPointerDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    if (e.button !== 0 || !barRowRef.current) {
      return;
    }
    if (e.altKey) {
      setPlaybackLoop(null);
      return;
    }
    const rect = barRowRef.current.getBoundingClientRect();
    pointerActive.current = true;
    loopDragging.current = false;
    startClientX.current = e.clientX;
    const at = Math.max(1, Math.min(totalBars + 1, clientXToBarFloat(e.clientX, rect)));
    anchorBarFloat.current = at;

    if (e.shiftKey && playbackLoop) {
      shiftEndOnly.current = true;
      loopFixedStart.current = playbackLoop.startBar;
    } else {
      shiftEndOnly.current = false;
      anchorBar.current = Math.round(at);
    }
  };

  const handleBarRowDoubleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setPlaybackLoop(null);
  };

  const loopDraw = dragPreview ?? playbackLoop;
  const loopLeftPx = loopDraw ? (loopDraw.startBar - 1) * barWidth : 0;
  const loopWidthPx = loopDraw ? Math.max(barWidth, (loopDraw.endBar - loopDraw.startBar) * barWidth) : 0;

  return (
    <div
      className="sticky top-0 z-20 border-b border-[var(--timeline-border-subtle,rgba(255,255,255,0.06))] bg-[var(--timeline-header-column,#15181d)]"
      style={{ height: RULER_HEIGHT_PX }}
    >
      <div
        className="absolute"
        style={{
          left: `${LANE_INSET_PX}px`,
          width: `${totalWidth}px`,
          top: 0,
          height: RULER_SECTION_STRIP_PX
        }}
      >
        {arrangement.map((section) => {
          const sectionStartBeat = (section.startBar - 1) * beatsPerBar;
          const sectionWidthBeats = section.length * beatsPerBar;
          const left = sectionStartBeat * pixelsPerBeat;
          const width = Math.max(pixelsPerBeat, sectionWidthBeats * pixelsPerBeat);
          const isFocused = focusedSectionId === section.id;

          return (
            <button
              key={section.id}
              type="button"
              title={`Highlight ${section.type}`}
              onClick={(ev) => {
                ev.stopPropagation();
                onSectionFocus(focusedSectionId === section.id ? null : section.id);
              }}
              className={`absolute top-0 flex h-full items-center overflow-hidden border-r border-white/[0.07] pl-1.5 pr-1 text-left transition-colors ${
                isFocused
                  ? 'bg-white/[0.10] text-foreground'
                  : 'bg-white/[0.04] text-foreground/80 hover:bg-white/[0.07]'
              }`}
              style={{
                left: `${left}px`,
                width: `${width}px`
              }}
            >
              <span className="truncate text-[11px] font-semibold uppercase tracking-[0.12em]">{section.type}</span>
            </button>
          );
        })}
      </div>

      <div
        ref={barRowRef}
        role="presentation"
        className="absolute cursor-default"
        style={{
          left: `${LANE_INSET_PX}px`,
          width: `${totalWidth}px`,
          top: RULER_SECTION_STRIP_PX,
          height: RULER_BAR_ROW_PX
        }}
        onPointerDown={handleBarRowPointerDown}
        onDoubleClick={handleBarRowDoubleClick}
        title="Click to seek · drag to set loop · Shift+drag adjusts loop end · Alt-click or double-click to clear loop"
      >
        {loopDraw ? (
          <div
            className="pointer-events-none absolute top-0 bottom-0 rounded-sm bg-emerald-500/[0.11] ring-1 ring-emerald-400/20"
            style={{
              left: `${loopLeftPx}px`,
              width: `${loopWidthPx}px`
            }}
          />
        ) : null}

        {Array.from({ length: totalBars }, (_, index) => {
          const barNumber = index + 1;
          const barStartBeat = index * beatsPerBar;
          const barStartX = barStartBeat * pixelsPerBeat;
          return (
            <div
              key={`bg-${barNumber}`}
              className="pointer-events-none absolute top-0 bottom-0 border-l border-white/[0.07]"
              style={{ left: `${barStartX}px`, width: `${barWidth}px` }}
            >
              {showBeatTicks
                ? Array.from({ length: Math.max(0, beatsPerBar - 1) }, (_, i) => i + 1).map((beat) => {
                    const beatX = beat * pixelsPerBeat;
                    return (
                      <div
                        key={`tick-${barNumber}-${beat}`}
                        className="absolute w-px bg-white/[0.06]"
                        style={{ left: `${beatX}px`, top: 1, height: `${RULER_BAR_NUMBERS_ROW_PX - 2}px` }}
                      />
                    );
                  })
                : null}
            </div>
          );
        })}

        {labeledBars.map((barNumber) => {
          const barStartBeat = (barNumber - 1) * beatsPerBar;
          const barStartX = barStartBeat * pixelsPerBeat;
          const timeSec = (barNumber - 1) * beatsPerBar * secondsPerBeat;

          return (
            <div
              key={`num-${barNumber}`}
              className="pointer-events-none absolute left-0 top-0 flex flex-col"
              style={{
                left: `${barStartX}px`,
                width: `${barWidth * barLabelEvery}px`,
                height: RULER_BAR_ROW_PX
              }}
            >
              <div
                className="relative shrink-0 border-b border-white/[0.05]"
                style={{ height: RULER_BAR_NUMBERS_ROW_PX }}
              >
                <span className="absolute left-2 top-1 text-[12px] font-medium text-foreground/88">{barNumber}</span>
              </div>
              <div className="flex flex-1 items-start" style={{ height: RULER_TIME_ROW_PX }}>
                <span className="absolute left-2 top-0.5 font-mono text-[10px] text-muted-foreground/85">
                  {formatMmSs(timeSec)}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
