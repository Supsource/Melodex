"use client";

import { getTrackClips } from "../../../../src/common/tracks";
import type { MusicProject, Track } from "../../../../src/common/types";
import { TRACK_ROW_HEIGHT_PX } from "@/daw/math/timeline-math";
import { cn } from "@/lib/utils";
import { useProjectStore } from "@/store/project-store";

import { ArrangementClip } from "./clip";

type ArrangementLaneProps = {
  track: Track;
  project: MusicProject;
  width: number;
  zoomLevel: number;
  beatsPerBar: number;
};

export function ArrangementLane({ track, project, width, zoomLevel, beatsPerBar }: ArrangementLaneProps) {
  const selectedTrackId = useProjectStore((state) => state.selectedTrackId);
  const setSelectedTrackId = useProjectStore((state) => state.setSelectedTrackId);
  const clearClipSelection = useProjectStore((state) => state.clearClipSelection);
  const clips = getTrackClips(track);

  return (
    <div
      role="presentation"
      data-arrangement-lane={track.id}
      onPointerDown={(event) => {
        if (event.target !== event.currentTarget) return;
        setSelectedTrackId(track.id);
        clearClipSelection();
      }}
      className={cn(
        "relative border-b border-white/[0.04]",
        selectedTrackId === track.id ? "bg-white/[0.03]" : "bg-transparent"
      )}
      style={{ height: TRACK_ROW_HEIGHT_PX, width }}
    >
      {clips.map((clip) => (
        <ArrangementClip
          key={clip.id}
          clip={clip}
          trackId={track.id}
          trackColor={track.color || "#4d9bff"}
          project={project}
          zoomLevel={zoomLevel}
          beatsPerBar={beatsPerBar}
        />
      ))}
    </div>
  );
}
