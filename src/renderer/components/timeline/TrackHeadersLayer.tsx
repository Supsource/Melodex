import { memo, useCallback, useState } from 'react';

import type { Track } from '@common/types';
import { useAppStore } from '@/hooks/useAppStore';
import { TRACK_ROW_HEIGHT_PX } from './timelineMath';

interface TrackHeadersLayerProps {
  tracks: Track[];
  startIndex: number;
  scrollY: number;
  selectedTrackId?: string | null;
  onSelectTrack?: (trackId: string | null) => void;
  /** When true, draw a subtle separator above this row (role group boundary). */
  roleGroupSeparatorTop?: boolean[];
}

export const TrackHeadersLayer = memo(function TrackHeadersLayer({
  tracks,
  startIndex,
  scrollY,
  selectedTrackId,
  onSelectTrack,
  roleGroupSeparatorTop
}: TrackHeadersLayerProps) {
  const toggleTrackMute = useAppStore((state) => state.toggleTrackMute);
  const toggleTrackSolo = useAppStore((state) => state.toggleTrackSolo);
  const updateTrack = useAppStore((state) => state.updateTrack);
  const [hoveredTrackId, setHoveredTrackId] = useState<string | null>(null);

  const handleVolumeChange = useCallback(
    (trackId: string, volume: number) => {
      void updateTrack(trackId, (track) => ({ ...track, volume }));
    },
    [updateTrack]
  );

  const handleRowClick = useCallback(
    (trackId: string) => {
      if (onSelectTrack) {
        onSelectTrack(selectedTrackId === trackId ? null : trackId);
      }
    },
    [onSelectTrack, selectedTrackId]
  );

  return (
    <>
      {tracks.map((track, index) => {
        const isHovered = hoveredTrackId === track.id;
        const isSelected = selectedTrackId === track.id;
        const top = (startIndex + index) * TRACK_ROW_HEIGHT_PX - scrollY;
        const groupSep = roleGroupSeparatorTop?.[index] ?? false;

        return (
          <div
            key={track.id}
            className={`absolute left-0 right-0 flex cursor-pointer flex-col justify-center gap-1 border-b border-white/[0.04] px-2 py-1.5 transition-colors duration-150 ${
              groupSep ? 'border-t border-white/[0.12]' : ''
            }`}
            style={{
              top: `${top}px`,
              height: TRACK_ROW_HEIGHT_PX,
              backgroundColor: isSelected 
                ? 'rgba(255,255,255,0.06)' 
                : isHovered 
                  ? 'rgba(255,255,255,0.03)' 
                  : 'transparent'
            }}
            onMouseEnter={() => setHoveredTrackId(track.id)}
            onMouseLeave={() => setHoveredTrackId(null)}
            onClick={() => handleRowClick(track.id)}
          >
            <div className="flex items-center gap-1.5">
              <div
                className="shrink-0 rounded-sm"
                style={{
                  width: 4,
                  height: 20,
                  backgroundColor: track.color || '#7C3AED'
                }}
              />
              <span className="flex-1 overflow-hidden text-ellipsis whitespace-nowrap text-[13px] font-medium text-foreground" style={{ color: 'rgba(255,255,255,0.9)' }}>
                {track.name}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void toggleTrackMute(track.id);
                }}
                className="flex h-[22px] w-[22px] items-center justify-center rounded text-[11px] font-bold transition-all duration-150"
                style={{
                  backgroundColor: track.muted ? '#ef4444' : 'rgba(255,255,255,0.06)',
                  color: track.muted ? '#fff' : 'rgba(255,255,255,0.5)'
                }}
              >
                M
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void toggleTrackSolo(track.id);
                }}
                className="flex h-[22px] w-[22px] items-center justify-center rounded text-[11px] font-bold transition-all duration-150"
                style={{
                  backgroundColor: track.solo ? '#f59e0b' : 'rgba(255,255,255,0.06)',
                  color: track.solo ? '#000' : 'rgba(255,255,255,0.5)'
                }}
              >
                S
              </button>
              
              <div className="relative ml-auto h-3 flex-1 max-w-[80px]">
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.01"
                  value={track.volume ?? 0.8}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => handleVolumeChange(track.id, parseFloat(e.target.value))}
                  className="absolute h-1 w-full cursor-pointer appearance-none rounded-full bg-white/[0.1] outline-none"
                  style={{
                    background: `linear-gradient(to right, ${track.color || '#7C3AED'} 0%, ${track.color || '#7C3AED'} ${(track.volume ?? 0.8) * 100}%, rgba(255,255,255,0.1) ${(track.volume ?? 0.8) * 100}%, rgba(255,255,255,0.1) 100%)`
                  }}
                />
              </div>
            </div>
          </div>
        );
      })}
    </>
  );
});