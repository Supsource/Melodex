import { memo, type CSSProperties, type PointerEvent as ReactPointerEvent, type MouseEvent as ReactMouseEvent } from 'react';

import { getClipLength, getClipStartBar } from '@common/project';
import type { MidiClip, MusicProject, Track } from '@common/types';

import { visibleTrackClips } from './visibleTrackClips';
import { TrackLane } from './TrackLane';
import { TRACK_ROW_HEIGHT_PX, type VisibleBarRange } from './timelineMath';

interface TimelineClipsLayerProps {
  activeClipId: string | null;
  ghostClip: MidiClip | null;
  ghostTrackId: string | null;
  selectedClipIds: ReadonlySet<string>;
  projectDurationBars: number;
  tracks: Track[];
  startIndex: number;
  visibleBars: VisibleBarRange;
  zoomLevel: number;
  onAddClip: (trackId: string, barStart: number) => Promise<void>;
  onSeekBar: (barStart: number) => void;
  onLaneClearSelection: () => void;
  onClipSelect: (clipId: string, trackId: string, event: React.MouseEvent) => void;
  onClipDoubleClick: (trackId: string, clipId: string) => void;
  onContextMenu: (event: ReactMouseEvent<HTMLDivElement>, trackId: string, clipId?: string, barStart?: number) => void;
  onMoveClipStart: (event: ReactPointerEvent<HTMLDivElement>, trackId: string, clip: MidiClip, clips: MidiClip[]) => void;
  onResizeClipStart: (
    edge: 'start' | 'end',
    event: ReactPointerEvent<HTMLButtonElement>,
    trackId: string,
    clip: MidiClip,
    clips: MidiClip[]
  ) => void;
  style?: CSSProperties;
  roleGroupSeparatorTop?: boolean[];
  focusProject: MusicProject | null;
  focusedSectionId: string | null;
  beatsPerBar: number;
  onRubberBand?: (payload: { startX: number; startY: number; endX: number; endY: number; shiftKey: boolean }) => void;
  onRubberBandMove?: (rect: { startX: number; startY: number; endX: number; endY: number } | null) => void;
}

function intersectsVisibleRange(clip: MidiClip, visibleBars: VisibleBarRange): boolean {
  const clipStart = getClipStartBar(clip);
  const clipEnd = clipStart + getClipLength(clip);

  return clipStart < visibleBars.endBar + 1 && clipEnd > visibleBars.startBar;
}

export const TimelineClipsLayer = memo(function TimelineClipsLayer({
  activeClipId,
  ghostClip,
  ghostTrackId,
  selectedClipIds,
  projectDurationBars,
  tracks,
  startIndex,
  visibleBars,
  zoomLevel,
  onAddClip,
  onSeekBar,
  onLaneClearSelection,
  onClipSelect,
  onClipDoubleClick,
  onContextMenu,
  onMoveClipStart,
  onResizeClipStart,
  style,
  roleGroupSeparatorTop,
  focusProject,
  focusedSectionId,
  beatsPerBar,
  onRubberBand,
  onRubberBandMove
}: TimelineClipsLayerProps) {
  return (
    <div className="absolute left-0 right-0" style={style}>
      {tracks.map((track, index) => {
        const clips = visibleTrackClips(focusProject, track).filter((clip) =>
          intersectsVisibleRange(clip, visibleBars)
        );
        const visibleGhostClip =
          ghostTrackId === track.id && ghostClip && intersectsVisibleRange(ghostClip, visibleBars)
            ? ghostClip
            : null;

        const groupSep = roleGroupSeparatorTop?.[index] ?? false;

        return (
          <div
            key={track.id}
            className={`absolute left-0 right-0 ${groupSep ? 'border-t border-white/[0.12]' : ''}`}
            style={{ top: `${(startIndex + index) * TRACK_ROW_HEIGHT_PX}px`, height: TRACK_ROW_HEIGHT_PX }}
          >
            <TrackLane
              activeClipId={activeClipId}
              selectedClipIds={selectedClipIds}
              clips={clips}
              laneIndex={startIndex + index}
              onAddClip={onAddClip}
              onSeekBar={onSeekBar}
              onLaneClearSelection={onLaneClearSelection}
              onClipDoubleClick={onClipDoubleClick}
              onClipSelect={onClipSelect}
              onContextMenu={(event, clipId, barStart) => onContextMenu(event, track.id, clipId, barStart)}
              onMoveClipStart={(event, clip, laneClips) => onMoveClipStart(event, track.id, clip, laneClips)}
              onResizeClipStart={(edge, event, clip, laneClips) =>
                onResizeClipStart(edge, event, track.id, clip, laneClips)
              }
              ghostClip={visibleGhostClip}
              projectDurationBars={projectDurationBars}
              track={track}
              zoomLevel={zoomLevel}
              focusProject={focusProject}
              focusedSectionId={focusedSectionId}
              beatsPerBar={beatsPerBar}
              {...(onRubberBand ? { onRubberBand } : {})}
              {...(onRubberBandMove ? { onRubberBandMove } : {})}
            />
          </div>
        );
      })}
    </div>
  );
});
