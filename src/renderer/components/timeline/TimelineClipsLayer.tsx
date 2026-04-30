import { memo, type CSSProperties, type PointerEvent as ReactPointerEvent, type MouseEvent as ReactMouseEvent } from 'react';

import { getTrackClips } from '@common/tracks';
import type { MidiClip, MusicProject, Track } from '@common/types';

import { TrackLane } from './TrackLane';
import { TRACK_ROW_HEIGHT_PX, type VisibleBarRange } from './timelineMath';

interface TimelineClipsLayerProps {
  activeClipId: string | null;
  ghostClip: MidiClip | null;
  ghostTrackId: string | null;
  selectedClipId: string | null;
  projectDurationBars: number;
  tracks: Track[];
  startIndex: number;
  visibleBars: VisibleBarRange;
  zoomLevel: number;
  onAddClip: (trackId: string, barStart: number) => Promise<void>;
  onDrawClip?: ((trackId: string, barStart: number, barLength: number) => Promise<void>) | undefined;
  onClipSelect: (clipId: string, trackId: string) => void;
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
  onRequestGenerate?: (trackId: string, clip: MidiClip) => void;
  style?: CSSProperties;
  roleGroupSeparatorTop?: boolean[];
  focusProject: MusicProject | null;
  focusedSectionId: string | null;
}

function intersectsVisibleRange(clip: MidiClip, visibleBars: VisibleBarRange): boolean {
  const clipStart = clip.startBar;
  const clipEnd = clip.startBar + clip.lengthBars;

  return clipStart < visibleBars.endBar + 1 && clipEnd > visibleBars.startBar;
}

/** Full-song enforcement placeholder with no MIDI — confuses users vs real section clips. */
function isHiddenTimelinePlaceholder(clip: MidiClip): boolean {
  return clip.pattern === 'enforced-global' && clip.notes.length === 0;
}

export const TimelineClipsLayer = memo(function TimelineClipsLayer({
  activeClipId,
  ghostClip,
  ghostTrackId,
  selectedClipId,
  projectDurationBars,
  tracks,
  startIndex,
  visibleBars,
  zoomLevel,
  onAddClip,
  onDrawClip,
  onClipSelect,
  onClipDoubleClick,
  onContextMenu,
  onMoveClipStart,
  onResizeClipStart,
  onRequestGenerate,
  style,
  roleGroupSeparatorTop,
  focusProject,
  focusedSectionId
}: TimelineClipsLayerProps) {
  return (
    <div className="absolute left-0 right-0" style={style}>
      {tracks.map((track, index) => {
        const clips = [...getTrackClips(track)]
          .sort((a, b) => a.startBar - b.startBar)
          .filter((clip) => !isHiddenTimelinePlaceholder(clip))
          .filter((clip) => intersectsVisibleRange(clip, visibleBars));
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
              selectedClipId={selectedClipId}
              clips={clips}
              laneIndex={startIndex + index}
              onAddClip={onAddClip}
              onDrawClip={onDrawClip}
              onClipDoubleClick={onClipDoubleClick}
              onClipSelect={onClipSelect}
              onContextMenu={(event, clipId, barStart) => onContextMenu(event, track.id, clipId, barStart)}
              onMoveClipStart={(event, clip, laneClips) => onMoveClipStart(event, track.id, clip, laneClips)}
              onResizeClipStart={(edge, event, clip, laneClips) =>
                onResizeClipStart(edge, event, track.id, clip, laneClips)
              }
              onRequestGenerate={
                onRequestGenerate ? (clip) => onRequestGenerate(track.id, clip) : undefined
              }
              ghostClip={visibleGhostClip}
              projectDurationBars={projectDurationBars}
              track={track}
              zoomLevel={zoomLevel}
              focusProject={focusProject}
              focusedSectionId={focusedSectionId}
            />
          </div>
        );
      })}
    </div>
  );
});
