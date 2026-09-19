import type { Track } from "../../../src/common/types";

export function isDrumTrack(track: Pick<Track, "type" | "role">): boolean {
  const type = track.type;
  return (
    type === "drums" ||
    type === "kick" ||
    type === "snare" ||
    type === "hihat" ||
    type === "clap" ||
    type === "percussion" ||
    track.role === "drums"
  );
}
