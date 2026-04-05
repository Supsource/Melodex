import type { MouseEvent } from 'react';

import type { MidiClip, Track } from '@common/types';

import { LANE_INSET_PX, TRACK_ROW_HEIGHT_PX, xToBar } from './timelineMath';
import { TimelineClipBlock } from './TimelineClipBlock';

interface TrackLaneProps {
  activeClipId?: string | null;
  selectedClipId?: string | null;
  clips: MidiClip[];
  onAddClip: (trackId: string, barStart: number) => Promise<void>;
  onClipSelect: (clipId: string, trackId: string) => void;
  onContextMenu: (event: MouseEvent<HTMLDivElement>, clipId?: string, barStart?: number) => void;
  onMoveClipStart: (event: MouseEvent<HTMLDivElement>, clip: MidiClip, clips: MidiClip[]) => void;
  onResizeClipStart: (
    edge: 'start' | 'end',
    event: MouseEvent<HTMLButtonElement>,
    clip: MidiClip,
    clips: MidiClip[]
  ) => void;
  projectDurationBars: number;
  track: Track;
  zoomLevel: number;
}

export function TrackLane({
  activeClipId,
  selectedClipId,
  clips,
  onAddClip,
  onClipSelect,
  onContextMenu,
  onMoveClipStart,
  onResizeClipStart,
  projectDurationBars,
  track,
  zoomLevel
}: TrackLaneProps) {
  return (
    <div
      data-track-lane="true"
      className="relative border-b border-white/6 bg-[linear-gradient(180deg,rgba(255,255,255,0.015),transparent)]"
      style={{ height: TRACK_ROW_HEIGHT_PX }}
      onDoubleClick={(event) => {
        const bounds = event.currentTarget.getBoundingClientRect();
        const barStart = Math.max(1, Math.min(projectDurationBars, xToBar(event.clientX - bounds.left - LANE_INSET_PX, zoomLevel)));
        void onAddClip(track.id, barStart);
      }}
      onContextMenu={(event) => {
        const bounds = event.currentTarget.getBoundingClientRect();
        const barStart = Math.max(1, Math.min(projectDurationBars, xToBar(event.clientX - bounds.left - LANE_INSET_PX, zoomLevel)));
        onContextMenu(event, undefined, barStart);
      }}
    >
      {clips.map((clip, index) => (
        <TimelineClipBlock
          key={clip.id}
          clip={clip}
          colorIndex={index}
          isMoving={activeClipId === clip.id}
          isSelected={selectedClipId === clip.id}
          onContextMenu={(event) => onContextMenu(event, clip.id)}
          onSelect={() => onClipSelect(clip.id, track.id)}
          onMoveStart={(event) => onMoveClipStart(event, clip, clips)}
          onResizeStart={(edge, event) => onResizeClipStart(edge, event, clip, clips)}
          zoomLevel={zoomLevel}
        />
      ))}
    </div>
  );
}
