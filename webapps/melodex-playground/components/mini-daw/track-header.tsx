import { LANE_HEIGHT, type TimelineTrackView } from "./model";

type TrackHeaderProps = {
  track: TimelineTrackView;
};

export function TrackHeader({ track }: TrackHeaderProps) {
  return (
    <div className="flex items-center gap-2 border-b border-white/10 bg-[#12161e] pr-2" style={{ height: LANE_HEIGHT }}>
      <span className="h-full w-1 shrink-0" style={{ background: track.color }} />
      <span className="truncate text-[10px] font-medium uppercase tracking-[0.14em] text-white/80">{track.name}</span>
    </div>
  );
}
