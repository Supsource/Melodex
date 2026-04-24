import { memo, useEffect, useRef, type MouseEvent, type PointerEvent } from 'react';

import { defaultClipEnergyFromSection } from '@common/timelineRoles';
import type { MidiClip } from '@common/types';

import { useAppStore } from '@/hooks/useAppStore';
import { useTimelineStore } from '@/hooks/useTimelineStore';
import { BEATS_PER_BAR, PX_PER_BEAT } from './timelineMath';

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
  /** When a section is focused, clips outside it are visually recessed */
  isSectionDimmed?: boolean;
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

const CLIP_PREVIEW_MAX_NOTES = 120;

const ClipMidiPreview = memo(function ClipMidiPreview({
  lengthBars,
  notes,
  startBar
}: {
  lengthBars: number;
  notes: MidiClip['notes'];
  startBar: number;
}) {
  const span = Math.max(0.05, lengthBars);
  const clipBarStart = startBar;

  const inClip = notes.filter(
    (note) => note.time >= clipBarStart - 0.001 && note.time < clipBarStart + span + 0.001
  );
  const subset = inClip.slice(0, CLIP_PREVIEW_MAX_NOTES);

  if (subset.length === 0) {
    return (
      <svg viewBox="0 0 100 32" className="h-full w-full" preserveAspectRatio="none">
        <path d="M0 16 H100" stroke="rgba(255,255,255,0.1)" strokeWidth="0.6" fill="none" />
      </svg>
    );
  }

  const midiVals = subset.map((n) => n.midi);
  const minMidi = Math.min(...midiVals);
  const maxMidi = Math.max(...midiVals);
  const pRange = Math.max(1, maxMidi - minMidi);
  const densityBoost = Math.min(1.4, 1 + subset.length / 80);

  return (
    <svg viewBox="0 0 100 32" className="h-full w-full" preserveAspectRatio="none">
      <path d="M0 16 H100" stroke="rgba(255,255,255,0.08)" strokeWidth="0.5" fill="none" />
      {subset.map((note, index) => {
        const relStart = (note.time - clipBarStart) / span;
        const x1 = Math.max(0.2, Math.min(99.2, relStart * 100));
        const noteW = Math.max(0.35, Math.min(18, (note.duration / span) * 100));
        const x2 = Math.min(99.5, x1 + noteW);
        const ny = 4 + (1 - (note.midi - minMidi) / pRange) * 24;
        const strokeW = Math.min(1.35, 0.45 * densityBoost);
        const opacity = Math.min(0.95, 0.28 + (note.velocity / 127) * 0.55);

        return (
          <line
            key={note.id || `n-${index}`}
            x1={x1}
            x2={x2}
            y1={ny}
            y2={ny}
            stroke="rgba(255,255,255,0.92)"
            strokeWidth={strokeW}
            strokeOpacity={opacity}
            strokeLinecap="round"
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
  isSectionDimmed = false,
  onDoubleClick,
  onContextMenu,
  onSelect,
  onMoveStart,
  onResizeStart,
  zoomLevel
}: TimelineClipBlockProps) {
  const aiHighlightCutoffIso = useTimelineStore((s) => s.aiHighlightCutoffIso);
  const lastAiEditAt = useTimelineStore((s) => s.lastAiEditAt);

  const pixelsPerBeat = PX_PER_BEAT * zoomLevel;
  const beatsPerBar = BEATS_PER_BAR;
  const clipLeft = (clip.startBar - 1) * beatsPerBar * pixelsPerBeat;
  const clipLengthBeats = clip.lengthBars * beatsPerBar;
  const clipWidth = Math.max(pixelsPerBeat, clipLengthBeats * pixelsPerBeat);
  const clickTimerRef = useRef<number | null>(null);

  const baseColor = getClipColor(trackColor, clip.section);
  const lighterColor = hexToRgba(baseColor, 0.35);
  const gradientColor = hexToRgba(baseColor, 0.45);

  const energy = typeof clip.energy === 'number' ? clip.energy : defaultClipEnergyFromSection(clip.section);
  const energyFilter = isSelected
    ? `brightness(${0.82 + energy * 0.28}) saturate(${0.88 + energy * 0.42})`
    : `brightness(${0.72 + energy * 0.32}) saturate(${0.78 + energy * 0.48})`;

  const aiSessionTtlMs = 90_000;
  const sessionActive =
    lastAiEditAt != null && aiHighlightCutoffIso != null && Date.now() - lastAiEditAt < aiSessionTtlMs;
  const isAiTouched =
    aiHighlightCutoffIso != null && clip.updatedAt.localeCompare(aiHighlightCutoffIso) >= 0;

  let clipOpacity = 1;
  if (!isGhost && !isSelected) {
    clipOpacity = isSectionDimmed ? 0.5 : 0.8;
  }

  const transitionStyle = isMoving
    ? undefined
    : 'left 120ms ease-out, width 120ms ease-out, filter 200ms ease-out, opacity 200ms ease-out, box-shadow 200ms ease-out, transform 120ms ease-out';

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
      className={`absolute z-10 overflow-hidden rounded-[6px] border ${
        isGhost
          ? 'pointer-events-none border-white/10'
          : isSelected
            ? 'border-sky-400/55 shadow-[0_0_0_1px_rgba(56,189,248,0.35)]'
            : 'border-white/[0.08] shadow-[0_1px_2px_rgba(0,0,0,0.4)]'
      } ${
        isAiTouched && sessionActive && !isGhost
          ? 'shadow-[0_0_16px_rgba(234,179,8,0.22)]'
          : ''
      }`}
      style={{
        top: '5px',
        bottom: '5px',
        left: `${clipLeft}px`,
        width: `${clipWidth}px`,
        background: isGhost ? undefined : `linear-gradient(to bottom, ${gradientColor}, ${lighterColor})`,
        opacity: isGhost ? 0.34 : clipOpacity,
        borderStyle: isGhost ? 'dashed' : undefined,
        filter: isGhost ? undefined : energyFilter,
        transition: transitionStyle,
        transform: !isGhost && isSelected && !isMoving ? 'scale(1.01)' : undefined
      }}
      title={clip.pattern !== 'audio' ? clip.pattern : undefined}
    >
      {clip.lengthBars >= 2 ? (
        <>
          <div className="flex items-center gap-1 px-[6px] pt-[6px]">
            <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] bg-black/30 text-white/90" style={{ opacity: 0.7 }}>
              {clip.pattern === 'audio' ? '🎵' : clip.section}
            </span>
          </div>
        </>
      ) : (
        <div className="flex h-full items-center justify-center">
          <span className="rounded bg-black/30 px-1 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-white/90">
            {clip.pattern === 'audio' ? '🎵' : clip.section?.slice(0, 1) || '?'}
          </span>
        </div>
      )}
      {clipWidth >= 44 ? (
        <div className="pointer-events-none absolute inset-x-[6px] bottom-1 top-9 overflow-hidden opacity-95">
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
            className="absolute inset-y-0 left-0 w-2 cursor-ew-resize border-r border-white/[0.06] bg-black/10"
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
            className="absolute inset-y-0 right-0 w-2 cursor-ew-resize border-l border-white/[0.06] bg-black/10"
            aria-label={`Resize ${clip.pattern} from end`}
          />
        </>
      ) : null}
    </div>
  );
});
