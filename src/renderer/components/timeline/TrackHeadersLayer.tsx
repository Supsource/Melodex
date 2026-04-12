import { memo } from 'react';

import type { Track } from '@common/types';
import { useAppStore } from '@/hooks/useAppStore';
import { Button } from '@/components/ui/button';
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
  const toggleTrackMute = useAppStore((state) => state.toggleTrackMute);
  const toggleTrackSolo = useAppStore((state) => state.toggleTrackSolo);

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
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void toggleTrackMute(track.id)}
              className={`h-6 rounded-sm border px-1.5 py-0 text-[10px] ${
                track.muted
                  ? 'border-white/20 bg-white/10 text-foreground'
                  : 'border-white/8 bg-black/18 text-muted-foreground hover:bg-white/5'
              }`}
            >
              M
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void toggleTrackSolo(track.id)}
              className={`h-6 rounded-sm border px-1.5 py-0 text-[10px] ${
                track.solo
                  ? 'border-[#f0c040]/40 bg-[#f0c040]/15 text-[#f0c040]'
                  : 'border-white/8 bg-black/18 text-muted-foreground hover:bg-white/5'
              }`}
            >
              S
            </Button>
          </div>
        </div>
      ))}
    </>
  );
});
