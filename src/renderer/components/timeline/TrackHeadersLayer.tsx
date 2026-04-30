import { memo, useCallback, useState } from 'react';

import type { Track } from '@common/types';
import { useAppStore } from '@/hooks/useAppStore';
import { TRACK_ROW_HEIGHT_PX } from './timelineMath';
import { accent, hexToRgba, surface, text, typography } from './timelineTheme';

interface TrackHeadersLayerProps {
  tracks: Track[];
  startIndex: number;
  scrollY: number;
  selectedTrackId?: string | null;
  onSelectTrack?: (trackId: string | null) => void;
  /** When true, draw a subtle separator above this row (role group boundary). */
  roleGroupSeparatorTop?: boolean[];
}

const RECORD_ARMED_STORAGE = new Set<string>();

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

interface ToggleButtonProps {
  letter: string;
  active: boolean;
  activeColor: string;
  activeText?: string;
  title: string;
  onClick: () => void;
}

function ToggleButton({ letter, active, activeColor, activeText = '#0a0a0a', title, onClick }: ToggleButtonProps) {
  return (
    <button
      type="button"
      title={title}
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
      className="grid h-[18px] w-[18px] place-items-center rounded text-[9.5px] font-bold leading-none transition"
      style={{
        background: active ? activeColor : 'rgba(255,255,255,0.04)',
        color: active ? activeText : text.muted,
        border: `1px solid ${active ? activeColor : surface.hairline}`
      }}
    >
      {letter}
    </button>
  );
}

interface PanKnobProps {
  pan: number;
  color: string;
  onChange: (pan: number) => void;
}

function PanKnob({ pan, color, onChange }: PanKnobProps) {
  const norm = clamp01((pan + 1) / 2);
  const angle = -135 + norm * 270;
  return (
    <button
      type="button"
      title={`Pan ${pan > 0 ? `R${Math.round(pan * 100)}` : pan < 0 ? `L${Math.round(-pan * 100)}` : 'C'}`}
      onClick={(event) => {
        event.stopPropagation();
        onChange(0);
      }}
      onWheel={(event) => {
        event.stopPropagation();
        event.preventDefault();
        const next = clamp01(norm - Math.sign(event.deltaY) * 0.05);
        onChange(next * 2 - 1);
      }}
      className="relative grid h-4 w-4 place-items-center rounded-full"
      style={{
        background: 'rgba(255,255,255,0.04)',
        border: `1px solid ${surface.hairline}`
      }}
    >
      <span
        className="absolute left-1/2 top-1/2 h-[5.5px] w-[1.5px] -translate-x-1/2 -translate-y-[5.5px]"
        style={{
          background: color,
          transformOrigin: 'bottom center',
          transform: `translate(-50%, -5.5px) rotate(${angle}deg)`
        }}
      />
    </button>
  );
}

interface VolumeSliderProps {
  value: number;
  color: string;
  onChange: (value: number) => void;
}

function VolumeSlider({ value, color, onChange }: VolumeSliderProps) {
  const safe = clamp01(value);
  return (
    <div className="relative h-1 flex-1">
      <div className="absolute inset-0 rounded-full" style={{ background: 'rgba(255,255,255,0.06)' }} />
      <div
        className="absolute left-0 top-0 h-full rounded-full"
        style={{ width: `${safe * 100}%`, background: hexToRgba(color, 0.85) }}
      />
      <div
        className="absolute top-1/2 size-2.5 -translate-y-1/2 rounded-full"
        style={{
          left: `calc(${safe * 100}% - 5px)`,
          background: '#dfe4ec',
          boxShadow: '0 0 0 1px rgba(0,0,0,0.6), 0 1px 2px rgba(0,0,0,0.5)'
        }}
      />
      <input
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={safe}
        onClick={(event) => event.stopPropagation()}
        onChange={(event) => onChange(parseFloat(event.target.value))}
        className="absolute inset-0 h-full w-full cursor-pointer appearance-none bg-transparent opacity-0"
      />
    </div>
  );
}

interface LevelMeterProps {
  /** 0..1 */
  energy: number;
  color: string;
}

function LevelMeter({ energy, color }: LevelMeterProps) {
  // Decorative for now — drive off `track.volume` so it visually responds.
  // Real audio metering can replace this without changing layout.
  const segments = 10;
  const filled = Math.round(clamp01(energy) * segments);
  return (
    <div className="flex h-3.5 w-1 flex-col-reverse gap-[1.5px]">
      {Array.from({ length: segments }).map((_, index) => {
        const isLit = index < filled;
        const isPeak = index === filled - 1;
        const segColor = isPeak ? color : index >= segments - 2 ? '#fca5a5' : index >= segments - 4 ? '#fde68a' : color;
        return (
          <div
            key={index}
            className="h-[2px] w-full rounded-[1px]"
            style={{
              background: isLit ? hexToRgba(segColor, 0.85) : 'rgba(255,255,255,0.05)'
            }}
          />
        );
      })}
    </div>
  );
}

function trackSubtitle(track: Track): string {
  if (track.instrumentId) {
    return track.instrumentId.replace(/_/g, ' ').replace(/-/g, ' ');
  }
  return track.type.replace(/_/g, ' ');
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
  const [recordTick, setRecordTick] = useState(0);

  const handleVolumeChange = useCallback(
    (trackId: string, volume: number) => {
      void updateTrack(trackId, (track) => ({ ...track, volume }));
    },
    [updateTrack]
  );

  const handlePanChange = useCallback(
    (trackId: string, pan: number) => {
      void updateTrack(trackId, (track) => ({ ...track, pan }));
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
        const trackColor = track.color || '#7C3AED';
        const armed = RECORD_ARMED_STORAGE.has(track.id);
        const energy = track.muted ? 0 : clamp01(track.volume ?? 0.8);

        return (
          <div
            key={track.id}
            className={`group absolute left-0 right-0 flex cursor-pointer items-stretch border-b transition-colors duration-150 ${
              groupSep ? 'border-t' : ''
            }`}
            style={{
              top: `${top}px`,
              height: TRACK_ROW_HEIGHT_PX,
              borderColor: surface.hairline,
              borderTopColor: groupSep ? surface.hairlineStrong : undefined,
              background: isSelected
                ? 'rgba(59,130,246,0.08)'
                : isHovered
                  ? 'rgba(255,255,255,0.025)'
                  : 'transparent'
            }}
            onMouseEnter={() => setHoveredTrackId(track.id)}
            onMouseLeave={() => setHoveredTrackId(null)}
            onClick={() => handleRowClick(track.id)}
          >
            <div
              className="w-[3px] shrink-0"
              style={{ background: isSelected ? accent.blue : trackColor }}
            />

            <div className="flex min-w-0 flex-1 flex-col justify-center gap-1.5 px-2 py-1.5">
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="flex-1 truncate text-[12.5px] font-medium leading-none"
                  style={{ color: text.primary, fontFamily: typography.sans }}
                >
                  {track.name}
                </span>
                <LevelMeter energy={energy} color={trackColor} />
              </div>
              <div
                className="flex items-center text-[9.5px] uppercase leading-none tracking-[0.16em]"
                style={{ color: text.muted, fontFamily: typography.label }}
              >
                <span className="truncate">{trackSubtitle(track)}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <ToggleButton
                  letter="M"
                  active={Boolean(track.muted)}
                  activeColor={accent.red}
                  activeText="#fff"
                  title={track.muted ? 'Unmute' : 'Mute'}
                  onClick={() => void toggleTrackMute(track.id)}
                />
                <ToggleButton
                  letter="S"
                  active={Boolean(track.solo)}
                  activeColor={accent.amber}
                  title={track.solo ? 'Unsolo' : 'Solo'}
                  onClick={() => void toggleTrackSolo(track.id)}
                />
                <ToggleButton
                  letter="R"
                  active={armed}
                  activeColor={accent.red}
                  activeText="#fff"
                  title={armed ? 'Disarm record' : 'Arm record'}
                  onClick={() => {
                    if (armed) {
                      RECORD_ARMED_STORAGE.delete(track.id);
                    } else {
                      RECORD_ARMED_STORAGE.add(track.id);
                    }
                    setRecordTick((tick) => tick + 1);
                  }}
                />
                <PanKnob
                  pan={track.pan ?? 0}
                  color={trackColor}
                  onChange={(pan) => handlePanChange(track.id, pan)}
                />
                <VolumeSlider
                  value={track.volume ?? 0.8}
                  color={trackColor}
                  onChange={(value) => handleVolumeChange(track.id, value)}
                />
              </div>
            </div>
          </div>
        );
      })}
      {/* recordTick is referenced just to ensure re-render on toggle */}
      <span hidden>{recordTick}</span>
    </>
  );
});
