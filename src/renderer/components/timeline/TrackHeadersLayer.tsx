import { memo } from 'react';

import type { Track } from '@common/types';

import { TRACK_ROW_HEIGHT_PX } from './timelineMath';

interface TrackHeadersLayerProps {
  tracks: Track[];
  startIndex: number;
  scrollY: number;
}

export const TrackHeadersLayer = memo(function TrackHeadersLayer({
  tracks,
  startIndex,
  scrollY
}: TrackHeadersLayerProps) {
  return (
    <>
      {tracks.map((track, index) => (
        <div
          key={track.id}
          className="absolute left-0 right-0 flex items-center justify-between border-b border-white/6 bg-[linear-gradient(180deg,rgba(255,255,255,0.02),transparent)] px-3"
          style={{
            top: `${(startIndex + index) * TRACK_ROW_HEIGHT_PX - scrollY}px`,
            height: TRACK_ROW_HEIGHT_PX
          }}
        >
          <div className="min-w-0">
            <div className="truncate text-sm font-medium text-foreground">{track.name}</div>
            <div className="mt-1 text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
              {track.type}
            </div>
          </div>
          <div className="flex gap-1">
            <div className="rounded-sm border border-white/8 bg-black/18 px-1.5 py-0.5 text-[10px] text-muted-foreground">
              M
            </div>
            <div className="rounded-sm border border-white/8 bg-black/18 px-1.5 py-0.5 text-[10px] text-muted-foreground">
              S
            </div>
          </div>
        </div>
      ))}
    </>
  );
});
