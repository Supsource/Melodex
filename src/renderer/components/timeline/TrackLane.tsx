import { memo, type CSSProperties, type MouseEvent, type PointerEvent } from 'react';

import { findSectionAtBar } from '@common/project';
import type { MidiClip, MusicProject, Track } from '@common/types';

import { LANE_INSET_PX, TRACK_ROW_HEIGHT_PX, xToBar, xToBarPosition } from './timelineMath';
import { TimelineClipBlock } from './TimelineClipBlock';

interface TrackLaneProps {
  activeClipId?: string | null;
  selectedClipId?: string | null;
  clips: MidiClip[];
  ghostClip?: MidiClip | null;
  laneIndex: number;
  onAddClip: (trackId: string, barStart: number) => Promise<void>;
  onSeekBar: (barStart: number) => void;
  onLaneClearSelection: () => void;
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
  projectDurationBars: number;
  track: Track;
  zoomLevel: number;
  focusProject: MusicProject | null;
  focusedSectionId: string | null;
  beatsPerBar: number;
}

export const TrackLane = memo(function TrackLane({
  activeClipId,
  selectedClipId,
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
  beatsPerBar
}: TrackLaneProps) {
  const handleLanePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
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

    onLaneClearSelection();
    onSeekBar(barStart);
  };

  const isEven = laneIndex % 2 === 0;
  const laneStyle = {
    background: isEven ? 'rgba(255,255,255,0.022)' : 'rgba(0,0,0,0.06)'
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
          isMoving={activeClipId === clip.id}
          isSelected={selectedClipId === clip.id}
          isSectionDimmed={clipSectionDimmed(clip)}
          onDoubleClick={() => onClipDoubleClick(track.id, clip.id)}
          onContextMenu={(event) => onContextMenu(event, clip.id)}
          onSelect={() => onClipSelect(clip.id, track.id)}
          onMoveStart={(event) => onMoveClipStart(event, clip, clips)}
          onResizeStart={(edge, event) => onResizeClipStart(edge, event, clip, clips)}
          zoomLevel={zoomLevel}
        />
      ))}
      {ghostClip ? (
        <TimelineClipBlock
          clip={ghostClip}
          beatsPerBar={beatsPerBar}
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
    </div>
  );
});
