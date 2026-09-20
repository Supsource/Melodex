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

function trackDbToPercent(db: number | undefined): number {
  const d = typeof db === 'number' ? db : -6;
  return Math.round(Math.max(0, Math.min(100, ((d + 48) / 48) * 100)));
}

function percentToTrackDb(pct: number): number {
  return Math.max(-48, Math.min(6, (pct / 100) * 48 - 48));
}

function normalizeColorInput(hex: string | undefined): string {
  const h = (hex ?? '#7C3AED').replace('#', '');
  if (h.length === 6 && /^[0-9a-fA-F]+$/.test(h)) {
    return `#${h}`;
  }
  return '#7C3AED';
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
  const removeTrack = useAppStore((state) => state.removeTrack);
  const [hoveredTrackId, setHoveredTrackId] = useState<string | null>(null);

  const handleVolumePercent = useCallback(
    (trackId: string, pct: number) => {
      const db = percentToTrackDb(pct);
      void updateTrack(trackId, (track) => ({ ...track, volume: db }));
    },
    [updateTrack]
  );

  const handleColorChange = useCallback(
    (trackId: string, hex: string) => {
      void updateTrack(trackId, (track) => ({ ...track, color: hex }));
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
        const gm = track.gmProgram ?? track.midiData?.gmProgram;

        return (
          <div
            key={track.id}
            className={`absolute left-0 right-0 flex cursor-pointer flex-col justify-center gap-0.5 border-b border-white/[0.04] px-2 py-1 transition-colors duration-150 ${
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
            <div className="flex items-center gap-1.5 min-h-0">
              <input
                type="color"
                aria-label={`Color for ${track.name}`}
                value={normalizeColorInput(track.color)}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => handleColorChange(track.id, e.target.value)}
                className="h-5 w-5 shrink-0 cursor-pointer rounded border border-white/15 bg-transparent p-0"
              />
              <span
                className="flex-1 overflow-hidden text-ellipsis whitespace-nowrap text-[12px] font-medium text-foreground"
                style={{ color: 'rgba(255,255,255,0.9)' }}
              >
                {track.name}
              </span>
              <span className="shrink-0 text-[9px] tabular-nums text-muted-foreground" title="GM program">
                GM{typeof gm === 'number' ? ` ${gm}` : ' —'}
              </span>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void toggleTrackMute(track.id);
                }}
                className="flex h-[20px] w-[20px] items-center justify-center rounded text-[10px] font-bold transition-all duration-150"
                style={{
                  backgroundColor: track.muted ? '#ef4444' : 'rgba(255,255,255,0.06)',
                  color: track.muted ? '#fff' : 'rgba(255,255,255,0.5)'
                }}
                title="Mute"
              >
                M
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void toggleTrackSolo(track.id);
                }}
                className="flex h-[20px] w-[20px] items-center justify-center rounded text-[10px] font-bold transition-all duration-150"
                style={{
                  backgroundColor: track.solo ? '#f59e0b' : 'rgba(255,255,255,0.06)',
                  color: track.solo ? '#000' : 'rgba(255,255,255,0.5)'
                }}
                title="Solo"
              >
                S
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void removeTrack(track.id);
                }}
                className="flex h-[20px] w-[20px] items-center justify-center rounded text-[10px] font-bold text-white/40 transition-all duration-150 hover:bg-red-500/25 hover:text-red-200"
                title={`Delete ${track.name}`}
                aria-label={`Delete ${track.name}`}
              >
                ×
              </button>

              <div className="ml-auto flex min-w-0 flex-1 items-center gap-1 pl-1">
                <span className="shrink-0 text-[9px] text-muted-foreground">Vol</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={trackDbToPercent(track.volume)}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => handleVolumePercent(track.id, parseInt(e.target.value, 10))}
                  className="h-1 min-w-0 flex-1 cursor-pointer appearance-none rounded-full bg-white/[0.1] outline-none"
                  style={{
                    accentColor: track.color || '#7C3AED'
                  }}
                  title="Track volume 0–100%"
                />
              </div>
            </div>
          </div>
        );
      })}
    </>
  );
});
