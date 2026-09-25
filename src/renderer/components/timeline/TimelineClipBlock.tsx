import { memo, useState, type MouseEvent, type PointerEvent } from 'react';
import { GripVertical } from 'lucide-react';

import { getClipLength, getClipStartBar } from '@common/project';
import { defaultClipEnergyFromSection } from '@common/timelineRoles';
import type { MidiClip } from '@common/types';

import { setDragPayload } from '@/lib/dragPayload';
import { useMusicalDragStore } from '@/hooks/useMusicalDragStore';
import { useAppStore } from '@/hooks/useAppStore';
import { useTimelineStore } from '@/hooks/useTimelineStore';
import { buildTimelineClipDragPayload } from '@common/musicalContext';
import { BEATS_PER_BAR, barToX, clipWidthPx } from './timelineMath';
import { clipPreviewStartBars, noteMidi, previewPitchBounds, resolveClipMidiPreview } from './clipPreviewNotes';

function hexToRgb(hex: string | undefined): { r: number; g: number; b: number } {
  const fallback = { r: 124, g: 58, b: 237 };
  if (!hex) return fallback;
  const cleanHex = hex.replace('#', '');
  if (cleanHex.length !== 6) return fallback;
  const r = parseInt(cleanHex.substring(0, 2), 16);
  const g = parseInt(cleanHex.substring(2, 4), 16);
  const b = parseInt(cleanHex.substring(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return fallback;
  return { r, g, b };
}

function hexToRgba(hex: string | undefined, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

const useWaveformData = (trackId: string | undefined): number[] | undefined => {
  return useAppStore((state) => (trackId ? state.waveformCache[trackId] : undefined));
};

interface TimelineClipBlockProps {
  clip: MidiClip;
  trackColor?: string;
  trackName?: string;
  beatsPerBar?: number;
  noteRangeMin?: number;
  noteRangeMax?: number;
  isGhost?: boolean;
  isMoving: boolean;
  isSelected: boolean;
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

const CLIP_PREVIEW_MAX_NOTES = 280;
const PREVIEW_W = 1000;
const PREVIEW_H = 100;

function noteRelStartBars(note: MidiClip['notes'][number], clipStart0: number, beatsPerBar: number): number {
  if (typeof note.startTick === 'number' && Number.isFinite(note.startTick)) {
    return clipPreviewStartBars(note.startTick, beatsPerBar);
  }
  if (typeof note.time === 'number' && Number.isFinite(note.time)) {
    return note.time >= clipStart0 - 0.001 ? note.time - clipStart0 : note.time;
  }
  return 0;
}

function noteDurationBars(note: MidiClip['notes'][number], beatsPerBar: number): number {
  if (typeof note.durationTicks === 'number' && Number.isFinite(note.durationTicks)) {
    return clipPreviewStartBars(note.durationTicks, beatsPerBar);
  }
  if (typeof note.duration === 'number' && Number.isFinite(note.duration)) {
    return note.duration;
  }
  return 0.125;
}

function clipTitle(clip: MidiClip): string {
  if (clip.pattern === 'audio' || clip.kind === 'audio') {
    return clip.name?.trim() || 'Audio';
  }
  const named = clip.name?.trim();
  if (named && !/\bsilence\b/i.test(named)) {
    return named;
  }
  if (clip.pattern && clip.pattern !== 'audio' && clip.pattern.length <= 28 && !/\bsilence\b/i.test(clip.pattern)) {
    return clip.pattern;
  }
  return clip.section || 'MIDI';
}

const ClipMidiPreview = memo(function ClipMidiPreview({
  lengthBars,
  notes,
  startBar,
  noteRangeMin,
  noteRangeMax,
  freezePitchRange,
  beatsPerBar
}: {
  lengthBars: number;
  notes: MidiClip['notes'];
  startBar: number;
  noteRangeMin?: number;
  noteRangeMax?: number;
  freezePitchRange?: boolean;
  beatsPerBar: number;
}) {
  const span = Math.max(0.05, lengthBars);
  const clipStart0 = startBar - 1;

  const inClip = notes
    .filter((note) => {
      const t = noteRelStartBars(note, clipStart0, beatsPerBar);
      return t >= -0.001 && t < span + 0.001;
    })
    .slice()
    .sort((a, b) => a.startTick - b.startTick || a.pitch - b.pitch);

  const subset = inClip.slice(0, CLIP_PREVIEW_MAX_NOTES);

  if (subset.length === 0) {
    return null;
  }
  const midiVals = subset.map((n) => noteMidi(n));
  const dataMin = Math.min(...midiVals);
  const dataMax = Math.max(...midiVals);
  const { minMidi, maxMidi } = previewPitchBounds({
    dataMin,
    dataMax,
    freezePitchRange: Boolean(freezePitchRange),
    ...(typeof noteRangeMin === 'number' ? { noteRangeMin } : {}),
    ...(typeof noteRangeMax === 'number' ? { noteRangeMax } : {})
  });
  const pRange = Math.max(1, maxMidi - minMidi);
  const noteH = Math.max(3.2, Math.min(7.5, 92 / Math.min(24, pRange + 2)));

  return (
    <svg
      viewBox={`0 0 ${PREVIEW_W} ${PREVIEW_H}`}
      className="h-full w-full"
      preserveAspectRatio="none"
      aria-hidden
    >
      {subset.map((note, index) => {
        const relStart = noteRelStartBars(note, clipStart0, beatsPerBar) / span;
        const dur = noteDurationBars(note, beatsPerBar) / span;
        const x = Math.max(0, relStart * PREVIEW_W);
        const w = Math.max(2.2, Math.min(PREVIEW_W - x, dur * PREVIEW_W));
        const midi = noteMidi(note);
        const yNorm = 1 - (midi - minMidi) / pRange;
        const y = 6 + yNorm * (PREVIEW_H - 14) - noteH / 2;
        const vel = note.velocity > 1 ? note.velocity / 127 : note.velocity;
        const opacity = 0.55 + Math.min(0.4, (Number.isFinite(vel) ? vel : 0.7) * 0.4);

        return (
          <rect
            key={`${note.id}-${index}-${note.startTick}-${note.pitch}`}
            x={x}
            y={y}
            width={w}
            height={noteH}
            rx={1.2}
            fill="rgba(255,255,255,0.92)"
            fillOpacity={opacity}
          />
        );
      })}
    </svg>
  );
});

const AudioWaveformPreview = memo(function AudioWaveformPreview({
  lengthBars,
  waveformData
}: {
  lengthBars: number;
  waveformData: number[] | undefined;
}) {
  const placeholderLen = Math.max(48, Math.ceil(lengthBars) * 24);
  const data =
    waveformData && waveformData.length > 0
      ? waveformData
      : Array.from({ length: placeholderLen }, (_, i) => 0.22 + 0.18 * Math.abs(Math.sin(i * 0.37)));

  const mid = PREVIEW_H / 2;
  const step = PREVIEW_W / Math.max(1, data.length - 1);
  let top = `M 0 ${mid}`;
  let bottom = '';
  data.forEach((peak, i) => {
    const x = i * step;
    const h = Math.max(1.2, Math.min(mid - 4, peak * (mid - 6)));
    top += ` L ${x} ${mid - h}`;
    bottom = ` L ${x} ${mid + h}${bottom}`;
  });
  const d = `${top} L ${PREVIEW_W} ${mid}${bottom} Z`;

  return (
    <svg
      viewBox={`0 0 ${PREVIEW_W} ${PREVIEW_H}`}
      className="h-full w-full"
      preserveAspectRatio="none"
      aria-hidden
    >
      <path d={d} fill="rgba(255,255,255,0.55)" />
      <line
        x1={0}
        x2={PREVIEW_W}
        y1={mid}
        y2={mid}
        stroke="rgba(255,255,255,0.22)"
        strokeWidth="1"
      />
    </svg>
  );
});

const AudioWaveformPreviewWithData = memo(function AudioWaveformPreviewWithData({
  lengthBars,
  trackId,
  clipWaveformData
}: {
  lengthBars: number;
  trackId: string;
  clipWaveformData: number[] | undefined;
}) {
  const cachedWaveformData = useWaveformData(trackId);
  return (
    <AudioWaveformPreview lengthBars={lengthBars} waveformData={clipWaveformData ?? cachedWaveformData} />
  );
});

export const TimelineClipBlock = memo(function TimelineClipBlock({
  clip,
  trackColor,
  trackName,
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
  const aiAffectedClipIds = useTimelineStore((s) => s.aiAffectedClipIds);
  const lastAiEditAt = useTimelineStore((s) => s.lastAiEditAt);
  const aiPitchFreezeByClipId = useTimelineStore((s) => s.aiPitchFreezeByClipId);

  const startBar = getClipStartBar(clip);
  const lengthBars = getClipLength(clip);
  const clipLeft = barToX(startBar, zoomLevel, beatsPerBar);
  const clipWidth = clipWidthPx(lengthBars, zoomLevel, beatsPerBar);

  const baseColor = getClipBaseColor(trackColor);
  const fillTop = hexToRgba(baseColor, isSelected ? 0.82 : 0.7);
  const fillBottom = hexToRgba(baseColor, isSelected ? 0.52 : 0.38);
  const { r, g, b } = hexToRgb(baseColor);

  const energy = typeof clip.energy === 'number' ? clip.energy : defaultClipEnergyFromSection(clip.section);
  const energyFilter = `brightness(${0.96 + energy * 0.06}) saturate(${1.02 + energy * 0.08})`;

  const aiSessionTtlMs = 90_000;
  const sessionActive =
    lastAiEditAt != null && aiHighlightCutoffIso != null && Date.now() - lastAiEditAt < aiSessionTtlMs;
  const isAiTouched = aiHighlightCutoffIso != null && clip.updatedAt.localeCompare(aiHighlightCutoffIso) >= 0;

  const pendingEdit = useAppStore((s) => s.pendingEdit);
  const liveProject = useAppStore((s) => s.currentProject);
  const musicalAttachments = useAppStore((s) => s.musicalAttachments);
  const [headerDragging, setHeaderDragging] = useState(false);
  const isAiContextAttached = musicalAttachments.some(
    (attachment) => attachment.source === 'timeline' && attachment.id === clip.id && attachment.trackId === clip.trackId
  );
  const isProposalRemoved = Boolean(pendingEdit?.affected.clipIdsRemoved.includes(clip.id));
  const isProposalAdded = Boolean(pendingEdit?.affected.clipIdsAdded.includes(clip.id));
  const midiPreview = resolveClipMidiPreview({
      clip,
      liveProject,
      isGhost,
      pending: pendingEdit
        ? {
            status: pendingEdit.status,
            proposedProject: pendingEdit.proposedProject,
            affected: pendingEdit.affected
          }
        : null,
      sessionFreeze: aiPitchFreezeByClipId[clip.id] ?? null,
      trackRange:
        typeof noteRangeMin === 'number' && typeof noteRangeMax === 'number'
          ? { min: noteRangeMin, max: noteRangeMax }
          : null,
      highlightActive: Boolean(
        pendingEdit?.status === 'preview' || (sessionActive && aiAffectedClipIds.includes(clip.id))
      ),
      beatsPerBar
    });
  const previewRangeMin = midiPreview.freezePitchRange ? midiPreview.noteRangeMin : noteRangeMin;
  const previewRangeMax = midiPreview.freezePitchRange ? midiPreview.noteRangeMax : noteRangeMax;

  let clipOpacity = 1;
  const proposalHighlight = aiAffectedClipIds.length > 0;
  const isProposalAffected = proposalHighlight && aiAffectedClipIds.includes(clip.id);
  if (!isGhost && !isSelected) {
    if (isProposalRemoved) {
      clipOpacity = 0.28;
    } else if (proposalHighlight) {
      clipOpacity = isProposalAffected ? 1 : 0.38;
    } else {
      clipOpacity = isSectionDimmed ? 0.45 : 1;
    }
  }

  const isAudio = clip.pattern === 'audio' || clip.kind === 'audio';
  const showTitle = clipWidth >= 36;
  const title = clipTitle(clip);

  const transitionStyle = isMoving
    ? undefined
    : 'left 120ms ease-out, width 120ms ease-out, filter 200ms ease-out, opacity 200ms ease-out, box-shadow 200ms ease-out';

  return (
    <div
      data-clip-block="true"
      data-clip-id={clip.id}
      data-ai-clip-context={isAiContextAttached ? 'true' : undefined}
      onClick={(event) => {
        event.stopPropagation();
        if (isGhost) {
          return;
        }
        onSelect(event);
      }}
      onDoubleClick={(event) => {
        event.stopPropagation();
        onDoubleClick();
      }}
      onPointerDown={isGhost ? undefined : onMoveStart}
      onContextMenu={isGhost ? undefined : onContextMenu}
      className={`absolute z-10 overflow-hidden rounded-[3px] ${
        isGhost ? 'pointer-events-none' : ''
      } ${isProposalRemoved && !isGhost ? 'ring-1 ring-red-400/35' : isProposalAdded || isGhost ? 'ring-1 ring-[#4d9bff]/40' : isProposalAffected && !isGhost ? 'ring-1 ring-[rgba(77,155,255,0.55)]' : ''} ${isAiTouched && sessionActive && !isGhost ? 'ring-1 ring-[rgba(234,179,8,0.28)]' : ''}`}
      style={{
        top: '4px',
        bottom: '4px',
        left: `${clipLeft}px`,
        width: `${clipWidth}px`,
        background: isGhost
          ? hexToRgba(baseColor, 0.18)
          : `linear-gradient(180deg, ${fillTop} 0%, ${fillBottom} 100%)`,
        border: isGhost
          ? '1px dashed rgba(255,255,255,0.22)'
          : isSelected
            ? '1px solid rgba(255,255,255,0.78)'
            : `1px solid rgba(${r},${g},${b},0.55)`,
        boxShadow: isGhost
          ? undefined
          : `${isSelected
            ? `inset 0 1px 0 rgba(255,255,255,0.28), 0 0 0 1px rgba(${r},${g},${b},0.35)`
            : 'inset 0 1px 0 rgba(255,255,255,0.16), 0 1px 2px rgba(0,0,0,0.35)'}${
            isAiContextAttached ? ', 0 0 0 1px rgba(255,255,255,0.5)' : ''
          }`,
        opacity: isGhost ? 0.4 : clipOpacity,
        filter: isGhost ? undefined : energyFilter,
        transition: transitionStyle
      }}
      title={title}
    >
      <div
        className="pointer-events-none absolute inset-y-0 left-0 w-[3px]"
        style={{ backgroundColor: baseColor }}
        aria-hidden
      />
      <div className="pointer-events-none absolute inset-0 pl-[5px] pr-[3px] pt-[18px] pb-[3px]">
        {isAudio ? (
          <AudioWaveformPreviewWithData
            lengthBars={lengthBars}
            trackId={clip.trackId}
            clipWaveformData={clip.waveformData}
          />
        ) : (
          <ClipMidiPreview
            lengthBars={lengthBars}
            notes={midiPreview.notes}
            startBar={startBar}
            freezePitchRange={midiPreview.freezePitchRange}
            beatsPerBar={beatsPerBar}
            {...(typeof previewRangeMin === 'number' ? { noteRangeMin: previewRangeMin } : {})}
            {...(typeof previewRangeMax === 'number' ? { noteRangeMax: previewRangeMax } : {})}
          />
        )}
      </div>
      {showTitle && (isGhost || isAudio) ? (
        <div className="pointer-events-none absolute inset-x-0 top-0 z-[1] flex h-[15px] items-center pl-[7px] pr-2">
          <span
            className="truncate text-[10px] font-semibold leading-none tracking-[0.02em] text-black/75"
            style={{ textShadow: '0 1px 0 rgba(255,255,255,0.25)' }}
          >
            {title}
          </span>
        </div>
      ) : null}
      {!isGhost && !isAudio ? (
        <button
          type="button"
          draggable
          data-clip-drag-header="true"
          aria-label={`Drag ${trackName || title} to Copilot`}
          title="Drag to Copilot"
          className={`absolute inset-x-[6px] top-0 z-[3] flex h-[18px] items-center gap-0.5 pl-0.5 pr-1 ${
            headerDragging ? 'cursor-grabbing' : 'cursor-grab'
          }`}
          onPointerDown={(event) => {
            event.stopPropagation();
          }}
          onClick={(event) => {
            event.stopPropagation();
          }}
          onDragStart={(event) => {
            event.stopPropagation();
            setHeaderDragging(true);
            const payload = buildTimelineClipDragPayload({
              clipId: clip.id,
              trackId: clip.trackId,
              trackName: trackName?.trim() || title,
              startBar,
              lengthBars,
              section: clip.section,
              noteCount: clip.notes?.length ?? 0
            });
            setDragPayload(event.dataTransfer, payload);
            useMusicalDragStore.getState().setPayload(payload);
          }}
          onDragEnd={() => {
            setHeaderDragging(false);
            useMusicalDragStore.getState().setPayload(null);
          }}
        >
          <GripVertical className="size-2.5 shrink-0 text-black/50" aria-hidden />
          {showTitle ? (
            <span
              className="min-w-0 truncate text-[10px] font-semibold leading-none tracking-[0.02em] text-black/75"
              style={{ textShadow: '0 1px 0 rgba(255,255,255,0.25)' }}
            >
              {title}
            </span>
          ) : null}
        </button>
      ) : null}
      {!isGhost ? (
        <>
          <button
            type="button"
            onPointerDown={(event) => {
              event.stopPropagation();
              onResizeStart('start', event);
            }}
            className="absolute inset-y-0 left-0 z-[4] w-1.5 cursor-ew-resize bg-transparent"
            aria-label={`Resize ${title} from start`}
          />
          <button
            type="button"
            onPointerDown={(event) => {
              event.stopPropagation();
              onResizeStart('end', event);
            }}
            className="absolute inset-y-0 right-0 z-[4] w-1.5 cursor-ew-resize bg-transparent"
            aria-label={`Resize ${title} from end`}
          />
        </>
      ) : null}
    </div>
  );
});
