import { memo, useEffect, useRef, type MouseEvent, type PointerEvent } from 'react';

import { ticksToBars } from '@common/clips';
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
  beatsPerBar?: number;
  noteRangeMin?: number;
  noteRangeMax?: number;
  isGhost?: boolean;
  isMoving: boolean;
  isSelected: boolean;
  /** When a section is focused, clips outside it are visually recessed */
  isSectionDimmed?: boolean;
  onDoubleClick: () => void;
  onContextMenu: (event: MouseEvent<HTMLDivElement>) => void;
  onSelect: (event: MouseEvent) => void;
  onMoveStart: (event: PointerEvent<HTMLDivElement>) => void;
  onResizeStart: (edge: 'start' | 'end', event: PointerEvent<HTMLButtonElement>) => void;
  zoomLevel: number;
}

function getClipBaseColor(trackColor?: string): string {
  if (trackColor && /^#?[0-9A-Fa-f]{6}$/.test(trackColor.replace('#', ''))) {
    return trackColor.startsWith('#') ? trackColor : `#${trackColor}`;
  }
  return '#6b7380';
}

const CLIP_PREVIEW_MAX_NOTES = 120;

function noteTime(note: MidiClip['notes'][number], clipStart0: number): number {
  if (typeof note.time === 'number' && Number.isFinite(note.time)) return note.time;
  if (typeof note.startTick === 'number' && Number.isFinite(note.startTick)) {
    return clipStart0 + ticksToBars(note.startTick);
  }
  return clipStart0;
}

function noteDuration(note: MidiClip['notes'][number]): number {
  if (typeof note.duration === 'number' && Number.isFinite(note.duration)) return note.duration;
  if (typeof note.durationTicks === 'number' && Number.isFinite(note.durationTicks)) {
    return ticksToBars(note.durationTicks);
  }
  return 0.25;
}

function noteMidi(note: MidiClip['notes'][number]): number {
  if (typeof note.midi === 'number' && Number.isFinite(note.midi)) return note.midi;
  if (typeof note.pitch === 'number' && Number.isFinite(note.pitch)) return note.pitch;
  return 60;
}

const ClipMidiPreview = memo(function ClipMidiPreview({
  lengthBars,
  notes,
  startBar,
  noteRangeMin,
  noteRangeMax
}: {
  lengthBars: number;
  notes: MidiClip['notes'];
  startBar: number;
  noteRangeMin?: number;
  noteRangeMax?: number;
}) {
  const span = Math.max(0.05, lengthBars);
  const clipStart0 = startBar - 1;

  const inClip = notes.filter((note) => {
    const t = noteTime(note, clipStart0);
    return t >= clipStart0 - 0.001 && t < clipStart0 + span + 0.001;
  });
  const subset = inClip.slice(0, CLIP_PREVIEW_MAX_NOTES);

  if (subset.length === 0) {
    return (
      <svg viewBox="0 0 100 32" className="h-full w-full" preserveAspectRatio="none">
        <path d="M0 16 H100" stroke="rgba(255,255,255,0.1)" strokeWidth="0.6" fill="none" />
      </svg>
    );
  }

  const midiVals = subset.map((n) => noteMidi(n));
  const dataMin = Math.min(...midiVals);
  const dataMax = Math.max(...midiVals);
  const lo = typeof noteRangeMin === 'number' ? noteRangeMin : dataMin;
  const hi = typeof noteRangeMax === 'number' ? noteRangeMax : dataMax;
  const minMidi = Math.min(lo, dataMin);
  const maxMidi = Math.max(hi, dataMax);
  const pRange = Math.max(1, maxMidi - minMidi);
  const densityBoost = Math.min(1.4, 1 + subset.length / 80);

  const velOpacity = (velocity: number) => {
    const n01 = velocity > 1 ? velocity / 127 : velocity;
    return Math.min(0.95, 0.28 + n01 * 0.55);
  };

  return (
    <svg viewBox="0 0 100 32" className="h-full w-full" preserveAspectRatio="none">
      <path d="M0 16 H100" stroke="rgba(255,255,255,0.08)" strokeWidth="0.5" fill="none" />
      {subset.map((note, index) => {
        const t = noteTime(note, clipStart0);
        const relStart = (t - clipStart0) / span;
        const x1 = Math.max(0.2, Math.min(99.2, relStart * 100));
        const dur = noteDuration(note);
        const noteW = Math.max(0.35, Math.min(18, (dur / span) * 100));
        const x2 = Math.min(99.5, x1 + noteW);
        const midi = noteMidi(note);
        const ny = 4 + (1 - (midi - minMidi) / pRange) * 24;
        const strokeW = Math.min(1.35, 0.45 * densityBoost);
        const opacity = velOpacity(note.velocity);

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
  const accent = getClipBaseColor(trackColor);
  const placeholderLen = Math.max(1, Math.ceil(lengthBars)) * 4;
  const data =
    waveformData && waveformData.length > 0
      ? waveformData
      : Array.from({ length: placeholderLen }, () => 0.42);
  
  return (
    <svg viewBox="0 0 100 3" className="h-full w-full" preserveAspectRatio="none">
      <path d="M0 1.5 H100" stroke="var(--timeline-waveform-line, rgba(255,255,255,0.28))" strokeWidth="1" fill="none" />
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
  beatsPerBar = BEATS_PER_BAR,
  isGhost = false,
  isMoving,
  isSelected,
  isSectionDimmed = false,
  onDoubleClick,
  onContextMenu,
  onSelect,
  onMoveStart,
  onResizeStart,
  zoomLevel,
  noteRangeMin,
  noteRangeMax
}: TimelineClipBlockProps) {
  const aiHighlightCutoffIso = useTimelineStore((s) => s.aiHighlightCutoffIso);
  const lastAiEditAt = useTimelineStore((s) => s.lastAiEditAt);

  const pixelsPerBeat = PX_PER_BEAT * zoomLevel;
  const clipLeft = (clip.startBar - 1) * beatsPerBar * pixelsPerBeat;
  const clipLengthBeats = clip.lengthBars * beatsPerBar;
  const clipWidth = Math.max(pixelsPerBeat, clipLengthBeats * pixelsPerBeat);
  const clickTimerRef = useRef<number | null>(null);

  const baseColor = getClipBaseColor(trackColor);
  const fillRgb = hexToRgba(baseColor, isSelected ? 0.5 : 0.42);

  const energy = typeof clip.energy === 'number' ? clip.energy : defaultClipEnergyFromSection(clip.section);
  const energyFilter = `brightness(${0.94 + energy * 0.08}) saturate(${0.92 + energy * 0.1})`;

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
      data-clip-id={clip.id}
      onClick={(event) => {
        event.stopPropagation();

        if (isGhost || clickTimerRef.current !== null) {
          return;
        }

        clickTimerRef.current = window.setTimeout(() => {
          onSelect(event);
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
      className={`absolute z-10 overflow-hidden rounded-[4px] border ${
        isGhost
          ? 'pointer-events-none border-white/[0.08]'
          : isSelected
            ? 'border-[rgba(148,163,184,0.45)] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
            : 'border-[var(--timeline-border-subtle,rgba(255,255,255,0.08))]'
      } ${isGhost ? '' : 'shadow-[0_1px_0_rgba(0,0,0,0.45)]'} ${
        isAiTouched && sessionActive && !isGhost ? 'ring-1 ring-[rgba(234,179,8,0.25)]' : ''
      }`}
      style={{
        top: '5px',
        bottom: '5px',
        left: `${clipLeft}px`,
        width: `${clipWidth}px`,
        backgroundColor: isGhost ? undefined : fillRgb,
        opacity: isGhost ? 0.34 : clipOpacity,
        borderStyle: isGhost ? 'dashed' : undefined,
        filter: isGhost ? undefined : energyFilter,
        transition: transitionStyle,
        transform: undefined
      }}
      title={clip.pattern !== 'audio' ? clip.pattern : undefined}
    >
      {clip.lengthBars >= 2 ? (
        <>
          <div className="flex items-center gap-1 px-[6px] pt-[6px]">
            <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] bg-black/35 text-white/88" style={{ opacity: 0.85 }}>
              {clip.pattern === 'audio' || clip.kind === 'audio' ? 'Audio' : clip.section}
            </span>
          </div>
        </>
      ) : (
        <div className="flex h-full items-center justify-center">
          <span className="rounded bg-black/35 px-1 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-white/88">
            {clip.pattern === 'audio' || clip.kind === 'audio' ? 'Au' : clip.section?.slice(0, 1) || '?'}
          </span>
        </div>
      )}
      {clipWidth >= 44 ? (
        <div className="pointer-events-none absolute inset-x-[6px] bottom-1 top-9 overflow-hidden opacity-95">
          {clip.pattern === 'audio' || clip.kind === 'audio' ? (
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
              {...(typeof noteRangeMin === 'number' ? { noteRangeMin } : {})}
              {...(typeof noteRangeMax === 'number' ? { noteRangeMax } : {})}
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
