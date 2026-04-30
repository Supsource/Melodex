import { useCallback, useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';

import type { Section } from '@common/types';
import { useTimelineStore } from '@/hooks/useTimelineStore';
import type { PlaybackLoopRegion } from '@/hooks/useTimelineStore';

import {
  BEATS_PER_BAR,
  LANE_INSET_PX,
  PX_PER_BEAT,
  RULER_BAR_ROW_PX,
  RULER_HEIGHT_PX,
  RULER_SECTION_STRIP_PX,
  xToBar,
  xToBarPosition,
  type VisibleBarRange
} from './timelineMath';
import { accent, hexToRgba, sectionTint, surface, text, typography } from './timelineTheme';

const DRAG_PX = 6;
/** AI activity that finished within this window glows in the section strip. */
const AI_GLOW_TTL_MS = 8000;

interface TimeRulerProps {
  totalBars: number;
  visibleBars: VisibleBarRange;
  zoomLevel: number;
  currentPlayhead: number;
  onSeek: (bar: number) => void;
  arrangement: Section[];
  focusedSectionId: string | null;
  onSectionFocus: (sectionId: string | null) => void;
  onSectionGenerate?: (sectionId: string) => void;
}

export function TimeRuler({
  totalBars,
  visibleBars,
  zoomLevel,
  currentPlayhead,
  onSeek,
  arrangement,
  focusedSectionId,
  onSectionFocus,
  onSectionGenerate
}: TimeRulerProps) {
  const playbackLoop = useTimelineStore((s) => s.playbackLoop);
  const setPlaybackLoop = useTimelineStore((s) => s.setPlaybackLoop);
  const lastAiEditAt = useTimelineStore((s) => s.lastAiEditAt);
  const aiHighlightCutoffIso = useTimelineStore((s) => s.aiHighlightCutoffIso);

  const barRowRef = useRef<HTMLDivElement | null>(null);
  const [dragPreview, setDragPreview] = useState<PlaybackLoopRegion | null>(null);
  const dragPreviewRef = useRef<PlaybackLoopRegion | null>(null);
  const [, setNowTick] = useState(0);

  const pointerActive = useRef(false);
  const loopDragging = useRef(false);
  const anchorBar = useRef(1);
  const startClientX = useRef(0);

  const pixelsPerBeat = PX_PER_BEAT * zoomLevel;
  const totalBeats = totalBars * BEATS_PER_BAR;
  const totalWidth = totalBeats * pixelsPerBeat;
  const barWidth = BEATS_PER_BAR * pixelsPerBeat;
  const showBeatTicks = pixelsPerBeat >= 18;

  const visibleBarNumbers = Array.from(
    { length: Math.max(0, visibleBars.endBar - visibleBars.startBar + 1) },
    (_, index) => visibleBars.startBar + index
  );

  const aiActive = (() => {
    if (typeof lastAiEditAt !== 'number') return false;
    if (aiHighlightCutoffIso) {
      const cutoff = Date.parse(aiHighlightCutoffIso);
      if (Number.isFinite(cutoff) && lastAiEditAt <= cutoff) return false;
    }
    return Date.now() - lastAiEditAt < AI_GLOW_TTL_MS;
  })();

  // Force a re-render when the AI glow window expires so the sparkle fades out.
  useEffect(() => {
    if (!aiActive || typeof lastAiEditAt !== 'number') return undefined;
    const remaining = Math.max(250, AI_GLOW_TTL_MS - (Date.now() - lastAiEditAt));
    const timer = window.setTimeout(() => setNowTick((value) => value + 1), remaining);
    return () => window.clearTimeout(timer);
  }, [aiActive, lastAiEditAt]);

  const clientXToBar = useCallback(
    (clientX: number, rect: DOMRect) => {
      const x = clientX - rect.left;
      return Math.max(1, Math.min(totalBars, xToBar(x, zoomLevel)));
    },
    [totalBars, zoomLevel]
  );

  const clientXToBarFloat = useCallback(
    (clientX: number, rect: DOMRect) => {
      const x = clientX - rect.left;
      return Math.max(1, Math.min(totalBars + 1, xToBarPosition(x, zoomLevel)));
    },
    [totalBars, zoomLevel]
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
        setPlaybackLoop(dragPreviewRef.current);
      } else if (!loopDragging.current) {
        onSeek(anchorBar.current - 1);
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
        const b = clientXToBar(e.clientX, rect);
        const a = anchorBar.current;
        const lo = Math.min(a, b);
        const hi = Math.max(a, b);
        const region: PlaybackLoopRegion = { startBar: lo, endBar: Math.min(totalBars + 1, hi + 1) };
        dragPreviewRef.current = region;
        setDragPreview(region);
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
  }, [clientXToBar, clientXToBarFloat, onSeek, setPlaybackLoop, totalBars]);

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
    anchorBar.current = Math.round(clientXToBarFloat(e.clientX, rect));
  };

  const handleBarRowDoubleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setPlaybackLoop(null);
  };

  const loopDraw = dragPreview ?? playbackLoop;
  const loopLeftPx = loopDraw ? (loopDraw.startBar - 1) * barWidth : 0;
  const loopWidthPx = loopDraw ? Math.max(barWidth, (loopDraw.endBar - loopDraw.startBar) * barWidth) : 0;
  const currentBarFloor = Math.max(1, Math.floor(currentPlayhead));

  return (
    <div
      className="sticky top-0 z-20 border-b"
      style={{
        height: RULER_HEIGHT_PX,
        borderColor: surface.hairline,
        background: `linear-gradient(180deg, ${surface.s2}, ${surface.s0})`
      }}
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
          const sectionStartBeat = (section.startBar - 1) * BEATS_PER_BAR;
          const sectionWidthBeats = section.length * BEATS_PER_BAR;
          const left = sectionStartBeat * pixelsPerBeat;
          const width = Math.max(pixelsPerBeat, sectionWidthBeats * pixelsPerBeat);
          const isFocused = focusedSectionId === section.id;
          const tint = sectionTint[section.type] ?? '#3a3f48';

          return (
            <div
              key={section.id}
              className="absolute top-0 h-full"
              style={{ left: `${left}px`, width: `${width}px` }}
            >
              <button
                type="button"
                title={`Highlight ${section.type}`}
                onClick={(ev) => {
                  ev.stopPropagation();
                  onSectionFocus(focusedSectionId === section.id ? null : section.id);
                }}
                className="relative flex h-full w-full items-center overflow-hidden border-r pl-2 pr-2 text-left transition-colors"
                style={{
                  borderColor: surface.hairline,
                  background: isFocused ? hexToRgba(accent.blue, 0.16) : 'rgba(255,255,255,0.025)',
                  color: isFocused ? '#dbeafe' : text.secondary
                }}
              >
                <span
                  className="truncate text-[10px] font-semibold uppercase tracking-[0.18em]"
                  style={{ fontFamily: typography.label }}
                >
                  {section.type}
                </span>
                {aiActive ? (
                  <Sparkles
                    className="ml-1 size-3 shrink-0"
                    style={{ color: accent.ai, opacity: 0.85 }}
                  />
                ) : null}
                <span
                  className="absolute bottom-0 left-0 h-[2px]"
                  style={{
                    width: '100%',
                    background: isFocused ? accent.blue : tint,
                    opacity: isFocused ? 0.9 : 0.5
                  }}
                />
              </button>
              {onSectionGenerate ? (
                <button
                  type="button"
                  onClick={(ev) => {
                    ev.stopPropagation();
                    onSectionGenerate(section.id);
                  }}
                  title={`Generate ${section.type} variation`}
                  className="absolute right-1 top-1/2 hidden -translate-y-1/2 items-center gap-1 rounded px-1.5 py-0.5 text-[8.5px] uppercase tracking-[0.18em] hover:flex"
                  style={{
                    background: 'rgba(94,234,212,0.14)',
                    border: `1px solid ${hexToRgba(accent.ai, 0.45)}`,
                    color: '#a7f3d0'
                  }}
                >
                  <Sparkles className="size-2.5" />
                  AI
                </button>
              ) : null}
            </div>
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
          height: RULER_BAR_ROW_PX,
          background: surface.s1
        }}
        onPointerDown={handleBarRowPointerDown}
        onDoubleClick={handleBarRowDoubleClick}
        title="Click to seek · drag to set cycle · Alt-click or double-click to clear cycle"
      >
        {loopDraw ? (
          <div
            className="pointer-events-none absolute top-0 bottom-0 rounded-sm"
            style={{
              left: `${loopLeftPx}px`,
              width: `${loopWidthPx}px`,
              background: hexToRgba(accent.blue, 0.14),
              boxShadow: `inset 0 0 0 1px ${hexToRgba(accent.blueBright, 0.45)}`
            }}
          />
        ) : null}

        {Array.from({ length: totalBars }, (_, index) => {
          const barNumber = index + 1;
          const barStartBeat = index * BEATS_PER_BAR;
          const barStartX = barStartBeat * pixelsPerBeat;
          return (
            <div
              key={`bg-${barNumber}`}
              className="pointer-events-none absolute top-0 bottom-0 border-l"
              style={{
                left: `${barStartX}px`,
                width: `${barWidth}px`,
                borderColor: surface.hairline
              }}
            >
              {showBeatTicks
                ? [1, 2, 3].map((beat) => {
                    const beatX = beat * pixelsPerBeat;
                    return (
                      <div
                        key={`tick-${barNumber}-${beat}`}
                        className="absolute bottom-0 top-3 w-px"
                        style={{ left: `${beatX}px`, background: 'rgba(255,255,255,0.04)' }}
                      />
                    );
                  })
                : null}
            </div>
          );
        })}

        {visibleBarNumbers.map((barNumber) => {
          const barStartBeat = (barNumber - 1) * BEATS_PER_BAR;
          const barStartX = barStartBeat * pixelsPerBeat;
          const isCurrent = barNumber === currentBarFloor;

          return (
            <div
              key={`num-${barNumber}`}
              className="pointer-events-none absolute top-0"
              style={{
                left: `${barStartX}px`,
                width: `${barWidth}px`,
                height: RULER_BAR_ROW_PX
              }}
            >
              <span
                className="absolute left-1.5 top-1 text-[11px] font-medium leading-none"
                style={{
                  color: isCurrent ? text.primary : text.secondary,
                  fontFamily: typography.mono,
                  fontVariantNumeric: 'tabular-nums'
                }}
              >
                {barNumber}
              </span>
              {isCurrent ? (
                <span
                  className="absolute bottom-0 left-0 h-[2px]"
                  style={{ width: '100%', background: accent.blueBright, opacity: 0.85 }}
                />
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
