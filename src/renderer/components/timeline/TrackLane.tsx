import { memo, type CSSProperties, type MouseEvent, type PointerEvent } from 'react';

import { findSectionAtBar } from '@common/project';
import type { MidiClip, MusicProject, Track } from '@common/types';

import { LANE_INSET_PX, TRACK_ROW_HEIGHT_PX, xToBar, xToBarPosition } from './timelineMath';
import { TimelineClipBlock } from './TimelineClipBlock';
import { useAppStore } from '@/hooks/useAppStore';
import { getTrackClips } from '@common/tracks';

interface TrackLaneProps {
  activeClipId?: string | null;
  selectedClipIds?: ReadonlySet<string>;
  clips: MidiClip[];
  ghostClip?: MidiClip | null;
  laneIndex: number;
  onAddClip: (trackId: string, barStart: number) => Promise<void>;
  onSeekBar: (barStart: number) => void;
  onLaneClearSelection: () => void;
  onClipDoubleClick: (trackId: string, clipId: string) => void;
  onClipSelect: (clipId: string, trackId: string, event: MouseEvent) => void;
  onContextMenu: (event: MouseEvent<HTMLDivElement>, clipId?: string, barStart?: number) => void;
  onMoveClipStart: (event: PointerEvent<HTMLDivElement>, clip: MidiClip, clips: MidiClip[]) => void;
  onResizeClipStart: (
    edge: 'start' | 'end',
    event: PointerEvent<HTMLButtonElement>,
    clip: MidiClip,
    clips: MidiClip[]
  ) => void;
  projectDurationBars: number;
  track: Track;
  zoomLevel: number;
  focusProject: MusicProject | null;
  focusedSectionId: string | null;
  onRubberBand?: (payload: { startX: number; startY: number; endX: number; endY: number; shiftKey: boolean }) => void;
  onRubberBandMove?: (rect: { startX: number; startY: number; endX: number; endY: number } | null) => void;
  beatsPerBar: number;
}

export const TrackLane = memo(function TrackLane({
  activeClipId,
  selectedClipIds,
  clips,
  ghostClip,
  laneIndex,
  onAddClip,
  onSeekBar,
  onLaneClearSelection,
  onClipDoubleClick,
  onClipSelect,
  onContextMenu,
  onMoveClipStart,
  onResizeClipStart,
  projectDurationBars,
  track,
  zoomLevel,
  focusProject,
  focusedSectionId,
  beatsPerBar,
  onRubberBand,
  onRubberBandMove
}: TrackLaneProps) {
  const pendingEdit = useAppStore((s) => s.pendingEdit);
  const proposedAddedClips = (() => {
    if (!pendingEdit || pendingEdit.status === 'invalid' || pendingEdit.status === 'clarification') {
      return [] as MidiClip[];
    }
    const proposedTrack = pendingEdit.proposedProject.tracks.find((entry) => entry.id === track.id);
    if (!proposedTrack) {
      return [] as MidiClip[];
    }
    const liveIds = new Set(clips.map((clip) => clip.id));
    return getTrackClips(proposedTrack).filter((clip) => (
      pendingEdit.affected.clipIdsAdded.includes(clip.id) && !liveIds.has(clip.id)
    ));
  })();
  const handleLanePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;

    if (target.closest('[data-clip-block="true"]')) {
      return;
    }

    if (event.button !== 0) {
      return;
    }

    const bounds = event.currentTarget.getBoundingClientRect();
    const rawBar = xToBarPosition(event.clientX - bounds.left - LANE_INSET_PX, zoomLevel, beatsPerBar);
    const barStart = Math.max(1, Math.min(projectDurationBars, rawBar));

    const startX = event.clientX;
    const startY = event.clientY;
    const shiftKey = event.shiftKey;
    let lastX = startX;
    let lastY = startY;

    const onMove = (ev: Event) => {
      const pe = ev as globalThis.PointerEvent;
      lastX = pe.clientX;
      lastY = pe.clientY;
      const w = Math.abs(pe.clientX - startX);
      const h = Math.abs(pe.clientY - startY);
      if (w >= 8 || h >= 8) {
        onRubberBandMove?.({ startX, startY, endX: pe.clientX, endY: pe.clientY });
      }
    };

    const onUp = (ev: Event) => {
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointermove', onMove);
      onRubberBandMove?.(null);
      const pe = ev as globalThis.PointerEvent;
      const endX = pe.clientX || lastX;
      const endY = pe.clientY || lastY;
      const w = Math.abs(endX - startX);
      const h = Math.abs(endY - startY);
      if (w < 8 && h < 8) {
        onLaneClearSelection();
        onSeekBar(barStart);
      } else if (onRubberBand) {
        onRubberBand({
          startX,
          startY,
          endX,
          endY,
          shiftKey: shiftKey || pe.shiftKey
        });
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp, { once: true });
  };

  const isEven = laneIndex % 2 === 0;
  const laneStyle = {
    background: isEven ? 'rgba(255,255,255,0.028)' : 'rgba(0,0,0,0.22)',
    boxShadow: 'inset 0 -1px 0 rgba(255,255,255,0.04)'
  } satisfies CSSProperties;

  const clipSectionDimmed = (clip: MidiClip) => {
    if (!focusProject || !focusedSectionId) {
      return false;
    }
    const sec = findSectionAtBar(focusProject, clip.startBar);
    return sec?.id !== focusedSectionId;
  };

  return (
    <div
      data-track-lane="true"
      data-track-id={track.id}
      className="relative border-b border-[var(--timeline-border-subtle,rgba(255,255,255,0.06))]"
      style={{ height: TRACK_ROW_HEIGHT_PX, ...laneStyle }}
      onPointerDown={handleLanePointerDown}
      onDoubleClick={(event) => {
        if (event.target instanceof HTMLElement && event.target.closest('[data-clip-block="true"]')) {
          const clipBlock = event.target.closest('[data-clip-block="true"]') as HTMLElement;
          const clipId = clipBlock.dataset.clipId;
          if (clipId) {
            onClipDoubleClick(track.id, clipId);
          }
          return;
        }

        const bounds = event.currentTarget.getBoundingClientRect();
        const barStart = Math.max(
          1,
          Math.min(projectDurationBars, xToBar(event.clientX - bounds.left - LANE_INSET_PX, zoomLevel, beatsPerBar))
        );
        void onAddClip(track.id, barStart);
      }}
      onContextMenu={(event) => {
        const bounds = event.currentTarget.getBoundingClientRect();
        const barStart = Math.max(
          1,
          Math.min(projectDurationBars, xToBar(event.clientX - bounds.left - LANE_INSET_PX, zoomLevel, beatsPerBar))
        );
        onContextMenu(event, undefined, barStart);
      }}
    >
      {clips.map((clip) => (
        <TimelineClipBlock
          key={`${track.id}-${clip.id}`}
          clip={clip}
          beatsPerBar={beatsPerBar}
          {...(typeof track.midiData?.noteRangeMin === 'number'
            ? { noteRangeMin: track.midiData.noteRangeMin }
            : {})}
          {...(typeof track.midiData?.noteRangeMax === 'number'
            ? { noteRangeMax: track.midiData.noteRangeMax }
            : {})}
          trackColor={track.color}
          trackName={track.name}
          isMoving={activeClipId === clip.id}
          isSelected={selectedClipIds?.has(clip.id) ?? false}
          isSectionDimmed={clipSectionDimmed(clip)}
          onDoubleClick={() => onClipDoubleClick(track.id, clip.id)}
          onContextMenu={(event) => onContextMenu(event, clip.id)}
          onSelect={(ev) => onClipSelect(clip.id, track.id, ev)}
          onMoveStart={(event) => onMoveClipStart(event, clip, clips)}
          onResizeStart={(edge, event) => onResizeClipStart(edge, event, clip, clips)}
          zoomLevel={zoomLevel}
        />
      ))}
      {proposedAddedClips.map((clip) => (
        <TimelineClipBlock
          key={`${track.id}-proposed-${clip.id}`}
          clip={clip}
          beatsPerBar={beatsPerBar}
          trackColor={track.color}
          trackName={track.name}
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
      ))}
      {ghostClip ? (
        <TimelineClipBlock
          clip={ghostClip}
          beatsPerBar={beatsPerBar}
          trackColor={track.color}
          trackName={track.name}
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
    </div>
  );
});
