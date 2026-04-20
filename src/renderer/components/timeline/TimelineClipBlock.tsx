import { memo, useEffect, useRef, type MouseEvent, type PointerEvent } from 'react';

import type { MidiClip } from '@common/types';

import { useAppStore } from '@/hooks/useAppStore';
import { BEATS_PER_BAR, PX_PER_BEAT, barLengthToWidth, barToX } from './timelineMath';

const useWaveformData = (trackId: string | undefined): number[] | undefined => {
  return useAppStore((state) => trackId ? state.waveformCache[trackId] : undefined);
};

interface TimelineClipBlockProps {
  clip: MidiClip;
  colorIndex: number;
  isGhost?: boolean;
  isMoving: boolean;
  isSelected: boolean;
  onDoubleClick: () => void;
  onContextMenu: (event: MouseEvent<HTMLDivElement>) => void;
  onSelect: () => void;
  onMoveStart: (event: PointerEvent<HTMLDivElement>) => void;
  onResizeStart: (edge: 'start' | 'end', event: PointerEvent<HTMLButtonElement>) => void;
  zoomLevel: number;
}

function laneAccent(index: number): string {
  const palette = ['#6b8f71', '#7089a8', '#a08a6b', '#7f7596'];
  return palette[index % palette.length] ?? '#6b8f71';
}

function sectionAccent(section: MidiClip['section'], colorIndex: number): string {
  switch (section) {
    case 'intro':
      return '#5e7697';
    case 'chorus':
      return '#6f9460';
    case 'bridge':
      return '#9a7a57';
    case 'outro':
      return '#736989';
    default:
      return laneAccent(colorIndex);
  }
}

function audioAccent(colorIndex: number): string {
  const palette = ['#8b5cf6', '#a78bfa', '#7c3aed', '#6d28d9'];
  return palette[colorIndex % palette.length] ?? '#8b5cf6';
}

const ClipMidiPreview = memo(function ClipMidiPreview({
  lengthBars,
  notes,
  startBar
}: {
  lengthBars: number;
  notes: MidiClip['notes'];
  startBar: number;
}) {
  const clipStart = startBar - 1;
  const notesByBar = Array.from({ length: Math.max(1, Math.ceil(lengthBars)) }, (_, index) => {
    const barStart = clipStart + index;
    const hasNotes = notes.some((note) => note.time >= barStart && note.time < barStart + 1);

    return {
      barIndex: index,
      hasNotes
    };
  });

  if (!notesByBar.some((bar) => bar.hasNotes)) {
    return (
      <svg viewBox="0 0 100 3" className="h-full w-full" preserveAspectRatio="none">
        <path d="M0 1.5 H100" stroke="rgba(255,255,255,0.12)" strokeWidth="1" fill="none" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 100 3" className="h-full w-full" preserveAspectRatio="none">
      <path d="M0 1.5 H100" stroke="rgba(255,255,255,0.12)" strokeWidth="1" fill="none" />
      {notesByBar.map((bar) => {
        if (!bar.hasNotes) {
          return null;
        }

        const x = ((bar.barIndex + 0.5) / Math.max(notesByBar.length, 1)) * 100;

        return (
          <circle
            key={`${startBar}-${bar.barIndex}`}
            cx={Math.max(2, Math.min(98, x))}
            cy={1.5}
            r={0.9}
            fill="rgba(255,255,255,0.25)"
          />
        );
      })}
    </svg>
  );
});

const AudioWaveformPreview = memo(function AudioWaveformPreview({
  lengthBars,
  colorIndex,
  waveformData
}: {
  lengthBars: number;
  colorIndex: number;
  waveformData: number[] | undefined;
}) {
  const accent = audioAccent(colorIndex);
  const data = waveformData && waveformData.length > 0 
    ? waveformData 
    : Array.from({ length: Math.max(1, Math.ceil(lengthBars)) * 4 }, (_, i) => 0.3 + Math.sin(i * 0.7 + colorIndex) * 0.3 + 0.2);
  
  return (
    <svg viewBox="0 0 100 3" className="h-full w-full" preserveAspectRatio="none">
      <path d="M0 1.5 H100" stroke="rgba(255,255,255,0.3)" strokeWidth="1" fill="none" />
      {data.map((peak, i) => {
        const x = (i / data.length) * 100;
        const height = Math.max(0.15, peak * 1.2);
        const y1 = 1.5 - height;
        const y2 = 1.5 + height;
        return (
          <line
            key={i}
            x1={x}
            y1={y1}
            x2={x}
            y2={y2}
            stroke={accent}
            strokeWidth="0.8"
            strokeOpacity="0.7"
          />
        );
      })}
    </svg>
  );
});

const AudioWaveformPreviewWithData = memo(function AudioWaveformPreviewWithData({
  lengthBars,
  colorIndex,
  trackId,
  clipWaveformData
}: {
  lengthBars: number;
  colorIndex: number;
  trackId: string;
  clipWaveformData: number[] | undefined;
}) {
  const cachedWaveformData = useWaveformData(trackId);
  return (
    <AudioWaveformPreview
      lengthBars={lengthBars}
      colorIndex={colorIndex}
      waveformData={clipWaveformData ?? cachedWaveformData}
    />
  );
});

export const TimelineClipBlock = memo(function TimelineClipBlock({
  clip,
  colorIndex,
  isGhost = false,
  isMoving,
  isSelected,
  onDoubleClick,
  onContextMenu,
  onSelect,
  onMoveStart,
  onResizeStart,
  zoomLevel
}: TimelineClipBlockProps) {
  const pixelsPerBeat = PX_PER_BEAT * zoomLevel;
  const beatsPerBar = BEATS_PER_BAR;
  const clipLeft = (clip.startBar - 1) * beatsPerBar * pixelsPerBeat;
  const clipLengthBeats = clip.lengthBars * beatsPerBar;
  const clipWidth = Math.max(pixelsPerBeat, clipLengthBeats * pixelsPerBeat);
  const clickTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (clickTimerRef.current !== null) {
        window.clearTimeout(clickTimerRef.current);
      }
    };
  }, []);

  return (
    <div
      data-clip-block="true"
      onClick={(event) => {
        event.stopPropagation();

        if (isGhost || clickTimerRef.current !== null) {
          return;
        }

        clickTimerRef.current = window.setTimeout(() => {
          onSelect();
          clickTimerRef.current = null;
        }, 200);
      }}
      onDoubleClick={(event) => {
        event.stopPropagation();
        if (clickTimerRef.current !== null) {
          window.clearTimeout(clickTimerRef.current);
          clickTimerRef.current = null;
        }
        onDoubleClick();
      }}
      onPointerDown={isGhost ? undefined : onMoveStart}
      onContextMenu={isGhost ? undefined : onContextMenu}
      className={`absolute z-10 overflow-hidden rounded-[6px] border border-white/15 ${
        isMoving || isSelected 
          ? 'ring-2 ring-white/30 shadow-lg' 
          : 'shadow-[0_1px_3px_rgba(0,0,0,0.35),0_2px_6px_rgba(0,0,0,0.2)]'
      } ${
        isGhost ? 'pointer-events-none' : ''
      }`}
      style={{
        top: '5px',
        bottom: '5px',
        left: `${clipLeft}px`,
        width: `${clipWidth}px`,
        backgroundColor: clip.pattern === 'audio' ? audioAccent(colorIndex) : sectionAccent(clip.section, colorIndex),
        opacity: isGhost ? 0.34 : undefined,
        borderStyle: isGhost ? 'dashed' : undefined
      }}
    >
      {clip.lengthBars >= 2 ? (
        <>
          <div className="flex items-center gap-1 px-[6px] pt-[6px]">
            <span className={`rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.14em] ${
              clip.pattern === 'audio' ? 'bg-black/30 text-white/95' : 'bg-black/25 text-white/90'
            }`}>
              {clip.pattern === 'audio' ? '🎵' : clip.section}
            </span>
          </div>
          <div className="truncate px-[6px] pt-0.5 text-[11px] text-white/84">{clip.pattern}</div>
        </>
      ) : (
        <div className="flex h-full items-center justify-center">
          <span className="rounded bg-black/25 px-1 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-white/90">
            {clip.pattern === 'audio' ? '🎵' : clip.section.slice(0, 1)}
          </span>
        </div>
      )}
      {clipWidth >= 44 ? (
        <div className="pointer-events-none absolute inset-x-[6px] top-1/2 h-[3px] -translate-y-1/2 overflow-hidden">
          {clip.pattern === 'audio' ? (
            <AudioWaveformPreviewWithData 
              lengthBars={clip.lengthBars} 
              colorIndex={colorIndex} 
              trackId={clip.trackId}
              clipWaveformData={clip.waveformData}
            />
          ) : (
            <ClipMidiPreview
              lengthBars={clip.lengthBars}
              notes={clip.notes}
              startBar={clip.startBar}
            />
          )}
        </div>
      ) : null}
      {!isGhost ? (
        <>
          <button
            type="button"
            onPointerDown={(event) => {
              event.stopPropagation();
              if (clickTimerRef.current !== null) {
                window.clearTimeout(clickTimerRef.current);
                clickTimerRef.current = null;
              }
              onResizeStart('start', event);
            }}
            className="absolute inset-y-0 left-0 w-2 cursor-ew-resize border-r border-white/10 bg-black/12 transition hover:bg-black/20"
            aria-label={`Resize ${clip.pattern} from start`}
          />
          <button
            type="button"
            onPointerDown={(event) => {
              event.stopPropagation();
              if (clickTimerRef.current !== null) {
                window.clearTimeout(clickTimerRef.current);
                clickTimerRef.current = null;
              }
              onResizeStart('end', event);
            }}
            className="absolute inset-y-0 right-0 w-2 cursor-ew-resize border-l border-white/10 bg-black/12 transition hover:bg-black/20"
            aria-label={`Resize ${clip.pattern} from end`}
          />
        </>
      ) : null}
    </div>
  );
});
