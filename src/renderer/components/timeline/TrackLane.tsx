import { memo, useRef, useState, type MouseEvent, type PointerEvent } from 'react';

import { findSectionAtBar } from '@common/project';
import type { MidiClip, MusicProject, Track } from '@common/types';

import {
  LANE_INSET_PX,
  TRACK_ROW_HEIGHT_PX,
  barLengthToWidth,
  barToX,
  pixelsPerBar,
  xToBar
} from './timelineMath';
import { TimelineClipBlock } from './TimelineClipBlock';
import { accent, hexToRgba, surface } from './timelineTheme';

interface TrackLaneProps {
  activeClipId?: string | null;
  selectedClipId?: string | null;
  clips: MidiClip[];
  ghostClip?: MidiClip | null;
  laneIndex: number;
  /** Single-click create (back-compat path used by context menu and tap-to-add). */
  onAddClip: (trackId: string, barStart: number) => Promise<void>;
  /** Drag-to-draw create. When defined, drag distance >= 1 bar uses this; click falls back to onAddClip. */
  onDrawClip?: ((trackId: string, barStart: number, barLength: number) => Promise<void>) | undefined;
  onClipDoubleClick: (trackId: string, clipId: string) => void;
  onClipSelect: (clipId: string, trackId: string) => void;
  onContextMenu: (event: MouseEvent<HTMLDivElement>, clipId?: string, barStart?: number) => void;
  onMoveClipStart: (event: PointerEvent<HTMLDivElement>, clip: MidiClip, clips: MidiClip[]) => void;
  onResizeClipStart: (
    edge: 'start' | 'end',
    event: PointerEvent<HTMLButtonElement>,
    clip: MidiClip,
    clips: MidiClip[]
  ) => void;
  onRequestGenerate?: ((clip: MidiClip) => void) | undefined;
  projectDurationBars: number;
  track: Track;
  zoomLevel: number;
  focusProject: MusicProject | null;
  focusedSectionId: string | null;
}

interface DrawState {
  startBar: number;
  endBar: number;
  pointerId: number;
  startClientX: number;
  hasDragged: boolean;
}

const CLIP_DRAW_DRAG_THRESHOLD_PX = 6;
const FALLBACK_CLICK_LENGTH_BARS = 4;

export const TrackLane = memo(function TrackLane({
  activeClipId,
  selectedClipId,
  clips,
  ghostClip,
  laneIndex,
  onAddClip,
  onDrawClip,
  onClipDoubleClick,
  onClipSelect,
  onContextMenu,
  onMoveClipStart,
  onResizeClipStart,
  onRequestGenerate,
  projectDurationBars,
  track,
  zoomLevel,
  focusProject,
  focusedSectionId
}: TrackLaneProps) {
  const laneRef = useRef<HTMLDivElement | null>(null);
  const [drawState, setDrawState] = useState<DrawState | null>(null);

  const barAtClientX = (clientX: number): number => {
    const lane = laneRef.current;
    if (!lane) {
      return 1;
    }
    const bounds = lane.getBoundingClientRect();
    const localX = clientX - bounds.left - LANE_INSET_PX;
    return Math.max(1, Math.min(projectDurationBars, xToBar(localX, zoomLevel)));
  };

  /** Largest barLength starting at `startBar` that doesn't overlap an existing clip. */
  const maxLengthFromBar = (startBar: number): number => {
    const next = clips.find((clip) => clip.startBar > startBar);
    if (next) {
      return Math.max(1, next.startBar - startBar);
    }
    return Math.max(1, projectDurationBars - startBar + 1);
  };

  const handleLanePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;

    if (target.closest('[data-clip-block="true"]')) {
      return;
    }

    if (event.button !== 0) {
      return;
    }

    const startBar = barAtClientX(event.clientX);

    // Don't start a draw inside an existing clip.
    const overlaps = clips.some(
      (clip) => startBar >= clip.startBar && startBar < clip.startBar + clip.lengthBars
    );
    if (overlaps) {
      return;
    }

    event.preventDefault();
    setDrawState({
      startBar,
      endBar: startBar,
      pointerId: event.pointerId,
      startClientX: event.clientX,
      hasDragged: false
    });
  };

  const handleLanePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drawState || event.pointerId !== drawState.pointerId) {
      return;
    }

    const movedPx = Math.abs(event.clientX - drawState.startClientX);
    const dragged = drawState.hasDragged || movedPx >= CLIP_DRAW_DRAG_THRESHOLD_PX;

    const cursorBar = barAtClientX(event.clientX);
    const cap = maxLengthFromBar(drawState.startBar);
    const maxEndBarExclusive = drawState.startBar + cap; // exclusive
    // Clamp end to within the available range (cursor can be left of start; we collapse to start).
    const endBar = Math.max(drawState.startBar, Math.min(maxEndBarExclusive - 1, cursorBar));

    if (endBar === drawState.endBar && dragged === drawState.hasDragged) {
      return;
    }

    setDrawState({
      ...drawState,
      endBar,
      hasDragged: dragged
    });
  };

  const finishDraw = (event: PointerEvent<HTMLDivElement>, commit: boolean) => {
    if (!drawState || event.pointerId !== drawState.pointerId) {
      return;
    }

    const { startBar, endBar, hasDragged } = drawState;
    setDrawState(null);

    if (!commit) {
      return;
    }

    if (hasDragged && onDrawClip) {
      const length = Math.max(1, endBar - startBar + 1);
      const clamped = Math.min(length, maxLengthFromBar(startBar));
      void onDrawClip(track.id, startBar, clamped);
      return;
    }

    // Fallback: simple click → use existing 4-bar add behavior (preserves old UX).
    void onAddClip(track.id, startBar);
  };

  const handleLanePointerUp = (event: PointerEvent<HTMLDivElement>) => finishDraw(event, true);
  const handleLanePointerCancel = (event: PointerEvent<HTMLDivElement>) => finishDraw(event, false);

  void laneIndex; // section tints carry the rhythm — no zebra striping

  const clipSectionDimmed = (clip: MidiClip) => {
    if (!focusProject || !focusedSectionId) {
      return false;
    }
    const sec = findSectionAtBar(focusProject, clip.startBar);
    return sec?.id !== focusedSectionId;
  };

  const drawGhostStyle = (() => {
    if (!drawState || !drawState.hasDragged) {
      return null;
    }
    const length = Math.max(1, drawState.endBar - drawState.startBar + 1);
    const clamped = Math.min(length, maxLengthFromBar(drawState.startBar));
    const left = barToX(drawState.startBar, zoomLevel);
    const width = barLengthToWidth(clamped, zoomLevel);
    return {
      left,
      width: Math.max(2, width - 2),
      bars: clamped
    };
  })();

  void FALLBACK_CLICK_LENGTH_BARS; // exported intent only — actual length is App.handleAddClip's default
  void pixelsPerBar; // imported for any future drag math; harmless when unused

  return (
    <div
      ref={laneRef}
      data-track-lane="true"
      data-track-id={track.id}
      className="relative border-b"
      style={{ height: TRACK_ROW_HEIGHT_PX, borderColor: surface.hairline, background: 'transparent' }}
      onPointerDown={handleLanePointerDown}
      onPointerMove={handleLanePointerMove}
      onPointerUp={handleLanePointerUp}
      onPointerCancel={handleLanePointerCancel}
      onDoubleClick={(event) => {
        if (event.target instanceof HTMLElement && event.target.closest('[data-clip-block="true"]')) {
          const clipBlock = event.target.closest('[data-clip-block="true"]') as HTMLElement;
          const clipId = clipBlock.dataset.clipId;
          if (clipId) {
            onClipDoubleClick(track.id, clipId);
          }
          return;
        }
      }}
      onContextMenu={(event) => {
        const bounds = event.currentTarget.getBoundingClientRect();
        const barStart = Math.max(1, Math.min(projectDurationBars, xToBar(event.clientX - bounds.left - LANE_INSET_PX, zoomLevel)));
        onContextMenu(event, undefined, barStart);
      }}
    >
      {clips.map((clip) => (
        <TimelineClipBlock
          key={`${track.id}-${clip.id}`}
          clip={clip}
          trackColor={track.color}
          isMoving={activeClipId === clip.id}
          isSelected={selectedClipId === clip.id}
          isSectionDimmed={clipSectionDimmed(clip)}
          onDoubleClick={() => onClipDoubleClick(track.id, clip.id)}
          onContextMenu={(event) => onContextMenu(event, clip.id)}
          onSelect={() => onClipSelect(clip.id, track.id)}
          onMoveStart={(event) => onMoveClipStart(event, clip, clips)}
          onResizeStart={(edge, event) => onResizeClipStart(edge, event, clip, clips)}
          onRequestGenerate={onRequestGenerate}
          zoomLevel={zoomLevel}
        />
      ))}
      {ghostClip ? (
        <TimelineClipBlock
          clip={ghostClip}
          trackColor={track.color}
          isGhost={true}
          isMoving={false}
          isSelected={false}
          isSectionDimmed={false}
          onDoubleClick={() => {}}
          onContextMenu={() => {}}
          onSelect={() => {}}
          onMoveStart={() => {}}
          onResizeStart={() => {}}
          zoomLevel={zoomLevel}
        />
      ) : null}
      {drawGhostStyle ? (
        <div
          aria-hidden
          className="pointer-events-none absolute top-1 bottom-1 rounded-[5px] border border-dashed"
          style={{
            left: drawGhostStyle.left,
            width: drawGhostStyle.width,
            borderColor: hexToRgba(accent.blue, 0.7),
            background: hexToRgba(accent.blue, 0.12),
            boxShadow: `inset 0 0 0 1px ${hexToRgba(accent.blueBright, 0.18)}`
          }}
        >
          <div
            className="absolute right-1 top-1 rounded-sm px-1 py-px text-[9px] font-semibold uppercase tracking-[0.14em]"
            style={{
              background: hexToRgba(accent.blue, 0.85),
              color: '#0b1117'
            }}
          >
            {drawGhostStyle.bars} bar{drawGhostStyle.bars === 1 ? '' : 's'}
          </div>
        </div>
      ) : null}
    </div>
  );
});
