"use client";

import { barLengthToWidth, pixelsPerBar, RULER_HEIGHT_PX } from "@/daw/math/timeline-math";
import type { MusicProject } from "../../../../src/common/types";

type ArrangementGridProps = {
  barCount: number;
  zoomLevel: number;
  beatsPerBar: number;
  height: number;
  project: MusicProject | null;
};

export function ArrangementGrid({ barCount, zoomLevel, beatsPerBar, height, project }: ArrangementGridProps) {
  const barWidth = pixelsPerBar(zoomLevel, beatsPerBar);
  const bars = Array.from({ length: barCount }, (_, index) => index + 1);
  const sections = project?.arrangement ?? [];

  return (
    <div className="pointer-events-none absolute inset-0" style={{ height }}>
      {sections.map((section) => (
        <div
          key={section.id}
          className="absolute top-0 bottom-0 border-l border-white/[0.04] bg-white/[0.015]"
          style={{
            left: barLengthToWidth(section.startBar - 1, zoomLevel, beatsPerBar),
            width: barLengthToWidth(section.length, zoomLevel, beatsPerBar),
          }}
        />
      ))}
      {bars.map((bar) => (
        <div key={bar} className="absolute top-0 bottom-0" style={{ left: (bar - 1) * barWidth, width: barWidth }}>
          <div className="absolute inset-y-0 left-0 w-px bg-white/[0.14]" />
          {Array.from({ length: Math.max(0, beatsPerBar - 1) }, (_, beat) => (
            <div
              key={beat}
              className="absolute inset-y-0 w-px bg-white/[0.045]"
              style={{ left: ((beat + 1) / beatsPerBar) * barWidth }}
            />
          ))}
        </div>
      ))}
      <div className="absolute inset-x-0 top-0" style={{ height: RULER_HEIGHT_PX }} />
    </div>
  );
}
