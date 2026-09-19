import { MidiClip } from "./midi-clip";
import { LANE_HEIGHT, PX_PER_BAR, type TimelineTrackView } from "./model";

type TrackLaneProps = {
  track: TimelineTrackView;
  durationBars: number;
  index: number;
};

export function TrackLane({ track, durationBars, index }: TrackLaneProps) {
  return (
    <div
      className="relative border-b border-white/10"
      style={{
        height: LANE_HEIGHT,
        width: durationBars * PX_PER_BAR,
        background: index % 2 === 0 ? "#0c1017" : "#0a0d13",
      }}
    >
      {Array.from({ length: durationBars }, (_, bar) => (
        <div
          key={bar}
          className="absolute top-0 h-full border-l border-white/[0.06]"
          style={{ left: bar * PX_PER_BAR }}
        />
      ))}
      {track.clips.map((clip) => (
        <MidiClip key={clip.id} clip={clip} color={track.color} />
      ))}
    </div>
  );
}
