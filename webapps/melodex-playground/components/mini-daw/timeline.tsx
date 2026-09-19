"use client";

import { Playhead } from "./playhead";
import { TimelineRuler } from "./timeline-ruler";
import { TrackHeader } from "./track-header";
import { TrackLane } from "./track-lane";
import { LANE_HEIGHT, buildTimelineView, timelineWidth } from "./model";
import type { MusicProject } from "../../../../src/common/types";

type TimelineProps = {
  project: MusicProject;
  positionSeconds: number;
};

export function Timeline({ project, positionSeconds }: TimelineProps) {
  const view = buildTimelineView(project);
  const width = timelineWidth(view.durationBars);

  return (
    <div className="flex min-h-0">
      <div className="w-[4.75rem] shrink-0 border-r border-white/10 bg-[#12161e] md:w-32">
        <div className="h-7 border-b border-white/10" />
        {view.tracks.map((track) => (
          <TrackHeader key={track.id} track={track} />
        ))}
      </div>
      <div className="min-w-0 flex-1 overflow-x-auto">
        <div className="relative" style={{ width, minHeight: 28 + view.tracks.length * LANE_HEIGHT }}>
          <TimelineRuler durationBars={view.durationBars} sections={view.sections} />
          {view.tracks.map((track, index) => (
            <TrackLane key={track.id} track={track} durationBars={view.durationBars} index={index} />
          ))}
          <Playhead
            positionSeconds={positionSeconds}
            durationSeconds={view.durationSeconds}
            durationBars={view.durationBars}
          />
        </div>
      </div>
    </div>
  );
}
