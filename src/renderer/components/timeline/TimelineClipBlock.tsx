import { memo, useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { Sparkles } from 'lucide-react';

import { defaultClipEnergyFromSection } from '@common/timelineRoles';
import type { ArrangementSection, MidiClip } from '@common/types';

import { useAppStore } from '@/hooks/useAppStore';
import { BEATS_PER_BAR, PX_PER_BEAT } from './timelineMath';
import {
  accent,
  clipHoverOutline,
  elevation,
  hexToRgba,
  mixHex,
  sectionTint,
  surface,
  text
} from './timelineTheme';

const useWaveformData = (trackId: string | undefined): number[] | undefined => {
  return useAppStore((state) => (trackId ? state.waveformCache[trackId] : undefined));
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
  onRequestGenerate?: ((clip: MidiClip) => void) | undefined;
  zoomLevel: number;
}

function getClipColor(trackColor?: string, section?: MidiClip['section']): string {
  const fallback = trackColor ?? '#7C3AED';
  if (!section) return fallback;
  const sectionColor = sectionTint[section as ArrangementSection];
  if (!sectionColor) return fallback;
  // Blend mostly toward the track color so each track stays recognizable, with
  // ~28% pull toward the section tint so chorus / verse / etc. read at a glance.
  return mixHex(fallback, sectionColor, 0.28);
}

const CLIP_PREVIEW_MAX_NOTES = 200;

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
  const clipStart0 = startBar - 1;

  const inClip = notes.filter(
    (note) => note.time >= clipStart0 - 0.001 && note.time < clipStart0 + span + 0.001
  );
  const subset = inClip.slice(0, CLIP_PREVIEW_MAX_NOTES);

  if (subset.length === 0) {
    return null;
  }

  const midiVals = subset.map((n) => n.midi);
  const minMidi = Math.min(...midiVals);
  const maxMidi = Math.max(...midiVals);
  const pRange = Math.max(1, maxMidi - minMidi);

  return (
    <svg viewBox="0 0 100 32" className="h-full w-full" preserveAspectRatio="none">
      {subset.map((note, index) => {
        const relStart = (note.time - clipStart0) / span;
        const x1 = Math.max(0.2, Math.min(99.5, relStart * 100));
        const noteW = Math.max(0.4, Math.min(60, (note.duration / span) * 100));
        const x2 = Math.min(99.6, x1 + noteW);
        const ny = 3 + (1 - (note.midi - minMidi) / pRange) * 26;
        const opacity = Math.min(0.95, 0.4 + (note.velocity / 127) * 0.55);

        return (
          <line
            key={note.id || `n-${index}`}
            x1={x1}
            x2={x2}
            y1={ny}
            y2={ny}
            stroke="rgba(255,255,255,0.94)"
            strokeWidth={0.7}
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
  const stroke = trackColor || '#8b5cf6';
  const hash = trackColor?.split('').reduce((a, c) => a + c.charCodeAt(0), 0) || 0;
  const data =
    waveformData && waveformData.length > 0
      ? waveformData
      : Array.from(
          { length: Math.max(1, Math.ceil(lengthBars)) * 4 },
          (_, i) => 0.3 + Math.sin(i * 0.7 + hash) * 0.3 + 0.2
        );

  return (
    <svg viewBox="0 0 100 3" className="h-full w-full" preserveAspectRatio="none">
      <path d="M0 1.5 H100" stroke="rgba(255,255,255,0.18)" strokeWidth="0.6" fill="none" />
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
            stroke={stroke}
            strokeWidth="0.8"
            strokeOpacity="0.78"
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
  onRequestGenerate,
  zoomLevel
}: TimelineClipBlockProps) {
  const [pointerOverClip, setPointerOverClip] = useState(false);
  const pixelsPerBeat = PX_PER_BEAT * zoomLevel;
  const beatsPerBar = BEATS_PER_BAR;
  const clipLeft = (clip.startBar - 1) * beatsPerBar * pixelsPerBeat;
  const clipLengthBeats = clip.lengthBars * beatsPerBar;
  const clipWidth = Math.max(pixelsPerBeat, clipLengthBeats * pixelsPerBeat);
  const clickTimerRef = useRef<number | null>(null);

  const baseColor = getClipColor(trackColor, clip.section);
  const headerTone = mixHex(baseColor, '#ffffff', 0.18);
  const bodyTop = hexToRgba(baseColor, 0.92);
  const bodyBottom = hexToRgba(mixHex(baseColor, '#000000', 0.4), 0.92);
  const isEmpty = clip.notes.length === 0 && clip.pattern !== 'audio';

  const energy = typeof clip.energy === 'number' ? clip.energy : defaultClipEnergyFromSection(clip.section);
  const energyFilter = isSelected
    ? `brightness(${0.92 + energy * 0.18}) saturate(${0.95 + energy * 0.25})`
    : `brightness(${0.86 + energy * 0.18}) saturate(${0.92 + energy * 0.25})`;

  const isAiGenerated = clip.pattern.startsWith('ai-');

  let clipOpacity = 1;
  if (!isGhost && !isSelected) {
    clipOpacity = isSectionDimmed ? 0.55 : 0.95;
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

  const boxShadow = (() => {
    if (isGhost) return 'none';
    if (isSelected) return elevation.selectedClip;
    if (pointerOverClip && !isSelected) return `${elevation.clip}, ${clipHoverOutline}`;
    return elevation.clip;
  })();

  return (
    <div
      data-clip-block="true"
      onPointerEnter={() => setPointerOverClip(true)}
      onPointerLeave={() => setPointerOverClip(false)}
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
      className="group absolute z-10 overflow-hidden rounded-[5px] border"
      style={{
        top: '4px',
        bottom: '4px',
        left: `${clipLeft}px`,
        width: `${clipWidth}px`,
        background: isGhost
          ? 'rgba(255,255,255,0.04)'
          : `linear-gradient(180deg, ${bodyTop}, ${bodyBottom})`,
        borderColor: isSelected ? accent.blue : pointerOverClip ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.72)',
        borderStyle: isGhost ? 'dashed' : 'solid',
        boxShadow,
        opacity: isGhost ? 0.35 : clipOpacity,
        filter: isGhost ? undefined : energyFilter,
        transition: transitionStyle
      }}
      title={clip.pattern !== 'audio' ? clip.pattern : undefined}
    >
      {/* Top highlight strip — Logic-style "shine" */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-[10%]"
        style={{
          background: `linear-gradient(180deg, ${hexToRgba(headerTone, 0.6)}, ${hexToRgba(headerTone, 0)})`
        }}
      />

      {/* Header pill */}
      {clipWidth >= 36 ? (
        <div className="pointer-events-none absolute inset-x-1 top-1 z-10 flex items-center gap-1">
          <span
            className="truncate rounded-sm px-1.5 py-[1.5px] text-[9.5px] font-semibold uppercase leading-none tracking-[0.14em]"
            style={{
              background: 'rgba(0,0,0,0.45)',
              color: 'rgba(255,255,255,0.92)',
              maxWidth: '70%'
            }}
          >
            {clip.pattern === 'audio' ? 'AUDIO' : clip.section?.toUpperCase().slice(0, 8)}
          </span>
          {isAiGenerated ? (
            <span
              className="shrink-0 rounded px-[3px] py-px text-[8px] font-semibold uppercase leading-none tracking-[0.12em]"
              style={{
                background: 'rgba(255,255,255,0.06)',
                color: text.muted,
                border: `1px solid ${surface.hairline}`
              }}
              title={clip.pattern}
            >
              AI
            </span>
          ) : null}
        </div>
      ) : (
        <div className="pointer-events-none flex h-full items-center justify-center">
          <span
            className="rounded-sm px-1 py-[1.5px] text-[9px] font-semibold uppercase leading-none tracking-[0.14em]"
            style={{ background: 'rgba(0,0,0,0.45)', color: 'rgba(255,255,255,0.92)' }}
          >
            {clip.pattern === 'audio' ? '~' : clip.section?.slice(0, 1).toUpperCase() || '?'}
          </span>
        </div>
      )}

      {/* Preview */}
      {clipWidth >= 48 ? (
        <div className="pointer-events-none absolute inset-x-1.5 bottom-1 top-[22px] overflow-hidden">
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

      {/* Empty-clip "Generate" pill — only shown for MIDI clips with no notes */}
      {!isGhost && isEmpty && clipWidth >= 60 && onRequestGenerate ? (
        <div className="absolute inset-0 flex items-center justify-center">
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onRequestGenerate(clip);
            }}
            onPointerDown={(event) => event.stopPropagation()}
            className="flex items-center gap-1 rounded-full border px-2 py-[3px] text-[9.5px] font-semibold uppercase tracking-[0.18em] transition hover:brightness-110"
            style={{
              borderColor: hexToRgba(accent.blue, 0.45),
              background: 'rgba(59,130,246,0.12)',
              color: text.secondary
            }}
          >
            <Sparkles className="size-3" />
            Generate
          </button>
        </div>
      ) : null}

      {/* Resize handles — only show on hover or selection */}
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
            className={`absolute inset-y-0 left-0 w-1 cursor-ew-resize transition ${
              isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
            }`}
            style={{
              background: 'rgba(0,0,0,0.35)',
              borderRight: `1px solid ${surface.hairlineStrong}`
            }}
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
            className={`absolute inset-y-0 right-0 w-1 cursor-ew-resize transition ${
              isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
            }`}
            style={{
              background: 'rgba(0,0,0,0.35)',
              borderLeft: `1px solid ${surface.hairlineStrong}`
            }}
            aria-label={`Resize ${clip.pattern} from end`}
          />
        </>
      ) : null}
    </div>
  );
});
