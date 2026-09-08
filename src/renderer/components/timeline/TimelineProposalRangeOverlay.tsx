import { useAppStore } from '@/hooks/useAppStore';
import { BEATS_PER_BAR, LANE_INSET_PX, barLengthToWidth, barToX, RULER_HEIGHT_PX } from './timelineMath';

interface TimelineProposalRangeOverlayProps {
  zoomLevel: number;
  trackAreaHeight: number;
  beatsPerBar?: number;
}

export function TimelineProposalRangeOverlay({
  zoomLevel,
  trackAreaHeight,
  beatsPerBar = BEATS_PER_BAR
}: TimelineProposalRangeOverlayProps) {
  const barRange = useAppStore((s) => {
    const pending = s.pendingEdit;
    if (!pending || pending.status === 'invalid' || pending.status === 'clarification') {
      return null;
    }
    if (pending.affected.clipIds.length === 0) {
      return null;
    }
    return pending.affected.barRange;
  });

  if (!barRange || trackAreaHeight <= 0) {
    return null;
  }

  const left = LANE_INSET_PX + barToX(barRange.startBar, zoomLevel, beatsPerBar);
  const width = Math.max(
    8,
    barLengthToWidth(barRange.endBar - barRange.startBar, zoomLevel, beatsPerBar)
  );

  return (
    <div
      className="pointer-events-none absolute left-0 right-0"
      style={{ top: RULER_HEIGHT_PX, height: 2, zIndex: 2 }}
    >
      <div
        className="absolute top-0 h-px bg-[#4d9bff]/70"
        style={{ left: `${left}px`, width: `${width}px` }}
      />
    </div>
  );
}
