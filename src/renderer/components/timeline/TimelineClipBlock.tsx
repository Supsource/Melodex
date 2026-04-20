import { memo, useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';

import type { MidiClip } from '@common/types';

import { useAppStore } from '@/hooks/useAppStore';
import { BEATS_PER_BAR, PX_PER_BEAT, barLengthToWidth, barToX } from './timelineMath';

function hexToRgba(hex: string | undefined, alpha: number): string {
  if (!hex) return `rgba(124, 58, 237, ${alpha})`;
  const cleanHex = hex.replace('#', '');
  if (cleanHex.length !== 6) return `rgba(124, 58, 237, ${alpha})`;
  
  const r = parseInt(cleanHex.substring(0, 2), 16);
  const g = parseInt(cleanHex.substring(2, 4), 16);
  const b = parseInt(cleanHex.substring(4, 6), 16);
  
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
    return `rgba(124, 58, 237, ${alpha})`;
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

const useWaveformData = (trackId: string | undefined): number[] | undefined => {
  return useAppStore((state) => trackId ? state.waveformCache[trackId] : undefined);
};

interface TimelineClipBlockProps {
  clip: MidiClip;
  trackColor?: string;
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

function getClipColor(trackColor?: string, section?: MidiClip['section']): string {
  if (!trackColor) {
    return '#7C3AED';
  }
  if (section === 'intro') {
    return '#5e7697';
  }
  if (section === 'chorus') {
    return '#6f9460';
  }
  if (section === 'bridge') {
    return '#9a7a57';
  }
  if (section === 'outro') {
    return '#736989';
  }
  return trackColor;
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
  trackColor,
  waveformData
}: {
  lengthBars: number;
  trackColor: string | undefined;
  waveformData: number[] | undefined;
}) {
  const accent = trackColor || '#8b5cf6';
  const hash = trackColor?.split('').reduce((a, c) => a + c.charCodeAt(0), 0) || 0;
  const data = waveformData && waveformData.length > 0 
    ? waveformData 
    : Array.from({ length: Math.max(1, Math.ceil(lengthBars)) * 4 }, (_, i) => 0.3 + Math.sin(i * 0.7 + hash) * 0.3 + 0.2);
  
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
  trackColor,
  trackId,
  clipWaveformData
}: {
  lengthBars: number;
  trackColor: string | undefined;
  trackId: string;
  clipWaveformData: number[] | undefined;
}) {
  const cachedWaveformData = useWaveformData(trackId);
  return (
    <AudioWaveformPreview
      lengthBars={lengthBars}
      trackColor={trackColor}
      waveformData={clipWaveformData ?? cachedWaveformData}
    />
  );
});

export const TimelineClipBlock = memo(function TimelineClipBlock({
  clip,
  trackColor,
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
  const [isHovered, setIsHovered] = useState(false);
  
  const baseColor = getClipColor(trackColor, clip.section);
  const lighterColor = hexToRgba(baseColor, 0.35);
  const gradientColor = hexToRgba(baseColor, 0.45);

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
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className={`absolute z-10 overflow-hidden rounded-[6px] border transition-all duration-150 ${
        isMoving || isSelected 
          ? 'ring-2 ring-white/30 shadow-lg border-white/20' 
          : 'shadow-[0_1px_3px_rgba(0,0,0,0.35),0_2px_6px_rgba(0,0,0,0.2)] border-white/10'
      } ${
        isGhost ? 'pointer-events-none' : ''
      } ${isHovered ? 'border-white/25' : ''}`}
      style={{
        top: '5px',
        bottom: '5px',
        left: `${clipLeft}px`,
        width: `${clipWidth}px`,
        background: isGhost ? undefined : `linear-gradient(to bottom, ${gradientColor}, ${lighterColor})`,
        opacity: isGhost ? 0.34 : undefined,
        borderStyle: isGhost ? 'dashed' : undefined
      }}
    >
      {clip.lengthBars >= 2 ? (
        <>
          <div className="flex items-center gap-1 px-[6px] pt-[6px]">
            <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] bg-black/30 text-white/90" style={{ opacity: 0.7 }}>
              {clip.pattern === 'audio' ? '🎵' : clip.section}
            </span>
          </div>
          <div className="truncate px-[6px] pt-0.5 text-[11px] text-white/90">{clip.pattern}</div>
        </>
      ) : (
        <div className="flex h-full items-center justify-center">
          <span className="rounded bg-black/30 px-1 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-white/90">
            {clip.pattern === 'audio' ? '🎵' : clip.section?.slice(0, 1) || '?'}
          </span>
        </div>
      )}
      {clipWidth >= 44 ? (
        <div className="pointer-events-none absolute inset-x-[6px] top-1/2 h-[3px] -translate-y-1/2 overflow-hidden">
          {clip.pattern === 'audio' ? (
            <AudioWaveformPreviewWithData 
              lengthBars={clip.lengthBars} 
              trackColor={baseColor}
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
